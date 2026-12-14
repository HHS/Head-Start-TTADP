const { prepMigration, removeTables } = require('../lib/migration');

/**
 * Creates the tables behind page feedback surveys. Any page listed in FEEDBACK_SURVEY_PAGES
 * can host a survey; admins create one per page from /admin/feedback-surveys, so no
 * survey rows are seeded here.
 */
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const sessionSig = __filename;
      await prepMigration(queryInterface, transaction, sessionSig);

      const timestamps = {
        createdAt: { allowNull: false, type: Sequelize.DATE },
        updatedAt: { allowNull: false, type: Sequelize.DATE },
      };

      await queryInterface.createTable(
        'FeedbackSurveyDefinitions',
        {
          id: { type: Sequelize.INTEGER, allowNull: false, primaryKey: true, autoIncrement: true },
          pageId: { type: Sequelize.STRING, allowNull: false },
          startDate: { type: Sequelize.DATEONLY, allowNull: false },
          // NULL end date = open until an admin closes it manually
          endDate: { type: Sequelize.DATEONLY, allowNull: true },
          status: {
            type: Sequelize.ENUM('active', 'closed'),
            allowNull: false,
            defaultValue: 'active',
          },
          closedAt: { type: Sequelize.DATE, allowNull: true },
          createdBy: {
            type: Sequelize.INTEGER,
            allowNull: true,
            references: { model: { tableName: 'Users' }, key: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'SET NULL',
          },
          ...timestamps,
        },
        { transaction }
      );

      await queryInterface.addIndex('FeedbackSurveyDefinitions', ['pageId', 'status'], {
        name: 'feedback_survey_definitions_page_id_status_idx',
        transaction,
      });

      await queryInterface.createTable(
        'FeedbackSurveyQuestions',
        {
          id: { type: Sequelize.INTEGER, allowNull: false, primaryKey: true, autoIncrement: true },
          surveyId: {
            type: Sequelize.INTEGER,
            allowNull: false,
            references: { model: { tableName: 'FeedbackSurveyDefinitions' }, key: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'CASCADE',
          },
          questionText: { type: Sequelize.TEXT, allowNull: false },
          order: { type: Sequelize.INTEGER, allowNull: false },
          ...timestamps,
        },
        { transaction }
      );

      await queryInterface.addIndex('FeedbackSurveyQuestions', ['surveyId'], {
        name: 'feedback_survey_questions_survey_id_idx',
        transaction,
      });

      // One row per answered question. Answers are anonymous: they carry no user, no sequential
      // id, and only the submission date, so they can't be lined up with FeedbackSurveyCompletions.
      await queryInterface.createTable(
        'FeedbackSurveys',
        {
          id: {
            type: Sequelize.UUID,
            allowNull: false,
            primaryKey: true,
            defaultValue: Sequelize.literal('gen_random_uuid()'),
          },
          surveyId: {
            type: Sequelize.INTEGER,
            allowNull: false,
            references: { model: { tableName: 'FeedbackSurveyDefinitions' }, key: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'CASCADE',
          },
          questionId: {
            type: Sequelize.INTEGER,
            allowNull: false,
            references: { model: { tableName: 'FeedbackSurveyQuestions' }, key: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'CASCADE',
          },
          regionId: { type: Sequelize.INTEGER, allowNull: true },
          userRoles: {
            type: Sequelize.ARRAY(Sequelize.STRING),
            allowNull: false,
            defaultValue: [],
          },
          pageId: { type: Sequelize.STRING, allowNull: false },
          response: { type: Sequelize.ENUM('yes', 'no'), allowNull: false },
          comment: { type: Sequelize.TEXT, allowNull: true },
          submittedAt: { type: Sequelize.DATEONLY, allowNull: false },
        },
        { transaction }
      );

      await Promise.all(
        [
          ['surveyId', 'feedback_surveys_survey_id_idx'],
          ['pageId', 'feedback_surveys_page_id_idx'],
          ['regionId', 'feedback_surveys_region_id_idx'],
          ['submittedAt', 'feedback_surveys_submitted_at_idx'],
        ].map(([field, name]) =>
          queryInterface.addIndex('FeedbackSurveys', [field], { name, transaction })
        )
      );

      // Don't audit-log answers: audit rows record the session user, which would identify who
      // answered. Drop the ZAL table auto-created by the audit event trigger.
      await queryInterface.sequelize.query(
        `SELECT "ZAFRemoveAuditingOnTable"('FeedbackSurveys');
         DROP TABLE IF EXISTS "ZALFeedbackSurveys";`,
        { raw: true, transaction }
      );

      await queryInterface.createTable(
        'FeedbackSurveyCompletions',
        {
          id: { type: Sequelize.INTEGER, allowNull: false, primaryKey: true, autoIncrement: true },
          userId: {
            type: Sequelize.INTEGER,
            allowNull: false,
            references: { model: { tableName: 'Users' }, key: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'CASCADE',
          },
          surveyId: {
            type: Sequelize.INTEGER,
            allowNull: false,
            references: { model: { tableName: 'FeedbackSurveyDefinitions' }, key: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'CASCADE',
          },
          pageId: { type: Sequelize.STRING, allowNull: false },
          completedAt: { type: Sequelize.DATE, allowNull: false },
          ...timestamps,
        },
        { transaction }
      );

      await queryInterface.addIndex('FeedbackSurveyCompletions', ['userId', 'surveyId'], {
        name: 'feedback_survey_completions_user_survey_unique_idx',
        unique: true,
        transaction,
      });
      await queryInterface.addIndex('FeedbackSurveyCompletions', ['pageId'], {
        name: 'feedback_survey_completions_page_id_idx',
        transaction,
      });
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const sessionSig = __filename;
      await prepMigration(queryInterface, transaction, sessionSig);

      // Drop in dependency order; removeTables drops its list in parallel.
      // Not removeTables() for FeedbackSurveys: up() already dropped its ZAL table.
      await removeTables(queryInterface, transaction, ['FeedbackSurveyCompletions']);
      await queryInterface.dropTable('FeedbackSurveys', { transaction });
      await queryInterface.sequelize.query(
        `DELETE FROM "ZAFilter" WHERE "tableName" = 'FeedbackSurveys';`,
        { transaction }
      );
      await removeTables(queryInterface, transaction, ['FeedbackSurveyQuestions']);
      await removeTables(queryInterface, transaction, ['FeedbackSurveyDefinitions']);
      await queryInterface.sequelize.query(
        `DROP TYPE IF EXISTS "enum_FeedbackSurveys_response";
         DROP TYPE IF EXISTS "enum_FeedbackSurveyDefinitions_status";`,
        { transaction }
      );
    });
  },
};
