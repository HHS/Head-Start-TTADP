const { prepMigration } = require('../lib/migration');

const SESSION_TO_MODIFY = 934;

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const sessionSig = __filename;
      await prepMigration(queryInterface, transaction, sessionSig);
      await queryInterface.sequelize.query(
        /* sql */ `
        UPDATE "SessionReportPilots"
        SET data = jsonb_set(data, '{objectiveSupportType}', '"Introducing"'::jsonb)
        WHERE id = :sessionId;
      `,
        {
          replacements: { sessionId: SESSION_TO_MODIFY },
          transaction,
        }
      );
    });
  },

  async down() {
    // no rollbacks of data fixes
  },
};
