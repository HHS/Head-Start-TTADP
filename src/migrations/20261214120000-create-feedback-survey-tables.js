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

      // One row per answered question
      await queryInterface.createTable(
        'FeedbackSurveys',
        {
          id: { type: Sequelize.INTEGER, allowNull: false, primaryKey: true, autoIncrement: true },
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
          submittedAt: { type: Sequelize.DATE, allowNull: false },
          ...timestamps,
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

      // Drop in dependency order; removeTables drops its list in parallel
      await removeTables(queryInterface, transaction, [
        'FeedbackSurveyCompletions',
        'FeedbackSurveys',
      ]);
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
