const { prepMigration } = require('../lib/migration');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await prepMigration(queryInterface, transaction, __filename);
      // A session is resubmitted after changes were requested. TR-5c goes to Event Collaborators;
      // TR-6c goes to the Event Creator and Regional POCs. TR-5a (the approver) already exists.
      await queryInterface.sequelize.query(
        `
        ALTER TYPE "enum_Notifications_type" ADD VALUE IF NOT EXISTS 'trainingReportSessionResubmittedCollaborator';
        ALTER TYPE "enum_Notifications_type" ADD VALUE IF NOT EXISTS 'trainingReportSessionResubmittedCreatorPoc';
        `,
        { transaction }
      );
    });
  },

  async down() {
    // Keep the additive enum values on rollback, as in other notification enum migrations.
    // Removing them would require replacing the enum and could invalidate stored notifications.
  },
};
