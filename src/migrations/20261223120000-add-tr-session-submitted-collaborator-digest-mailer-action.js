const { prepMigration } = require('../lib/migration');

// TR-21b: digest of sessions submitted for approval, for Event Creators, Collaborators and POCs
const ACTION = 'trainingReportSessionSubmittedCollaboratorDigest';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  up: (queryInterface) => {
    return queryInterface.sequelize.transaction(async (transaction) => {
      await prepMigration(queryInterface, transaction, __filename);

      await queryInterface.sequelize.query(
        `ALTER TYPE "enum_MailerLogs_action" ADD VALUE IF NOT EXISTS '${ACTION}';`,
        { transaction }
      );
    });
  },

  down: async () => {
    // no down migration necessary for enum modifications
    // a new migration should be written instead
  },
};
