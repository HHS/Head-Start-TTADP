const { prepMigration } = require('../lib/migration');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const sessionSig = __filename;
      await prepMigration(queryInterface, transaction, sessionSig);
      await queryInterface.sequelize.query(
        /* sql */ `
        ---------- The steps -------------------------------------------------
        -- Goals 112037 and 112051 were left Not Started despite being on
        -- approved ARs (63821 and 63825). The underlying cause has been fixed;
        -- this repairs the two remaining goals.
        -- 1: Find the goals still Not Started, the earliest approval of an AR
        --    they are on, and that AR's author
        -- 2: Record the Not Started -> In Progress change, with performedAt set
        --    to that AR's start date (as the app does on approval)
        -- 3: Set the goals In Progress
        ----------------------------------------------------------------------

        -- 1: Find the goals still Not Started, the earliest approval of an AR
        --    they are on, and that AR's author
        DROP TABLE IF EXISTS goals_to_start;
        CREATE TEMP TABLE goals_to_start
        AS
        WITH first_approved_ars AS (
        SELECT DISTINCT ON (g.id)
          g.id gid,
          -- startDate is a date; the app stores it as UTC midnight
          (ar."startDate"::timestamp AT TIME ZONE 'UTC') start_datetime,
          ar."userId" author_id
        FROM "Goals" g
        JOIN "ActivityReportGoals" arg
          ON arg."goalId" = g.id
        JOIN "ActivityReports" ar
          ON ar.id = arg."activityReportId"
          AND ar."calculatedStatus" = 'approved'
          AND ar."approvedAt" IS NOT NULL
        WHERE g.id IN (112037, 112051)
          AND g.status = 'Not Started'
          AND g."deletedAt" IS NULL
        ORDER BY g.id, ar."approvedAt"
        )
        SELECT
          fa.gid,
          fa.start_datetime,
          u.id author_id,
          u.name author_name,
          ARRAY_AGG(ro.name ORDER BY ro.name) FILTER (WHERE ro.name IS NOT NULL) author_roles
        FROM first_approved_ars fa
        LEFT JOIN "Users" u
          ON u.id = fa.author_id
        LEFT JOIN "UserRoles" ur
          ON ur."userId" = u.id
        LEFT JOIN "Roles" ro
          ON ro.id = ur."roleId"
        GROUP BY 1,2,3,4
        ;

        -- 2: Record the Not Started -> In Progress change
        DROP TABLE IF EXISTS inserted_goal_status_changes;
        CREATE TEMP TABLE inserted_goal_status_changes
        AS
        WITH updater AS (
        INSERT INTO "GoalStatusChanges" (
          "goalId",
          "userId",
          "userName",
          "userRoles",
          "oldStatus",
          "newStatus",
          reason,
          "performedAt",
          "createdAt",
          "updatedAt"
        )
        SELECT
          gid,
          author_id,
          author_name,
          author_roles,
          'Not Started',
          'In Progress',
          'Activity Report approved',
          start_datetime,
          NOW(),
          NOW()
        FROM goals_to_start
        RETURNING *
        )
        SELECT * FROM updater
        ;

        -- 3: Set the goals In Progress
        DROP TABLE IF EXISTS updated_goals;
        CREATE TEMP TABLE updated_goals
        AS
        WITH updater AS (
        UPDATE "Goals"
        SET
          status = 'In Progress',
          "updatedAt" = NOW()
        FROM goals_to_start
        WHERE id = gid
        RETURNING id, status
        )
        SELECT * FROM updater
        ;

        -- Final query for validation convenience
        SELECT
          ug.id "goalId",
          ug.status,
          igsc.id "goalStatusChangeId",
          igsc."userId",
          igsc."userName",
          igsc."userRoles",
          igsc."oldStatus",
          igsc."newStatus",
          igsc.reason,
          igsc."performedAt"
        FROM updated_goals ug
        LEFT JOIN inserted_goal_status_changes igsc
          ON igsc."goalId" = ug.id
        ORDER BY 1
        ;
      `,
        { transaction }
      );
    });
  },

  async down() {
    // no rollbacks of data fixes
  },
};
