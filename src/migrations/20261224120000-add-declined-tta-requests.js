const { prepMigration } = require('../lib/migration');

/**
 * Rebuilds an enum type without the values it gained, since Postgres can't drop an enum value.
 * Rows must already have been moved off the dropped values.
 */
const rebuildEnum = (table, column, values, defaultValue = null) => {
  const type = `enum_${table}_${column}`;
  const list = values.map((value) => `'${value}'`).join(', ');
  return [
    ...(defaultValue ? [`ALTER TABLE "${table}" ALTER COLUMN "${column}" DROP DEFAULT;`] : []),
    `ALTER TYPE "${type}" RENAME TO "${type}_old";`,
    `CREATE TYPE "${type}" AS ENUM (${list});`,
    `ALTER TABLE "${table}"
      ALTER COLUMN "${column}" TYPE "${type}"
      USING "${column}"::text::"${type}";`,
    ...(defaultValue
      ? [`ALTER TABLE "${table}" ALTER COLUMN "${column}" SET DEFAULT '${defaultValue}';`]
      : []),
    `DROP TYPE "${type}_old";`,
  ];
};

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  up: async (queryInterface, Sequelize) =>
    queryInterface.sequelize.transaction(async (transaction) => {
      await prepMigration(queryInterface, transaction, __filename);

      // the new values aren't used until after this transaction commits, so they can be added here
      const types = [
        'enum_TtaRequests_status',
        'enum_TtaRequestNotes_action',
        'enum_TtaRequestReviewers_status',
        'enum_TtaRequestApprovers_status',
      ];
      for (const type of types) {
        // eslint-disable-next-line no-await-in-loop
        await queryInterface.sequelize.query(
          `ALTER TYPE "${type}" ADD VALUE IF NOT EXISTS 'declined';`,
          { transaction }
        );
      }

      // when the reviewer or COR declined the request, which the resolved requests table shows
      await queryInterface.addColumn(
        'TtaRequests',
        'declinedAt',
        { type: Sequelize.DATE, allowNull: true },
        { transaction }
      );
    }),

  down: async (queryInterface) =>
    queryInterface.sequelize.transaction(async (transaction) => {
      await prepMigration(queryInterface, transaction, __filename);

      // A declined request goes back to whoever declined it: one the COR declined awaits their
      // approval again, and one its reviewer declined is submitted to them again. The decline
      // itself goes with it.
      const statements = [
        `UPDATE "TtaRequests" SET "status" = 'awaiting_approval'
          WHERE "status" = 'declined'
          AND "id" IN (SELECT "ttaRequestId" FROM "TtaRequestApprovers" WHERE "status" = 'declined');`,
        `UPDATE "TtaRequests" SET "status" = 'submitted' WHERE "status" = 'declined';`,
        `UPDATE "TtaRequestApprovers" SET "status" = NULL WHERE "status" = 'declined';`,
        `UPDATE "TtaRequestReviewers" SET "status" = NULL WHERE "status" = 'declined';`,
        `DELETE FROM "TtaRequestNotes" WHERE "action" = 'declined';`,
        ...rebuildEnum('TtaRequestNotes', 'action', [
          'submitted',
          'needs_action',
          'sent_for_approval',
          'approved',
        ]),
        ...rebuildEnum('TtaRequestReviewers', 'status', ['needs_action', 'approved']),
        ...rebuildEnum('TtaRequestApprovers', 'status', ['needs_action', 'approved']),
        ...rebuildEnum(
          'TtaRequests',
          'status',
          ['draft', 'submitted', 'needs_action', 'awaiting_approval', 'approved'],
          'draft'
        ),
      ];

      // One statement per query; pg won't run several in one prepared statement.
      for (const statement of statements) {
        // eslint-disable-next-line no-await-in-loop
        await queryInterface.sequelize.query(statement, { transaction });
      }

      await queryInterface.removeColumn('TtaRequests', 'declinedAt', { transaction });
    }),
};
