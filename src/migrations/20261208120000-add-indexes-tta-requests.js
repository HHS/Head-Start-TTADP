const { prepMigration } = require('../lib/migration');

/*
  The TTA request tables list a region's requests by status, and the recipient record lists
  one recipient's. Postgres doesn't index a foreign key on its own, so these cover both.
*/
const INDEXES = [
  { fields: ['regionId', 'status'], name: 'tta_requests_region_id_status' },
  { fields: ['recipientId'], name: 'tta_requests_recipient_id' },
];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  up: async (queryInterface) =>
    queryInterface.sequelize.transaction(async (transaction) => {
      await prepMigration(queryInterface, transaction, __filename);

      for (const { fields, name } of INDEXES) {
        // eslint-disable-next-line no-await-in-loop
        await queryInterface.addIndex('TtaRequests', fields, { name, transaction });
      }
    }),

  down: async (queryInterface) =>
    queryInterface.sequelize.transaction(async (transaction) => {
      await prepMigration(queryInterface, transaction, __filename);

      for (const { name } of INDEXES) {
        // eslint-disable-next-line no-await-in-loop
        await queryInterface.removeIndex('TtaRequests', name, { transaction });
      }
    }),
};
