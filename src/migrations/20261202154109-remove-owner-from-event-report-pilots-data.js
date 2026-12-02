const { prepMigration } = require('../lib/migration');

// The training report owner is now loaded through the ownerId -> Users association, so the copy
// of the owner that updateEvent used to store in data is removed. The copy went stale when a
// user's details changed, and on non-production copies it kept real names that the
// anonymization script did not scrub.
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  up: (queryInterface) =>
    queryInterface.sequelize.transaction(async (transaction) => {
      await prepMigration(queryInterface, transaction, __filename);
      await queryInterface.sequelize.query(
        /* sql */ `
        UPDATE "EventReportPilots"
        SET data = data - 'owner'
        WHERE data ? 'owner';
      `,
        { transaction }
      );
    }),

  // Rebuilds the copy from the owner's current Users row, in the shape updateEvent stored it.
  // Every event gets one, including events that never had one stored.
  down: (queryInterface) =>
    queryInterface.sequelize.transaction(async (transaction) => {
      await prepMigration(queryInterface, transaction, __filename);
      await queryInterface.sequelize.query(
        /* sql */ `
        UPDATE "EventReportPilots" erp
        SET data = jsonb_set(
          erp.data,
          '{owner}',
          jsonb_build_object(
            'id', u.id,
            'name', u.name,
            'email', u.email,
            'fullName', u.name || COALESCE(
              (
                SELECT ', ' || string_agg(r.name, ', ' ORDER BY r.name)
                FROM "UserRoles" ur
                JOIN "Roles" r ON r.id = ur."roleId"
                WHERE ur."userId" = u.id
              ),
              ''
            )
          ),
          true
        )
        FROM "Users" u
        WHERE u.id = erp."ownerId";
      `,
        { transaction }
      );
    }),
};
