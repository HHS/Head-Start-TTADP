import { Op } from 'sequelize';
import createOrFindExisting from '../../lib/createOrFindExisting';
import { propagateOnAR } from './activityReportGoalFieldResponse';

const autoPopulateOnAR = (sequelize, instance, options) => {
  // eslint-disable-next-line no-prototype-builtins
  if (instance.onAR === undefined || instance.onAR === null) {
    instance.set('onAR', false);
    if (!options.fields.includes('onAR')) {
      options.fields.push('onAR');
    }
  }
};

const autoPopulateOnApprovedAR = (sequelize, instance, options) => {
  // eslint-disable-next-line no-prototype-builtins
  if (instance.onApprovedAR === undefined || instance.onApprovedAR === null) {
    instance.set('onApprovedAR', false);
    if (!options.fields.includes('onApprovedAR')) {
      options.fields.push('onApprovedAR');
    }
  }
};

const beforeValidate = async (sequelize, instance, options) => {
  if (!Array.isArray(options.fields)) {
    options.fields = []; //eslint-disable-line
  }
  autoPopulateOnAR(sequelize, instance, options);
  autoPopulateOnApprovedAR(sequelize, instance, options);
};

const syncActivityReportGoalFieldResponses = async (sequelize, instance, options) => {
  const changed = instance.changed();
  if (instance.id !== null && Array.isArray(changed) && changed.includes('response')) {
    // Update all ActivityReportGoalFieldResponses with this goalId and promptId.
    const { goalId, goalTemplateFieldPromptId } = instance;

    const activityReportGoals = await sequelize.models.ActivityReportGoal.findAll({
      attributes: ['id', 'activityReportId'],
      where: {
        goalId,
      },
      include: [
        {
          required: true,
          attributes: ['id', 'calculatedStatus'],
          model: sequelize.models.ActivityReport,
          as: 'activityReport',
          where: {
            calculatedStatus: {
              [Op.ne]: 'approved', // Only update ActivityReportGoalFieldResponses on unapproved ARs.
            },
          },
        },
      ],
    });

    const activityReportIds = [
      ...new Set(activityReportGoals.map((item) => item.activityReportId)),
    ];
    const activityReportGoalIds = [...new Set(activityReportGoals.map((item) => item.id))];

    // Perform the update.
    const updatedResponses = await sequelize.models.ActivityReportGoalFieldResponse.update(
      { response: instance.response },
      {
        where: {
          activityReportGoalId: activityReportGoalIds,
          goalTemplateFieldPromptId,
        },
        returning: true,
      }
    );

    // Get all the ActivityReportGoal ids that were updated.
    const updatedResponseIds = [
      ...new Set(updatedResponses[1].map((item) => item.activityReportGoalId)),
    ];

    // If the activityReportGoal exists but wasn't updated we know its missing a response.
    const argsToCreate = activityReportGoalIds.filter((id) => !updatedResponseIds.includes(id));

    // Create the missing ActivityReportGoalFieldResponses.
    await Promise.all(
      argsToCreate.map(async (argId) => {
        const { ActivityReportGoalFieldResponse } = sequelize.models;
        const where = { goalTemplateFieldPromptId, activityReportGoalId: argId };
        const { record, created } = await createOrFindExisting(
          ActivityReportGoalFieldResponse,
          { ...where, response: instance.response },
          () => ActivityReportGoalFieldResponse.findOne({ where })
        );
        // A concurrent report save created the row first, so apply this response, and set onAR,
        // which that row's afterCreate couldn't do while this GoalFieldResponse was uncommitted.
        if (!created) {
          await ActivityReportGoalFieldResponse.update({ response: instance.response }, { where });
          await propagateOnAR(sequelize, record, options);
        }
      })
    );

    // Bump updatedAt so clients don't use outdated local storage. Skip reports locked by an
    // in-progress save: waiting on one can deadlock, and that save writes its own response anyway.
    if (activityReportIds.length > 0) {
      await sequelize.query(
        `UPDATE "ActivityReports" SET "updatedAt" = :updatedAt
         WHERE id IN (
           SELECT id FROM "ActivityReports" WHERE id IN (:activityReportIds)
           FOR NO KEY UPDATE SKIP LOCKED
         )`,
        { replacements: { updatedAt: new Date().toISOString(), activityReportIds } }
      );
    }
  }
};

const afterUpdate = async (sequelize, instance, options) => {
  await syncActivityReportGoalFieldResponses(sequelize, instance, options);
};

const afterCreate = async (sequelize, instance, options) => {
  await syncActivityReportGoalFieldResponses(sequelize, instance, options);
};

export { afterCreate, afterUpdate, autoPopulateOnApprovedAR, autoPopulateOnAR, beforeValidate };
