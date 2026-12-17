const { prepMigration, removeUsersFlags } = require('../lib/migration');

const FLAGS_TO_REMOVE = [
  'tta_timeline',
  'tta_hours_provided_over_time',
];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await prepMigration(queryInterface, transaction, __filename);
      await removeUsersFlags(queryInterface, transaction, FLAGS_TO_REMOVE);
    });
  },

  async down() {
    // These flags were retired from application use. Their values cannot be restored
    // reliably because users have no way to opt back into them.
  },
};
