const { prepMigration } = require('../lib/migration');

// The 20-day session details reminder had one setting for Event Creators and Collaborators and
// another for Regional points of contact. They are now one setting (TR-9, TR-10, TR-11).
const mergedSettings = [
  {
    className: 'notification',
    from: 'inAppWhenSessionDetails20DaysPoc',
    to: 'inAppWhenSessionDetails20DaysCreatorCollaborator',
    defaultValue: 'true',
  },
  {
    className: 'email',
    from: 'emailWhenSessionDetails20DaysPoc',
    to: 'emailWhenSessionDetails20DaysCreatorCollaborator',
    defaultValue: '"never"',
  },
];

// Time-based reminders have no digest, so these only allow "never" or "immediately".
const immediateOnlyKeys = [
  'emailWhenEventDetails20DaysCreatorCollaborator',
  'emailWhenSessionDetails20DaysCreatorCollaborator',
];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  up: (queryInterface) =>
    queryInterface.sequelize.transaction(async (transaction) => {
      await prepMigration(queryInterface, transaction, __filename);

      for (const { from, to } of mergedSettings) {
        const options = { transaction, replacements: { from, to } };

        // carry over the POC choice, unless the user already chose for the setting that remains
        await queryInterface.sequelize.query(
          `INSERT INTO "UserSettingOverrides" ("userId", "userSettingId", "value", "createdAt", "updatedAt")
          SELECT o."userId", target.id, o."value", current_timestamp, current_timestamp
          FROM "UserSettingOverrides" o
          JOIN "UserSettings" source ON source.id = o."userSettingId" AND source."key" = :from
          JOIN "UserSettings" target ON target."key" = :to
          WHERE NOT EXISTS (
            SELECT 1 FROM "UserSettingOverrides" existing
            WHERE existing."userId" = o."userId" AND existing."userSettingId" = target.id
          )`,
          options
        );
        await queryInterface.sequelize.query(
          `DELETE FROM "UserSettingOverrides"
          WHERE "userSettingId" IN (SELECT id FROM "UserSettings" WHERE "key" = :from)`,
          options
        );
        await queryInterface.sequelize.query(
          `DELETE FROM "UserSettings" WHERE "key" = :from`,
          options
        );
      }

      // anyone who picked a digest asked to be emailed, so keep them subscribed
      await queryInterface.sequelize.query(
        `UPDATE "UserSettingOverrides"
        SET "value" = '"immediately"'::jsonb, "updatedAt" = current_timestamp
        WHERE "userSettingId" IN (SELECT id FROM "UserSettings" WHERE "key" IN (:immediateOnlyKeys))
          AND "value" IN ('"today"'::jsonb, '"this week"'::jsonb, '"this month"'::jsonb)`,
        { transaction, replacements: { immediateOnlyKeys } }
      );
    }),

  // Restores the POC settings with their defaults. Merged choices and digest frequencies can't be
  // told apart from choices made since, so they are left as they are.
  down: (queryInterface) =>
    queryInterface.sequelize.transaction(async (transaction) => {
      await prepMigration(queryInterface, transaction, __filename);

      for (const { className, from, defaultValue } of mergedSettings) {
        await queryInterface.sequelize.query(
          `INSERT INTO "UserSettings" ("class", "key", "default", "createdAt", "updatedAt")
          SELECT :className, :from, CAST(:defaultValue AS jsonb), current_timestamp, current_timestamp
          WHERE NOT EXISTS (SELECT 1 FROM "UserSettings" WHERE "key" = :from)`,
          { transaction, replacements: { className, from, defaultValue } }
        );
      }
    }),
};
