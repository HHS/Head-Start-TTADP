const { prepMigration } = require('../lib/migration');

/**
 * Points the ITAMS import at the env var holding the pinned SFTP host key fingerprint.
 * Like the other ftpSettings values, this stores the env var name, not the fingerprint.
 */
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await prepMigration(queryInterface, transaction, __filename);

      await queryInterface.sequelize.query(
        /* sql */ `
        UPDATE "Imports"
        SET "ftpSettings" = "ftpSettings" || '{"hostKeySha256": "ITAMS_MD_HOST_KEY_SHA256"}'::jsonb
        WHERE "name" = 'ITAMS Monitoring Data';
      `,
        { transaction }
      );
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await prepMigration(queryInterface, transaction, __filename);

      await queryInterface.sequelize.query(
        /* sql */ `
        UPDATE "Imports"
        SET "ftpSettings" = "ftpSettings" - 'hostKeySha256'
        WHERE "name" = 'ITAMS Monitoring Data';
      `,
        { transaction }
      );
    });
  },
};
