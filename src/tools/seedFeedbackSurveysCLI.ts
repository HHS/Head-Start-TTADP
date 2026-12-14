import { FEEDBACK_SURVEY_PAGES, FEEDBACK_SURVEY_STATUSES } from '../constants';
import { auditLogger, logger } from '../logger';
import db from '../models';

const DEFAULT_MONTHS = 6;
const DEFAULT_ROWS_PER_MONTH = 120;

const SEED_QUESTION = 'Did you find this page helpful?';
const PRODUCTION_HOSTNAME = 'ttahub.ohs.acf.hhs.gov';

const POSITIVE_COMMENTS = [
  'Very helpful page.',
  'Easy to use and clear.',
  'Found what I needed quickly.',
  'Great experience.',
  'This worked well for my workflow.',
];

const IMPROVEMENT_COMMENTS = [
  'Navigation was confusing.',
  'Could load faster.',
  'Hard to find the right filter.',
  'Needs clearer labels.',
  'I expected different results.',
];

type SeedOptions = {
  months: number;
  rowsPerMonth: number;
};

type RoleRow = {
  name?: string;
  fullName?: string;
};

type UserSeedRow = {
  id: number;
  homeRegionId?: number | null;
  roles?: RoleRow[];
};

function randomItem<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function randomDateInMonth(year: number, monthIndex: number): Date {
  const start = new Date(Date.UTC(year, monthIndex, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, monthIndex + 1, 1, 0, 0, 0, 0));
  const span = end.getTime() - start.getTime();
  return new Date(start.getTime() + Math.floor(Math.random() * span));
}

// Demo data only: never write fake survey responses into production
export function isProductionEnvironment(uri = process.env.TTA_SMART_HUB_URI): boolean {
  if (!uri) {
    return false;
  }
  try {
    return new URL(uri).hostname.toLowerCase() === PRODUCTION_HOSTNAME;
  } catch {
    return uri.toLowerCase().includes(PRODUCTION_HOSTNAME);
  }
}

export function getOptions(argv: string[] = process.argv): SeedOptions {
  const monthsArg = argv[2];
  const rowsPerMonthArg = argv[3];

  const parsedMonths = monthsArg ? Number(monthsArg) : DEFAULT_MONTHS;
  const parsedRowsPerMonth = rowsPerMonthArg ? Number(rowsPerMonthArg) : DEFAULT_ROWS_PER_MONTH;

  const months =
    Number.isFinite(parsedMonths) && parsedMonths > 0 ? Math.floor(parsedMonths) : DEFAULT_MONTHS;

  const rowsPerMonth =
    Number.isFinite(parsedRowsPerMonth) && parsedRowsPerMonth > 0
      ? Math.floor(parsedRowsPerMonth)
      : DEFAULT_ROWS_PER_MONTH;

  return { months, rowsPerMonth };
}

async function seedFeedbackSurveys({ months, rowsPerMonth }: SeedOptions = getOptions()) {
  if (isProductionEnvironment()) {
    throw new Error('Refusing to seed dummy feedback surveys in production.');
  }

  const { sequelize } = db;
  const { User, FeedbackSurvey, FeedbackSurveyDefinition, FeedbackSurveyQuestion, Role } =
    sequelize.models;

  if (!User || !FeedbackSurvey || !FeedbackSurveyDefinition || !FeedbackSurveyQuestion || !Role) {
    throw new Error('Cannot seed feedback surveys: required models are not loaded.');
  }

  const users = (await User.findAll({
    attributes: ['id', 'homeRegionId'],
    include: [
      {
        model: Role,
        as: 'roles',
        attributes: ['name', 'fullName'],
        through: { attributes: [] },
        required: false,
      },
    ],
    limit: 200,
    order: [['id', 'ASC']],
  })) as UserSeedRow[];

  if (!users.length) {
    throw new Error(
      'Cannot seed feedback surveys: no users found. Run db seeds first (yarn db:seed).'
    );
  }

  const now = new Date();
  const startDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1));

  return sequelize.transaction(async (transaction) => {
    // One closed seed survey per page covering the seeded window, so responses show in the admin tabs
    const surveys = await Promise.all(
      Object.keys(FEEDBACK_SURVEY_PAGES).map(async (pageId) => {
        const survey = await FeedbackSurveyDefinition.create(
          {
            pageId,
            startDate: startDate.toISOString().slice(0, 10),
            endDate: now.toISOString().slice(0, 10),
            status: FEEDBACK_SURVEY_STATUSES.CLOSED,
            closedAt: now,
          },
          { transaction }
        );
        const question = await FeedbackSurveyQuestion.create(
          { surveyId: survey.id, questionText: SEED_QUESTION, order: 1 },
          { transaction }
        );
        return { id: survey.id as number, pageId, questionId: question.id as number };
      })
    );

    const rows = Array.from({ length: months }).flatMap((_, monthOffset) => {
      const monthDate = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthOffset, 1)
      );

      return Array.from({ length: rowsPerMonth }).map(() => {
        const submittedAt = randomDateInMonth(monthDate.getUTCFullYear(), monthDate.getUTCMonth());
        const user = randomItem(users);
        const survey = randomItem(surveys);
        const response = Math.random() < 0.7 ? 'yes' : 'no';
        const roleNames = (user.roles || [])
          .map((role) => role.fullName || role.name)
          .filter(Boolean) as string[];

        return {
          regionId: user.homeRegionId || null,
          userRoles: roleNames,
          pageId: survey.pageId,
          surveyId: survey.id,
          questionId: survey.questionId,
          response,
          comment:
            response === 'yes' ? randomItem(POSITIVE_COMMENTS) : randomItem(IMPROVEMENT_COMMENTS),
          submittedAt,
          createdAt: submittedAt,
          updatedAt: submittedAt,
        };
      });
    });

    await FeedbackSurvey.bulkCreate(rows, { transaction });

    logger.info('Dummy feedback surveys seeded', {
      rowsInserted: rows.length,
      months,
      rowsPerMonth,
      userPoolSize: users.length,
    });

    return { surveyIds: surveys.map((survey) => survey.id), rowsInserted: rows.length };
  });
}

if (require.main === module) {
  seedFeedbackSurveys()
    .then(async () => {
      await db.sequelize.close();
      process.exit(0);
    })
    .catch(async (error) => {
      auditLogger.error(error);
      await db.sequelize.close();
      process.exit(1);
    });
}

export default seedFeedbackSurveys;
