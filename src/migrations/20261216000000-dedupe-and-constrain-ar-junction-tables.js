const { prepMigration } = require('../lib/migration');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const sessionSig = __filename;
      await prepMigration(queryInterface, transaction, sessionSig);
      return queryInterface.sequelize.query(
        /* sql */ `
        -- Link records between Activity Reports (or their Goals/Objectives) and other records
        -- capture the state of the linked record at approval time, so when duplicates exist
        -- we want to keep the best one. This removes existing duplicates from the tables that
        -- have them, then adds unique indexes to every junction pair that lacked one.
        --
        -- Tables with duplicates (cleaned up below):
        --   ActivityReportGoals                (activityReportId, goalId)
        --   ActivityReportObjectiveResources   (activityReportObjectiveId, resourceId)
        -- Tables that only get a new unique index:
        --   ActivityReportFiles                (activityReportId, fileId)
        --   ActivityReportResources            (activityReportId, resourceId)
        --   ActivityReportGoalFieldResponses   (activityReportGoalId, goalTemplateFieldPromptId)
        --   ActivityReportGoalResources        (activityReportGoalId, resourceId)
        --
        -- Deliberately NOT handled here (separate tickets):
        --   ActivityReportObjectiveCitations - duplicates are still being created at runtime
        --     (see cacheCitations in services/reportCache.js), the cause needs finding first
        --   ActivityReportApprovers - the existing unique index includes "deletedAt" so it does
        --     not stop duplicate active rows, but changing it needs its own analysis
        --
        -- How the surviving record of each duplicate set is chosen:
        --   1. the record with the most UPDATE entries in its ZAL table
        --   2. if the ZAL counts tie, the most recently updated ("updatedAt")
        --   3. if still tied, the most completely populated
        --   4. if still tied, the lowest id (first inserted)
        --   Exception: a record that is strictly the most recently updated AND strictly the
        --   most completely populated in its set wins even when it is not the ZAL winner.

        -------------------------------------------------------------------
        -- ActivityReportGoals
        -------------------------------------------------------------------

        -- Score every record that belongs to a duplicate set
        DROP TABLE IF EXISTS arg_scored;
        CREATE TEMP TABLE arg_scored
        AS
        WITH dupe_pairs AS (
          SELECT
            "activityReportId" arid,
            "goalId" gid
          FROM "ActivityReportGoals"
          GROUP BY 1,2
          HAVING COUNT(*) > 1
        ), dupes AS (
          SELECT
            arg.id argid,
            arid,
            gid,
            arg."updatedAt" updated_at,
            to_jsonb(arg) - ARRAY['id','createdAt','updatedAt','isActivelyEdited'] row_json
          FROM "ActivityReportGoals" arg
          JOIN dupe_pairs
            ON arg."activityReportId" = arid
            AND arg."goalId" = gid
        ), zal_updates AS (
          SELECT
            data_id,
            COUNT(*) zal_updates
          FROM "ZALActivityReportGoals"
          WHERE dml_type = 'UPDATE'
            AND data_id IN (SELECT argid FROM dupes)
          GROUP BY 1
        )
        SELECT
          argid,
          arid,
          gid,
          updated_at,
          COALESCE(zal_updates, 0) zal_updates,
          (
            SELECT COUNT(*)
            FROM jsonb_each(row_json) e
            WHERE e.value NOT IN ('null'::jsonb, '""'::jsonb, '[]'::jsonb, '{}'::jsonb)
          ) populated
        FROM dupes
        LEFT JOIN zal_updates
          ON data_id = argid
        ;

        -- Rank the records in each set on each signal
        DROP TABLE IF EXISTS arg_ranked;
        CREATE TEMP TABLE arg_ranked
        AS
        SELECT
          s.*,
          ROW_NUMBER() OVER (
            PARTITION BY arid, gid
            ORDER BY zal_updates DESC, updated_at DESC, populated DESC, argid
          ) preferred_rank,
          RANK() OVER (PARTITION BY arid, gid ORDER BY zal_updates DESC) zal_rank,
          RANK() OVER (PARTITION BY arid, gid ORDER BY updated_at DESC) recent_rank,
          RANK() OVER (PARTITION BY arid, gid ORDER BY populated DESC) populated_rank
        FROM arg_scored s
        ;

        -- Choose the survivor (winner_id) for each set. One row per record to be removed.
        DROP TABLE IF EXISTS arg_survivors;
        CREATE TEMP TABLE arg_survivors
        AS
        WITH tops AS (
          SELECT
            r.*,
            COUNT(*) FILTER (WHERE zal_rank = 1) OVER (PARTITION BY arid, gid) zal_tops,
            COUNT(*) FILTER (WHERE recent_rank = 1) OVER (PARTITION BY arid, gid) recent_tops,
            COUNT(*) FILTER (WHERE populated_rank = 1) OVER (PARTITION BY arid, gid) populated_tops
          FROM arg_ranked r
        ), picks AS (
          SELECT
            t.*,
            MAX(argid) FILTER (
              WHERE recent_rank = 1 AND recent_tops = 1
                AND populated_rank = 1 AND populated_tops = 1
            ) OVER (PARTITION BY arid, gid) override_id,
            MAX(argid) FILTER (WHERE preferred_rank = 1) OVER (PARTITION BY arid, gid) preferred_id
          FROM tops t
        )
        SELECT
          argid loser_id,
          COALESCE(override_id, preferred_id) winner_id,
          arid,
          gid,
          CASE
            WHEN override_id IS NOT NULL AND override_id != preferred_id
              THEN 'recency and completeness override'
            WHEN zal_tops = 1
              THEN 'most ZAL updates'
            ELSE 'tie-break on updatedAt, completeness, lowest id'
          END selection_basis
        FROM picks
        WHERE argid != COALESCE(override_id, preferred_id)
        ;

        -- ActivityReportGoalResources on the losers move to the survivor. If the survivor
        -- and its losers have more than one record for the same resource, keep the most
        -- recently updated one (ties favor the survivor's own record, then the lowest id).
        DROP TABLE IF EXISTS argr_plan;
        CREATE TEMP TABLE argr_plan
        AS
        WITH family AS (
          SELECT
            argr.id argrid,
            argr."activityReportGoalId" parent_id,
            argr."resourceId" resource_id,
            argr."updatedAt" updated_at,
            COALESCE(s.winner_id, argr."activityReportGoalId") winner_id
          FROM "ActivityReportGoalResources" argr
          LEFT JOIN arg_survivors s
            ON s.loser_id = argr."activityReportGoalId"
          WHERE argr."activityReportGoalId" IN (
            SELECT loser_id FROM arg_survivors
            UNION
            SELECT winner_id FROM arg_survivors
          )
        )
        SELECT
          family.*,
          ROW_NUMBER() OVER (
            PARTITION BY winner_id, resource_id
            ORDER BY updated_at DESC, (parent_id = winner_id) DESC, argrid
          ) keep_rank
        FROM family
        ;

        DROP TABLE IF EXISTS deleted_argr;
        CREATE TEMP TABLE deleted_argr
        AS
        WITH updater AS (
          DELETE FROM "ActivityReportGoalResources" argr
          USING argr_plan p
          WHERE argr.id = p.argrid
            AND p.keep_rank > 1
          RETURNING
            argr.id argrid,
            p.parent_id,
            p.winner_id
        )
        SELECT * FROM updater
        ;

        DROP TABLE IF EXISTS repointed_argr;
        CREATE TEMP TABLE repointed_argr
        AS
        WITH updater AS (
          UPDATE "ActivityReportGoalResources" argr
          SET "activityReportGoalId" = p.winner_id
          FROM argr_plan p
          WHERE argr.id = p.argrid
            AND p.keep_rank = 1
            AND p.parent_id != p.winner_id
          RETURNING
            argr.id argrid,
            p.parent_id old_parent_id,
            p.winner_id
        )
        SELECT * FROM updater
        ;

        -- Same for ActivityReportGoalFieldResponses, matched on goalTemplateFieldPromptId
        DROP TABLE IF EXISTS argfr_plan;
        CREATE TEMP TABLE argfr_plan
        AS
        WITH family AS (
          SELECT
            argfr.id argfrid,
            argfr."activityReportGoalId" parent_id,
            argfr."goalTemplateFieldPromptId" prompt_id,
            argfr."updatedAt" updated_at,
            COALESCE(s.winner_id, argfr."activityReportGoalId") winner_id
          FROM "ActivityReportGoalFieldResponses" argfr
          LEFT JOIN arg_survivors s
            ON s.loser_id = argfr."activityReportGoalId"
          WHERE argfr."activityReportGoalId" IN (
            SELECT loser_id FROM arg_survivors
            UNION
            SELECT winner_id FROM arg_survivors
          )
        )
        SELECT
          family.*,
          ROW_NUMBER() OVER (
            PARTITION BY winner_id, prompt_id
            ORDER BY updated_at DESC, (parent_id = winner_id) DESC, argfrid
          ) keep_rank
        FROM family
        ;

        DROP TABLE IF EXISTS deleted_argfr;
        CREATE TEMP TABLE deleted_argfr
        AS
        WITH updater AS (
          DELETE FROM "ActivityReportGoalFieldResponses" argfr
          USING argfr_plan p
          WHERE argfr.id = p.argfrid
            AND p.keep_rank > 1
          RETURNING
            argfr.id argfrid,
            p.parent_id,
            p.winner_id
        )
        SELECT * FROM updater
        ;

        DROP TABLE IF EXISTS repointed_argfr;
        CREATE TEMP TABLE repointed_argfr
        AS
        WITH updater AS (
          UPDATE "ActivityReportGoalFieldResponses" argfr
          SET "activityReportGoalId" = p.winner_id
          FROM argfr_plan p
          WHERE argfr.id = p.argfrid
            AND p.keep_rank = 1
            AND p.parent_id != p.winner_id
          RETURNING
            argfr.id argfrid,
            p.parent_id old_parent_id,
            p.winner_id
        )
        SELECT * FROM updater
        ;

        -- Remove the losing ActivityReportGoals
        DROP TABLE IF EXISTS deleted_args;
        CREATE TEMP TABLE deleted_args
        AS
        WITH updater AS (
          DELETE FROM "ActivityReportGoals" arg
          USING arg_survivors s
          WHERE arg.id = s.loser_id
          RETURNING
            arg.id argid,
            s.winner_id,
            s.selection_basis
        )
        SELECT * FROM updater
        ;

        -------------------------------------------------------------------
        -- ActivityReportObjectiveResources
        -- Nothing references these records, so choose survivors and delete.
        -------------------------------------------------------------------

        DROP TABLE IF EXISTS aror_scored;
        CREATE TEMP TABLE aror_scored
        AS
        WITH dupe_pairs AS (
          SELECT
            "activityReportObjectiveId" aroid,
            "resourceId" rid
          FROM "ActivityReportObjectiveResources"
          GROUP BY 1,2
          HAVING COUNT(*) > 1
        ), dupes AS (
          SELECT
            aror.id arorid,
            aroid,
            rid,
            aror."updatedAt" updated_at,
            to_jsonb(aror) - ARRAY['id','createdAt','updatedAt'] row_json
          FROM "ActivityReportObjectiveResources" aror
          JOIN dupe_pairs
            ON aror."activityReportObjectiveId" = aroid
            AND aror."resourceId" = rid
        ), zal_updates AS (
          SELECT
            data_id,
            COUNT(*) zal_updates
          FROM "ZALActivityReportObjectiveResources"
          WHERE dml_type = 'UPDATE'
            AND data_id IN (SELECT arorid FROM dupes)
          GROUP BY 1
        )
        SELECT
          arorid,
          aroid,
          rid,
          updated_at,
          COALESCE(zal_updates, 0) zal_updates,
          (
            SELECT COUNT(*)
            FROM jsonb_each(row_json) e
            WHERE e.value NOT IN ('null'::jsonb, '""'::jsonb, '[]'::jsonb, '{}'::jsonb)
          ) populated
        FROM dupes
        LEFT JOIN zal_updates
          ON data_id = arorid
        ;

        DROP TABLE IF EXISTS aror_ranked;
        CREATE TEMP TABLE aror_ranked
        AS
        SELECT
          s.*,
          ROW_NUMBER() OVER (
            PARTITION BY aroid, rid
            ORDER BY zal_updates DESC, updated_at DESC, populated DESC, arorid
          ) preferred_rank,
          RANK() OVER (PARTITION BY aroid, rid ORDER BY zal_updates DESC) zal_rank,
          RANK() OVER (PARTITION BY aroid, rid ORDER BY updated_at DESC) recent_rank,
          RANK() OVER (PARTITION BY aroid, rid ORDER BY populated DESC) populated_rank
        FROM aror_scored s
        ;

        DROP TABLE IF EXISTS aror_survivors;
        CREATE TEMP TABLE aror_survivors
        AS
        WITH tops AS (
          SELECT
            r.*,
            COUNT(*) FILTER (WHERE zal_rank = 1) OVER (PARTITION BY aroid, rid) zal_tops,
            COUNT(*) FILTER (WHERE recent_rank = 1) OVER (PARTITION BY aroid, rid) recent_tops,
            COUNT(*) FILTER (WHERE populated_rank = 1) OVER (PARTITION BY aroid, rid) populated_tops
          FROM aror_ranked r
        ), picks AS (
          SELECT
            t.*,
            MAX(arorid) FILTER (
              WHERE recent_rank = 1 AND recent_tops = 1
                AND populated_rank = 1 AND populated_tops = 1
            ) OVER (PARTITION BY aroid, rid) override_id,
            MAX(arorid) FILTER (WHERE preferred_rank = 1) OVER (PARTITION BY aroid, rid) preferred_id
          FROM tops t
        )
        SELECT
          arorid loser_id,
          COALESCE(override_id, preferred_id) winner_id,
          aroid,
          rid,
          CASE
            WHEN override_id IS NOT NULL AND override_id != preferred_id
              THEN 'recency and completeness override'
            WHEN zal_tops = 1
              THEN 'most ZAL updates'
            ELSE 'tie-break on updatedAt, completeness, lowest id'
          END selection_basis
        FROM picks
        WHERE arorid != COALESCE(override_id, preferred_id)
        ;

        -- Readers combine the sourceFields of every record for the same resource (see
        -- services/dashboards/resource.js), so each survivor takes the union of its set's
        -- sourceFields to keep that combined view the same after the losers are removed.
        -- "updatedAt" is left alone because nothing about the link itself changed.

        -- Every record in each duplicate set (survivor and losers), tagged with its survivor
        DROP TABLE IF EXISTS aror_set_members;
        CREATE TEMP TABLE aror_set_members
        AS
        SELECT DISTINCT
          winner_id,
          winner_id member_id
        FROM aror_survivors
        UNION
        SELECT
          winner_id,
          loser_id
        FROM aror_survivors
        ;

        DROP TABLE IF EXISTS merged_aror_source_fields;
        CREATE TEMP TABLE merged_aror_source_fields
        AS
        WITH set_source_fields AS (
          SELECT DISTINCT
            asm.winner_id,
            source_field
          FROM aror_set_members asm
          JOIN "ActivityReportObjectiveResources" aror
            ON aror.id = asm.member_id
          CROSS JOIN unnest(aror."sourceFields") source_field
        ), merged AS (
          SELECT
            winner_id,
            ARRAY_AGG(source_field ORDER BY source_field) source_fields
          FROM set_source_fields
          GROUP BY 1
        ), updater AS (
          UPDATE "ActivityReportObjectiveResources" aror
          SET "sourceFields" = m.source_fields
          FROM merged m
          WHERE aror.id = m.winner_id
            AND aror."sourceFields" IS DISTINCT FROM m.source_fields
          RETURNING
            aror.id arorid,
            m.source_fields
        )
        SELECT * FROM updater
        ;

        DROP TABLE IF EXISTS deleted_arors;
        CREATE TEMP TABLE deleted_arors
        AS
        WITH updater AS (
          DELETE FROM "ActivityReportObjectiveResources" aror
          USING aror_survivors s
          WHERE aror.id = s.loser_id
          RETURNING
            aror.id arorid,
            s.winner_id,
            s.selection_basis
        )
        SELECT * FROM updater
        ;

        -------------------------------------------------------------------
        -- Unique indexes on the junction pairs
        -------------------------------------------------------------------

        CREATE UNIQUE INDEX activity_report_goals_activity_report_id_goal_id_uniq
          ON "ActivityReportGoals" ("activityReportId", "goalId");
        CREATE UNIQUE INDEX activity_report_files_activity_report_id_file_id_uniq
          ON "ActivityReportFiles" ("activityReportId", "fileId");
        CREATE UNIQUE INDEX activity_report_resources_activity_report_id_resource_id_uniq
          ON "ActivityReportResources" ("activityReportId", "resourceId");
        CREATE UNIQUE INDEX activity_report_goal_field_responses_arg_id_prompt_id_uniq
          ON "ActivityReportGoalFieldResponses" ("activityReportGoalId", "goalTemplateFieldPromptId");
        CREATE UNIQUE INDEX activity_report_goal_resources_arg_id_resource_id_uniq
          ON "ActivityReportGoalResources" ("activityReportGoalId", "resourceId");
        CREATE UNIQUE INDEX activity_report_objective_resources_aro_id_resource_id_uniq
          ON "ActivityReportObjectiveResources" ("activityReportObjectiveId", "resourceId");

        -------------------------------------------------------------------
        -- What was done
        -- sets_found: duplicate sets found. records_removed should equal the surplus
        -- records in those sets. sets_remaining must be 0 (the unique indexes above would
        -- have failed otherwise).
        -------------------------------------------------------------------

        SELECT
          1 ord,
          'ActivityReportGoals' table_name,
          'duplicate sets found' stat,
          COUNT(DISTINCT (arid, gid)) amount
        FROM arg_scored
        UNION
        SELECT 2, 'ActivityReportGoals', 'records removed', COUNT(*) FROM deleted_args
        UNION
        SELECT
          3,
          'ActivityReportGoals',
          'removed: ' || selection_basis,
          COUNT(*)
        FROM deleted_args
        GROUP BY selection_basis
        UNION
        SELECT 4, 'ActivityReportGoalResources', 'moved to surviving goal', COUNT(*) FROM repointed_argr
        UNION
        SELECT 5, 'ActivityReportGoalResources', 'removed (conflict, older)', COUNT(*) FROM deleted_argr
        UNION
        SELECT 6, 'ActivityReportGoalFieldResponses', 'moved to surviving goal', COUNT(*) FROM repointed_argfr
        UNION
        SELECT 7, 'ActivityReportGoalFieldResponses', 'removed (conflict, older)', COUNT(*) FROM deleted_argfr
        UNION
        SELECT
          8,
          'ActivityReportGoals',
          'sets remaining',
          COUNT(*)
        FROM (
          SELECT 1
          FROM "ActivityReportGoals"
          GROUP BY "activityReportId", "goalId"
          HAVING COUNT(*) > 1
        ) remaining
        UNION
        SELECT
          10,
          'ActivityReportObjectiveResources',
          'duplicate sets found',
          COUNT(DISTINCT (aroid, rid))
        FROM aror_scored
        UNION
        SELECT 11, 'ActivityReportObjectiveResources', 'records removed', COUNT(*) FROM deleted_arors
        UNION
        SELECT
          12,
          'ActivityReportObjectiveResources',
          'removed: ' || selection_basis,
          COUNT(*)
        FROM deleted_arors
        GROUP BY selection_basis
        UNION
        SELECT
          14,
          'ActivityReportObjectiveResources',
          'survivors with merged sourceFields',
          COUNT(*)
        FROM merged_aror_source_fields
        UNION
        SELECT
          15,
          'ActivityReportObjectiveResources',
          'sets remaining',
          COUNT(*)
        FROM (
          SELECT 1
          FROM "ActivityReportObjectiveResources"
          GROUP BY "activityReportObjectiveId", "resourceId"
          HAVING COUNT(*) > 1
        ) remaining
        ORDER BY 1, 3
        ;
      `,
        { transaction }
      );
    });
  },

  async down(queryInterface) {
    // The removed duplicate records are not restored (their prior state is retained in
    // the ZAL tables). Only the unique indexes are rolled back.
    await queryInterface.sequelize.transaction(async (transaction) => {
      const sessionSig = __filename;
      await prepMigration(queryInterface, transaction, sessionSig);
      return queryInterface.sequelize.query(
        /* sql */ `
        DROP INDEX IF EXISTS activity_report_goals_activity_report_id_goal_id_uniq;
        DROP INDEX IF EXISTS activity_report_files_activity_report_id_file_id_uniq;
        DROP INDEX IF EXISTS activity_report_resources_activity_report_id_resource_id_uniq;
        DROP INDEX IF EXISTS activity_report_goal_field_responses_arg_id_prompt_id_uniq;
        DROP INDEX IF EXISTS activity_report_goal_resources_arg_id_resource_id_uniq;
        DROP INDEX IF EXISTS activity_report_objective_resources_aro_id_resource_id_uniq;
      `,
        { transaction }
      );
    });
  },
};
