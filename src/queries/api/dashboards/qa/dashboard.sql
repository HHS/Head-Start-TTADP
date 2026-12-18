/* 
JSON: {
  "name": "QA Dashboard: dashboard",
  "description": {
    "standard": "Aggregated data for delivery methods and roles in activity reports.",
    "technical": "Filters and aggregates data for reporting on delivery methods and user roles from activity reports."
  },
  "output": {
    "defaultName": "qa_dashboard",
    "schema": [
      {
        "columnName": "data_set",
        "type": "string",
        "nullable": false,
        "description": "The name of the dataset being returned."
      },
      {
        "columnName": "records",
        "type": "number",
        "nullable": false,
        "description": "The number of records in the dataset."
      },
      {
        "columnName": "data",
        "type": "jsonb",
        "nullable": false,
        "description": "The actual data for the dataset, returned as a JSON object."
      },
      {
        "columnName": "active_filters",
        "type": "string[]",
        "nullable": false,
        "description": "Array of active filters applied during the query execution."
      }
    ],
    "multipleDataSets": [
      {
        "name": "delivery_method_graph",
        "defaultName": "Delivery Method Graph",
        "description": "Aggregated data showing the number and percentage of activity reports by delivery method.",
        "schema": [
          {
            "columnName": "month",
            "type": "date",
            "nullable": false,
            "description": "The month of the activity report."
          },
          {
            "columnName": "in_person_count",
            "type": "number",
            "nullable": false,
            "description": "The count of in-person activity reports."
          },
          {
            "columnName": "virtual_count",
            "type": "number",
            "nullable": false,
            "description": "The count of virtual activity reports."
          },
          {
            "columnName": "hybrid_count",
            "type": "number",
            "nullable": false,
            "description": "The count of hybrid activity reports."
          },
          {
            "columnName": "in_person_percentage",
            "type": "decimal",
            "nullable": false,
            "description": "The percentage of in-person activity reports."
          },
          {
            "columnName": "virtual_percentage",
            "type": "decimal",
            "nullable": false,
            "description": "The percentage of virtual activity reports."
          },
          {
            "columnName": "hybrid_percentage",
            "type": "decimal",
            "nullable": false,
            "description": "The percentage of hybrid activity reports."
          }
        ]
      },
      {
        "name": "role_graph",
        "defaultName": "Role Graph",
        "description": "Aggregated data showing the roles of creators in activity reports and their respective counts and percentages.",
        "schema": [
          {
            "columnName": "role_name",
            "type": "string",
            "nullable": false,
            "description": "The name of the role associated with the activity report creator."
          },
          {
            "columnName": "role_count",
            "type": "number",
            "nullable": false,
            "description": "The count of activity reports created by users with this role."
          },
          {
            "columnName": "percentage",
            "type": "decimal",
            "nullable": false,
            "description": "The percentage of activity reports created by users with this role."
          }
        ]
      },
      {
        "name": "activity_widget",
        "defaultName": "Activity Widget",
        "description": "Number of activity reports matching filters",
        "schema": [
          {
            "columnName": "filtered_reports",
            "type": "number",
            "nullable": false,
            "description": "The number of reports that match the filters."
          }
        ]
      },
      {
        "name": "process_log",
        "defaultName": "Process Log",
        "description": "Log of actions and record counts from query processing.",
        "schema": [
          {
            "columnName": "action",
            "type": "string",
            "nullable": false,
            "description": "Description of the process action."
          },
          {
            "columnName": "record_cnt",
            "type": "number",
            "nullable": false,
            "description": "Number of records affected by the action."
          }
        ]
      }
    ]
  },
  "filters": [
    {
      "name": "recipient",
      "type": "string[]",
      "display": "Recipient Names",
      "description": "Filter based on the names of the recipients.",
      "supportsExclusion": true,
      "supportsFuzzyMatch": true,
      "options": {
        "query": {
          "sqlQuery": "SELECT name FROM \"Recipients\"",
          "column": "name"
        }
      }
    },
    {
      "name": "grantNumber",
      "type": "string[]",
      "display": "Grant Numbers",
      "description": "Filter based on the grant numbers.",
      "supportsExclusion": true,
      "supportsFuzzyMatch": true,
      "options": {
        "query": {
          "sqlQuery": "SELECT number FROM \"Grants\"",
          "column": "number"
        }
      }
    },
        {
      "name": "status",
      "type": "string[]",
      "display": "Goal status",
      "description": "Filter based on the goal status.",
      "supportsExclusion": true,
      "supportsFuzzyMatch": true,
      "options": {
        "query": {
          "sqlQuery": "SELECT status FROM \"Goals\"",
          "column": "status"
        }
      }
    },
    {
      "name": "programType",
      "type": "string[]",
      "display": "Program Type",
      "description": "Filter based on the type of program.",
      "supportsExclusion": true,
      "options": {
        "query": {
          "sqlQuery": "SELECT DISTINCT \"programType\" FROM \"Programs\" ORDER BY 1",
          "column": "programType"
        }
      }
    },
    {
      "name": "stateCode",
      "type": "string[]",
      "display": "State Code",
      "description": "Filter based on the state code.",
      "supportsExclusion": true,
      "options": {
        "query": {
          "sqlQuery": "SELECT DISTINCT \"stateCode\" FROM \"Grants\" ORDER BY 1",
          "column": "stateCode"
        }
      }
    },
    {
      "name": "region",
      "type": "integer[]",
      "display": "Region IDs",
      "description": "Filter based on region identifiers.",
      "options": {
        "staticValues": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
      }
    },
    {
      "name": "group",
      "type": "integer[]",
      "display": "Group",
      "description": "Filter based on group membership.",
      "supportsExclusion": true
    },
    {
      "name": "currentUserId",
      "type": "integer[]",
      "display": "Current User",
      "description": "Filter based on the current user ID.",
      "supportsExclusion": true
    },
    {
      "name": "activityReportGoalResponse",
      "type": "string[]",
      "display": "Activity Report Goal Response",
      "description": "Filter based on goal field responses in activity reports.",
      "supportsExclusion": true
    },
    {
      "name": "startDate",
      "type": "date[]",
      "display": "Start Date",
      "description": "Filter based on the start date of the activity reports.",
      "supportsExclusion": true
    },
    {
      "name": "endDate",
      "type": "date[]",
      "display": "End Date",
      "description": "Filter based on the end date of the activity reports.",
      "supportsExclusion": true
    },
    {
      "name": "reportId",
      "type": "string[]",
      "display": "Report Ids",
      "description": "Filter based on the report ids.",
      "supportsExclusion": true,
      "supportsFuzzyMatch": true
    },
    {
      "name": "targetPopulations",
      "type": "string[]",
      "display": "Target populations",
      "description": "Filter based on the selected target populations.",
      "supportsExclusion": true
    },
    {
      "name": "topic",
      "type": "string[]",
      "display": "Topics",
      "description": "Filter based on the selected topics.",
      "supportsExclusion": true
    },
    {
      "name": "ttaType",
      "type": "string[]",
      "display": "TTA type",
      "description": "Filter based on the selected TTA type.",
      "supportsExclusion": true
    },
    {
      "name": "reportText",
      "type": "string[]",
      "display": "Report text",
      "description": "Filter based on any of the free-form text fields on a report.",
      "supportsExclusion": true,
      "supportsFuzzyMatch": true
    },
    {
      "name": "role",
      "type": "string[]",
      "display": "Specialist role",
      "description": "Filter based on the selected Specialist role.",
      "supportsExclusion": true
    },
    {
      "name": "reason",
      "type": "string[]",
      "display": "Reasons",
      "description": "Filter based on the selected reasons.",
      "supportsExclusion": true
    },
    {
      "name": "goalName",
      "type": "string[]",
      "display": "Goal Text",
      "description": "Filter based on the text of the goal.",
      "supportsExclusion": true,
      "supportsFuzzyMatch": true
    },
    {
      "name": "standard",
      "type": "string[]",
      "display": "Goal category",
      "description": "Filter based on the goal category (goal template standard) of goals on the report.",
      "supportsExclusion": true
    },
    {
      "name": "singleOrMultiRecipients",
      "type": "string[]",
      "display": "Single or multiple recipients",
      "description": "Filter based on the number of recipients."
    }
  ]
}
*/
DO $$
DECLARE
    -- Declare filter variables
    recipient_filter TEXT := NULLIF(current_setting('ssdi.recipient', true), '');
    program_type_filter TEXT := NULLIF(current_setting('ssdi.programType', true), '');
    grant_numbers_filter TEXT := NULLIF(current_setting('ssdi.grantNumber', true), '');
    state_code_filter TEXT := NULLIF(current_setting('ssdi.stateCode', true), '');
    region_ids_filter TEXT := NULLIF(current_setting('ssdi.region', true), '');
    group_filter TEXT := NULLIF(current_setting('ssdi.group', true), '');
    current_user_id_filter TEXT := NULLIF(current_setting('ssdi.currentUserId', true), '');
    goal_name_filter TEXT := NULLIF(current_setting('ssdi.goalName', true), '');
    activity_report_goal_response_filter TEXT := NULLIF(current_setting('ssdi.activityReportGoalResponse', true), '');
    report_id_filter TEXT := NULLIF(current_setting('ssdi.reportId', true), '');
    start_date_filter TEXT := NULLIF(current_setting('ssdi.startDate', true), '');
    end_date_filter TEXT := NULLIF(current_setting('ssdi.endDate', true), '');
    reason_filter TEXT := NULLIF(current_setting('ssdi.reason', true), '');
    target_populations_filter TEXT := NULLIF(current_setting('ssdi.targetPopulations', true), '');
    tta_type_filter TEXT := NULLIF(current_setting('ssdi.ttaType', true), '');
    tta_type_filter_normalized TEXT := NULL;
    report_text_filter TEXT := NULLIF(current_setting('ssdi.reportText', true), '');
    topic_filter TEXT := NULLIF(current_setting('ssdi.topic', true), '');
    recipient_single_or_multi_filter TEXT := NULLIF(current_setting('ssdi.singleOrMultiRecipients', true), '');
    roles_filter TEXT := NULLIF(current_setting('ssdi.role', true), '');
    standard_filter TEXT := NULLIF(current_setting('ssdi.standard', true), '');

    -- Declare `.not` variables
    recipient_not_filter BOOLEAN := COALESCE(current_setting('ssdi.recipient.not', true), 'false') = 'true';
    program_type_not_filter BOOLEAN := COALESCE(current_setting('ssdi.programType.not', true), 'false') = 'true';
    grant_numbers_not_filter BOOLEAN := COALESCE(current_setting('ssdi.grantNumber.not', true), 'false') = 'true';
    state_code_not_filter BOOLEAN := COALESCE(current_setting('ssdi.stateCode.not', true), 'false') = 'true';
    region_ids_not_filter BOOLEAN := COALESCE(current_setting('ssdi.region.not', true), 'false') = 'true';
    group_not_filter BOOLEAN := COALESCE(current_setting('ssdi.group.not', true), 'false') = 'true';
    current_user_id_not_filter BOOLEAN := COALESCE(current_setting('ssdi.currentUserId.not', true), 'false') = 'true';
    goal_name_not_filter BOOLEAN := COALESCE(current_setting('ssdi.goalName.not', true), 'false') = 'true';
    activity_report_goal_response_not_filter BOOLEAN := COALESCE(current_setting('ssdi.activityReportGoalResponse.not', true), 'false') = 'true';
    report_id_not_filter BOOLEAN := COALESCE(current_setting('ssdi.reportId.not', true), 'false') = 'true';
    start_date_not_filter BOOLEAN := COALESCE(current_setting('ssdi.startDate.not', true), 'false') = 'true';
    end_date_not_filter BOOLEAN := COALESCE(current_setting('ssdi.endDate.not', true), 'false') = 'true';
    reason_not_filter BOOLEAN := COALESCE(current_setting('ssdi.reason.not', true), 'false') = 'true';
    target_populations_not_filter BOOLEAN := COALESCE(current_setting('ssdi.targetPopulations.not', true), 'false') = 'true';
    tta_type_not_filter BOOLEAN := COALESCE(current_setting('ssdi.ttaType.not', true), 'false') = 'true';
    report_text_not_filter BOOLEAN := COALESCE(current_setting('ssdi.reportText.not', true), 'false') = 'true';
    topic_not_filter BOOLEAN := COALESCE(current_setting('ssdi.topic.not', true), 'false') = 'true';
    recipient_single_or_multi_not_filter BOOLEAN := COALESCE(current_setting('ssdi.singleOrMultiRecipients.not', true), 'false') = 'true';
    roles_not_filter BOOLEAN := COALESCE(current_setting('ssdi.role.not', true), 'false') = 'true';
    standard_not_filter BOOLEAN := COALESCE(current_setting('ssdi.standard.not', true), 'false') = 'true';

BEGIN
  IF tta_type_filter IS NOT NULL THEN
    SELECT
      string_agg(v.value, ',' ORDER BY v.first_position)
    INTO tta_type_filter_normalized
    FROM (
      SELECT
        value::text AS value,
        MIN(ordinality) AS first_position
      FROM json_array_elements_text(COALESCE(tta_type_filter, '[]')::json) WITH ORDINALITY AS t(value, ordinality)
      WHERE value::text IN ('technical-assistance', 'training', 'training,technical-assistance')
      GROUP BY value::text
    ) v;
  END IF;
---------------------------------------------------------------------------------------------------
-- Step 0.1: make a table to hold applied filters
  DROP TABLE IF EXISTS process_log;
  CREATE TEMP TABLE IF NOT EXISTS process_log(
    action TEXT,
    record_cnt int,
    occured_at TIMESTAMP DEFAULT NOW()
  );
---------------------------------------------------------------------------------------------------
-- Step 1.1: Seed filtered_grants
  DROP TABLE IF EXISTS filtered_grants;
  CREATE TEMP TABLE IF NOT EXISTS filtered_grants (id INT);

  WITH seed_filtered_grants AS (
    INSERT INTO filtered_grants (id)
    SELECT
      id
    FROM "Grants"
    WHERE COALESCE(deleted, false) = false
    GROUP BY 1
    ORDER BY 1
    RETURNING id
  )
  INSERT INTO process_log (action, record_cnt)
  SELECT
    'Seed filtered_grants' AS action,
    COUNT(*)
  FROM seed_filtered_grants
  GROUP BY 1;
---------------------------------------------------------------------------------------------------
-- Step 1.2: If grant filters active, delete from filtered_grants any grarnts filtered grants
  IF
    recipient_filter IS NOT NULL OR
    program_type_filter IS NOT NULL OR
    grant_numbers_filter IS NOT NULL OR
    state_code_filter IS NOT NULL OR
    region_ids_filter IS NOT NULL
  THEN
  raise notice 'applying filter';
    WITH
      applied_filtered_grants AS (
        SELECT
          gr.id
        FROM filtered_grants fgr
        JOIN "Grants" gr
        ON fgr.id = gr.id
        WHERE 1 = 1
        -- Filter for recipients if ssdi.recipients is defined
        AND (
          recipient_filter IS NULL
          OR (
            EXISTS (
              SELECT 1
              FROM "Recipients" r
              WHERE r.id = gr."recipientId"
              AND EXISTS (
                SELECT 1
                FROM json_array_elements_text(COALESCE(recipient_filter, '[]')::json) AS value
                WHERE r.name ~* value::text
              )
            ) != recipient_not_filter
          )
        )
        -- Filter for programType if ssdi.programType is defined
        AND (
          program_type_filter IS NULL
          OR (
            EXISTS (
              SELECT 1
              FROM "Programs" p
              WHERE p."grantId" = gr.id
              AND EXISTS (
                SELECT 1
                FROM json_array_elements_text(COALESCE(program_type_filter, '[]')::json) AS value
                WHERE (
                  value::text = 'EHS' AND p."programType" IN ('EHS', 'AIAN EHS', 'Migrant EHS')
                )
                OR (
                  value::text = 'HS' AND p."programType" IN ('HS', 'AIAN HS', 'Migrant HS')
                )
              )
            ) != program_type_not_filter
          )
        )
        -- Filter for grantNumbers if ssdi.grantNumbers is defined
        AND (
          grant_numbers_filter IS NULL
          OR (
          EXISTS (
            SELECT 1
            FROM json_array_elements_text(COALESCE(grant_numbers_filter, '[]')::json) AS value
            WHERE gr.number ~* value::text
          ) != grant_numbers_not_filter
          )
        )
        -- Filter for stateCode if ssdi.stateCode is defined
        AND (
          state_code_filter IS NULL
          OR (
            COALESCE(state_code_filter, '[]')::jsonb @> to_jsonb(gr."stateCode") != state_code_not_filter
          )
        )
        -- Filter for regionIds if ssdi.regionIds is defined
        AND (
          region_ids_filter IS NULL
          OR (
            COALESCE(region_ids_filter, '[]')::jsonb @> to_jsonb(gr."regionId")::jsonb
          )
        )
        GROUP BY 1
        ORDER BY 1
      ),
      applied_filtered_out_grants AS (
        SELECT
          fgr.id
        FROM filtered_grants fgr
        LEFT JOIN applied_filtered_grants afgr ON fgr.id = afgr.id
        GROUP BY 1
        HAVING COUNT(afgr.id) = 0
        ORDER BY 1
      ),
      delete_from_grant_filter AS (
        DELETE FROM filtered_grants fgr
        USING applied_filtered_out_grants afogr
        WHERE fgr.id = afogr.id
        RETURNING fgr.id
      )
      INSERT INTO process_log (action, record_cnt)
      SELECT
        'Apply Grant Filters' AS action,
        COUNT(*)
      FROM delete_from_grant_filter
      GROUP BY 1;
  END IF;
---------------------------------------------------------------------------------------------------
-- Step 1.3: If grant filters active, delete from filtered_grants any grarnts filtered grants
  IF
    group_filter IS NOT NULL
  THEN
    WITH
      applied_filtered_grants AS (
        SELECT
          fgr.id
        FROM filtered_grants fgr
        -- Apply the group filter per grant, not per joined group row, so that
        -- "group is not X" drops any grant in a selected group (even if it is also
        -- in another group) and keeps grants that belong to no group.
        WHERE group_filter IS NULL
        OR (
          EXISTS (
            SELECT 1
            FROM "GroupGrants" gg
            JOIN "Groups" g
            ON gg."groupId" = g.id
            WHERE gg."grantId" = fgr.id
            AND group_filter::jsonb @> to_jsonb(g.id)
            -- Only groups visible to the user: shared with everyone, or the user collaborates
            AND (
              g."sharedWith" = 'Everyone'
              OR EXISTS (
                SELECT 1
                FROM "GroupCollaborators" gc
                WHERE gc."groupId" = g.id
                AND gc."deletedAt" IS NULL
                AND (
                  current_user_id_filter IS NULL
                  OR current_user_id_filter::jsonb @> to_jsonb(gc."userId")
                )
              )
            )
          ) != group_not_filter
        )
      ),
      applied_filtered_out_grants AS (
        SELECT
          fgr.id
        FROM filtered_grants fgr
        LEFT JOIN applied_filtered_grants afgr ON fgr.id = afgr.id
        GROUP BY 1
        HAVING COUNT(afgr.id) = 0
        ORDER BY 1
      ),
      delete_from_grant_filter AS (
        DELETE FROM filtered_grants fgr
        USING applied_filtered_out_grants afogr
        WHERE fgr.id = afogr.id
        RETURNING fgr.id
      )
      INSERT INTO process_log (action, record_cnt)
      SELECT
        'Apply Grant Filters' AS action,
        COUNT(*)
      FROM delete_from_grant_filter
      GROUP BY 1;
  END IF;
---------------------------------------------------------------------------------------------------
-- Step 2.1: Seed filtered_goals using filtered_grants
  DROP TABLE IF EXISTS filtered_goals;
  CREATE TEMP TABLE IF NOT EXISTS filtered_goals (id INT);

  WITH seed_filtered_goals AS (
      INSERT INTO filtered_goals (id)
      SELECT
        g.id
      FROM "Goals" g
      JOIN filtered_grants fgr
      ON g."grantId" = fgr.id
      WHERE g."deletedAt" IS NULL
      AND g."mapsToParentGoalId" IS NULL
      GROUP BY 1
      ORDER BY 1
      RETURNING id
  )
  INSERT INTO process_log (action, record_cnt)
  SELECT
    'Seed filtered_goals' AS action,
    COUNT(*)
  FROM seed_filtered_goals
  GROUP BY 1;
---------------------------------------------------------------------------------------------------
-- Step 2.2 If grant filters active, delete from filtered_goals for any goals filtered, delete from filtered_grants using filtered_goals

    IF
        goal_name_filter IS NOT NULL
    THEN
    WITH
      applied_filtered_goals AS (
        SELECT
          g.id
        FROM filtered_goals fg
        JOIN "Goals" g
        ON fg.id = g.id
        -- Filter for name if ssdi.goalName is defined
        AND (
          goal_name_filter IS NULL
          OR (
          EXISTS (
            SELECT 1
            FROM json_array_elements_text(
            COALESCE(goal_name_filter, '[]')::json
            ) AS value
            WHERE g.name ~* value::text
          ) != goal_name_not_filter
          )
        )
        WHERE 1 = 1
        GROUP BY 1
        ORDER BY 1
      ),
        applied_filtered_out_goals AS (
          SELECT
            fg.id
          FROM filtered_goals fg
          LEFT JOIN applied_filtered_goals afg ON fg.id = afg.id
          GROUP BY 1
          HAVING COUNT(afg.id) = 0
          ORDER BY 1
        ),
        delete_from_goal_filter AS (
          DELETE FROM filtered_goals fg
          USING applied_filtered_out_goals afog
          WHERE fg.id = afog.id
          RETURNING fg.id
        ),
        applied_filtered_out_grants AS (
          SELECT
              fgr.id
          FROM filtered_grants fgr
          LEFT JOIN "Goals" g ON fgr.id = g."grantId"
          LEFT JOIN filtered_goals fg ON g.id = fg.id
          GROUP BY 1
          HAVING COUNT(fg.id) = 0
          ORDER BY 1
        ),
        delete_from_grant_filter AS (
          DELETE FROM filtered_grants fgr
          USING applied_filtered_out_grants afog
          WHERE fgr.id = afog.id
          RETURNING fgr.id
        )
      INSERT INTO process_log (action, record_cnt)
      SELECT
        'Apply Goal Filters' AS action,
        COUNT(*)
      FROM delete_from_goal_filter
      GROUP BY 1
      UNION
      SELECT
        'Apply Goal Filters To Grants' AS action,
        COUNT(*)
      FROM delete_from_grant_filter
      GROUP BY 1;
  END IF;
---------------------------------------------------------------------------------------------------
-- Step 3.1: Seed filterd_activity_reports
  DROP TABLE IF EXISTS filtered_activity_reports;
  CREATE TEMP TABLE IF NOT EXISTS filtered_activity_reports (id INT);

  WITH seed_filtered_activity_reports AS (
    INSERT INTO filtered_activity_reports (id)
    SELECT
        a.id
    FROM "ActivityReports" a
    LEFT JOIN "ActivityRecipients" ar
        ON a.id = ar."activityReportId"
    LEFT JOIN filtered_grants fgr
        ON ar."grantId" = fgr.id
    WHERE a."calculatedStatus" = 'approved'
    AND (
      fgr.id IS NOT NULL
      OR (
        EXISTS (
          SELECT 1
          FROM "ActivityRecipients" ar_scope
          JOIN "Grants" gr_scope
            ON ar_scope."grantId" = gr_scope.id
          WHERE ar_scope."activityReportId" = a.id
        )
        AND
        recipient_filter IS NULL
        AND program_type_filter IS NULL
        AND grant_numbers_filter IS NULL
        AND state_code_filter IS NULL
        AND group_filter IS NULL
        AND goal_name_filter IS NULL
        AND (
          region_ids_filter IS NULL
          OR (
            COALESCE(region_ids_filter, '[]')::jsonb @> to_jsonb(a."regionId")::jsonb
          ) != region_ids_not_filter
        )
      )
    )
    GROUP BY 1
    ORDER BY 1
    RETURNING
      id
  )
  INSERT INTO process_log (action, record_cnt)
  SELECT
    'Seed filtered_activity_reports' AS action,
    COUNT(*)
  FROM seed_filtered_activity_reports
  GROUP BY 1;
---------------------------------------------------------------------------------------------------
-- Step 3.2: If activity reports filters (set 1), delete from filtered_activity_reports for any activity reports filtered, delete from filtered_goals using filterd_activity_reports, delete from filtered_grants using filtered_goals
    IF
        report_id_filter IS NOT NULL OR
        start_date_filter IS NOT NULL OR
        end_date_filter IS NOT NULL OR
        activity_report_goal_response_filter IS NOT NULL OR
        reason_filter IS NOT NULL OR
        target_populations_filter IS NOT NULL OR
        tta_type_filter IS NOT NULL
    THEN
    WITH
      applied_filtered_activity_reports AS (
        SELECT
          a.id "activityReportId"
        FROM filtered_activity_reports fa
        JOIN "ActivityReports" a
        ON fa.id = a.id
        WHERE a."calculatedStatus" = 'approved'
        -- Filter for reportId if ssdi.reportId is defined
        AND (
          report_id_filter IS NULL
          OR (
            EXISTS (
              SELECT 1
              FROM json_array_elements_text(COALESCE(report_id_filter, '[]')::json) AS value
              WHERE CONCAT('R', LPAD(a."regionId"::text, 2, '0'), '-AR-', a.id) ~* value::text
              OR COALESCE(a."legacyId",'') ~* value::text
            ) != report_id_not_filter
          )
        )
        -- Filter for startDate dates between two values if ssdi.startDate is defined
        AND (
          start_date_filter IS NULL
          OR (
            CASE
              WHEN json_array_length(COALESCE(start_date_filter, '[]')::json) <= 1 THEN
                CASE
                  WHEN start_date_not_filter THEN
                    a."startDate"::date <= (
                      SELECT MIN(value::date)
                      FROM json_array_elements_text(COALESCE(start_date_filter, '[]')::json) AS value
                    )
                  ELSE
                    a."startDate"::date >= (
                      SELECT MIN(value::date)
                      FROM json_array_elements_text(COALESCE(start_date_filter, '[]')::json) AS value
                    )
                END
              ELSE
                (
                  a."startDate"::date >= (
                    SELECT MIN(value::date)
                    FROM json_array_elements_text(COALESCE(start_date_filter, '[]')::json) AS value
                  )
                  AND a."startDate"::date <= (
                    SELECT MAX(value::date)
                    FROM json_array_elements_text(COALESCE(start_date_filter, '[]')::json) AS value
                  )
                ) != start_date_not_filter
            END
          )
        )
        -- Filter for endDate dates between two values if ssdi.endDate is defined
        AND (
          end_date_filter IS NULL
          OR (
            CASE
              WHEN json_array_length(COALESCE(end_date_filter, '[]')::json) <= 1 THEN
                CASE
                  WHEN end_date_not_filter THEN
                    a."endDate"::date <= (
                      SELECT MIN(value::date)
                      FROM json_array_elements_text(COALESCE(end_date_filter, '[]')::json) AS value
                    )
                  ELSE
                    a."endDate"::date >= (
                      SELECT MIN(value::date)
                      FROM json_array_elements_text(COALESCE(end_date_filter, '[]')::json) AS value
                    )
                END
              ELSE
                (
                  a."endDate"::date >= (
                    SELECT MIN(value::date)
                    FROM json_array_elements_text(COALESCE(end_date_filter, '[]')::json) AS value
                  )
                  AND a."endDate"::date <= (
                    SELECT MAX(value::date)
                    FROM json_array_elements_text(COALESCE(end_date_filter, '[]')::json) AS value
                  )
                ) != end_date_not_filter
            END
          )
        )
        -- Filter for activityReportGoalResponse if ssdi.activityReportGoalResponse is defined
        AND (
          activity_report_goal_response_filter IS NULL
          OR (
            EXISTS (
              SELECT 1
              FROM "ActivityReportGoals" arg
              JOIN "ActivityReportGoalFieldResponses" argfr
              ON arg.id = argfr."activityReportGoalId"
              WHERE arg."activityReportId" = a.id
              AND (
                argfr."response"::TEXT[] && ARRAY(
                  SELECT value::text
                  FROM json_array_elements_text(
                    COALESCE(activity_report_goal_response_filter, '[]')::json
                  ) AS value
                )
              )
            ) != activity_report_goal_response_not_filter
          )
        )
        -- Filter for reason if ssdi.reason is defined, for array columns
        AND (
          reason_filter IS NULL
          OR (
          (a."reason"::TEXT[] && ARRAY(
            SELECT value::text
            FROM json_array_elements_text(COALESCE(reason_filter, '[]')::json)
          )) != reason_not_filter
          )
        )
        -- Filter for targetPopulations if ssdi.targetPopulations is defined, for array columns
        AND (
          target_populations_filter IS NULL
          OR (
          (a."targetPopulations"::TEXT[] && ARRAY(
            SELECT value::text
            FROM json_array_elements_text(COALESCE(target_populations_filter, '[]')::json)
          )) != target_populations_not_filter
          )
        )
        -- Filter for ttaType using the same normalized, case-insensitive comparison semantics as AR scopes
        AND (
          tta_type_filter IS NULL
          OR (
            tta_type_filter_normalized IS NOT NULL
            AND (
              COALESCE(ARRAY_TO_STRING(a."ttaType", ','), '') ILIKE tta_type_filter_normalized
            ) != tta_type_not_filter
          )
        )
        GROUP BY 1
        ORDER BY 1
      ),
        applied_filtered_out_activity_reports AS (
          SELECT
            fa.id
          FROM filtered_activity_reports fa
          LEFT JOIN applied_filtered_activity_reports afa ON fa.id = afa."activityReportId"
          GROUP BY 1
          HAVING COUNT(afa."activityReportId") = 0
          ORDER BY 1
        ),
        delete_from_activity_report_filter AS (
          DELETE FROM filtered_activity_reports fa
          USING applied_filtered_out_activity_reports afaoar
          WHERE fa.id = afaoar.id
          RETURNING fa.id
        ),
        applied_filtered_out_goals AS (
          SELECT
              fg.id
          FROM filtered_goals fg
          LEFT JOIN "ActivityReportGoals" arg ON fg.id = arg."goalId"
          LEFT JOIN filtered_activity_reports fa ON arg."activityReportId" = fa.id
          GROUP BY 1
          HAVING COUNT(fa.id) = 0
          ORDER BY 1
        ),
        delete_from_goal_filter AS (
          DELETE FROM filtered_goals fg
          USING applied_filtered_out_goals afog
          WHERE fg.id = afog.id
          RETURNING fg.id
        ),
        applied_filtered_out_grants AS (
          SELECT
              fgr.id
          FROM filtered_grants fgr
          LEFT JOIN "Goals" g ON fgr.id = g."grantId"
          LEFT JOIN filtered_goals fg ON g.id = fg.id
          GROUP BY 1
          HAVING COUNT(fg.id) = 0
          ORDER BY 1
        ),
        delete_from_grant_filter AS (
          DELETE FROM filtered_grants fgr
          USING applied_filtered_out_grants afog
          WHERE fgr.id = afog.id
          RETURNING fgr.id
        )
      INSERT INTO process_log (action, record_cnt)
      SELECT
        'Apply Activity Report Filters' AS action,
        COUNT(*)
      FROM delete_from_activity_report_filter
      GROUP BY 1
      UNION
      SELECT
        'Apply Activity Report Filters To Goals' AS action,
        COUNT(*)
      FROM delete_from_goal_filter
      GROUP BY 1
      UNION
      SELECT
        'Apply Activity Report Filters To Grants' AS action,
        COUNT(*)
      FROM delete_from_grant_filter
      GROUP BY 1;
  END IF;
---------------------------------------------------------------------------------------------------
-- Step 3.3: If activity reports filters (set 2: report text, topic, goal category), delete from filtered_activity_reports for any activity reports filtered, delete from filtered_goals using filterd_activity_reports, delete from filtered_grants using filtered_goals
  IF
        report_text_filter IS NOT NULL OR
    topic_filter IS NOT NULL OR
    standard_filter IS NOT NULL
    THEN
    WITH
      report_text_search AS (
        SELECT
          '%' || LOWER(STRING_AGG(value, ',' ORDER BY position)) || '%' AS search_pattern
        FROM json_array_elements_text(COALESCE(report_text_filter, '[]')::json)
          WITH ORDINALITY AS terms(value, position)
        HAVING report_text_filter IS NOT NULL
      ),
      report_text_matching_reports AS (
        SELECT
          fa.id
        FROM filtered_activity_reports fa
        JOIN "ActivityReports" a ON fa.id = a.id
        CROSS JOIN report_text_search rts
        WHERE
          LOWER(COALESCE(a.context, '')) LIKE rts.search_pattern
          OR LOWER(COALESCE(a."additionalNotes", '')) LIKE rts.search_pattern

        UNION

        SELECT
          fa.id
        FROM "ActivityReportGoals" arg
        JOIN filtered_activity_reports fa ON fa.id = arg."activityReportId"
        CROSS JOIN report_text_search rts
        GROUP BY fa.id, rts.search_pattern
        HAVING LOWER(STRING_AGG(arg.name, CHR(10))) LIKE rts.search_pattern

        UNION

        SELECT
          fa.id
        FROM "ActivityReportObjectives" aro
        JOIN filtered_activity_reports fa ON fa.id = aro."activityReportId"
        CROSS JOIN report_text_search rts
        GROUP BY fa.id, rts.search_pattern
        HAVING LOWER(
          STRING_AGG(CONCAT_WS(CHR(10), aro.title, aro."ttaProvided"), CHR(10))
        ) LIKE rts.search_pattern

        UNION

        SELECT
          fa.id
        FROM "NextSteps" ns
        JOIN filtered_activity_reports fa ON fa.id = ns."activityReportId"
        CROSS JOIN report_text_search rts
        GROUP BY fa.id, rts.search_pattern
        HAVING LOWER(STRING_AGG(ns.note, CHR(10))) LIKE rts.search_pattern
      ),
      applied_filtered_activity_reports AS (
        SELECT
          a.id "activityReportId"
        FROM filtered_activity_reports fa
        JOIN "ActivityReports" a
        ON fa.id = a.id
        LEFT JOIN report_text_matching_reports rtmr ON a.id = rtmr.id
        WHERE 1 = 1
        -- Filter for reportText if ssdi.reportText is defined
        AND (
          report_text_filter IS NULL
          OR (rtmr.id IS NOT NULL) != report_text_not_filter
        )
        -- Filter for topic if ssdi.topic is defined
        AND (
          topic_filter IS NULL
          OR (
            (
              (
                COALESCE(a."topics", ARRAY[]::TEXT[]) && ARRAY(
                  SELECT value::varchar
                  FROM json_array_elements_text(COALESCE(topic_filter, '[]')::json) AS value
                )
              )
              OR EXISTS (
                SELECT 1
                FROM "ActivityReportObjectives" aro
                JOIN "ActivityReportObjectiveTopics" arot
                ON aro.id = arot."activityReportObjectiveId"
                JOIN "Topics" t
                ON arot."topicId" = t.id
                WHERE aro."activityReportId" = a.id
                AND COALESCE(topic_filter, '[]')::jsonb @> to_jsonb(t.name)
              )
            ) != topic_not_filter
          )
        )
        -- Filter for goal category if ssdi.standard is defined.
        -- Selecting every curated goal category is treated as no filter ("is") or as
        -- excluding everything ("is not"), matching src/scopes/goals/standard.js.
        -- Keep this as an uncorrelated IN: a correlated EXISTS is costed once per report, which
        -- skews the plan for the DELETE below into a nested loop that never finishes at scale.
        AND (
          standard_filter IS NULL
          OR (
            (
              a.id IN (
                SELECT arg."activityReportId"
                FROM "ActivityReportGoals" arg
                JOIN "Goals" g
                ON arg."goalId" = g.id
                JOIN "GoalTemplates" gt
                ON g."goalTemplateId" = gt.id
                WHERE g."deletedAt" IS NULL
                AND gt."deletedAt" IS NULL
                AND COALESCE(standard_filter, '[]')::jsonb @> to_jsonb(gt.standard)
              )
              OR NOT EXISTS (
                SELECT 1
                FROM "GoalTemplates" cgt
                WHERE cgt."creationMethod" = 'Curated'
                AND cgt."deletedAt" IS NULL
                AND NULLIF(cgt.standard, '') IS NOT NULL
                AND NOT COALESCE(standard_filter, '[]')::jsonb @> to_jsonb(cgt.standard)
              )
            ) != standard_not_filter
          )
        )
        GROUP BY 1
        ORDER BY 1
      ),
      applied_filtered_out_activity_reports AS (
        SELECT
            fa.id
        FROM filtered_activity_reports fa
        LEFT JOIN applied_filtered_activity_reports afa ON fa.id = afa."activityReportId"
        GROUP BY 1
        HAVING COUNT(afa."activityReportId") = 0
        ORDER BY 1
      ),
      delete_from_activity_report_filter AS (
        DELETE FROM filtered_activity_reports fa
        USING applied_filtered_out_activity_reports afaoar
        WHERE fa.id = afaoar.id
        RETURNING fa.id
      ),
      applied_filtered_out_goals AS (
        SELECT
            fg.id
        FROM filtered_goals fg
        LEFT JOIN "ActivityReportGoals" arg ON fg.id = arg."goalId"
        LEFT JOIN filtered_activity_reports fa ON arg."activityReportId" = fa.id
        GROUP BY 1
        HAVING COUNT(fa.id) = 0
        ORDER BY 1
      ),
      delete_from_goal_filter AS (
        DELETE FROM filtered_goals fg
        USING applied_filtered_out_goals afog
        WHERE fg.id = afog.id
        RETURNING fg.id
      ),
      applied_filtered_out_grants AS (
        SELECT
            fgr.id
        FROM filtered_grants fgr
        LEFT JOIN "Goals" g ON fgr.id = g."grantId"
        LEFT JOIN filtered_goals fg ON g.id = fg.id
        GROUP BY 1
        HAVING COUNT(fg.id) = 0
        ORDER BY 1
      ),
      delete_from_grant_filter AS (
        DELETE FROM filtered_grants fgr
        USING applied_filtered_out_grants afog
        WHERE fgr.id = afog.id
        RETURNING fgr.id
      )
    INSERT INTO process_log (action, record_cnt)
    SELECT
      'Apply Activity Report Filters' AS action,
      COUNT(*)
    FROM delete_from_activity_report_filter
    GROUP BY 1
    UNION
    SELECT
      'Apply Activity Report Filters To Goals' AS action,
      COUNT(*)
    FROM delete_from_goal_filter
    GROUP BY 1
    UNION
    SELECT
      'Apply Activity Report Filters To Grants' AS action,
      COUNT(*)
    FROM delete_from_grant_filter
    GROUP BY 1;
  END IF;
---------------------------------------------------------------------------------------------------
-- Step 3.2: If activity reports filters (set 3), delete from filtered_activity_reports for any activity reports filtered, delete from filtered_goals using filterd_activity_reports, delete from filtered_grants using filtered_goals
  IF
        recipient_single_or_multi_filter IS NOT NULL
    THEN
    WITH
      applied_filtered_activity_reports AS (
        SELECT
          a.id "activityReportId"
        FROM filtered_activity_reports fa
        JOIN "ActivityReports" a
        ON fa.id = a.id
        JOIN "ActivityRecipients" ar
        ON a.id = ar."activityReportId"
        JOIN "Grants" gr
        ON ar."grantId" = gr.id
        JOIN "Recipients" r
        ON gr."recipientId" = r.id
        GROUP BY 1
        HAVING 1 = 1
        -- Filter for recipientSingleOrMulti if ssdi.recipientSingleOrMulti is defined
        AND
        (
          recipient_single_or_multi_filter IS NULL
          OR (
          (COUNT(DISTINCT COALESCE(NULLIF(r."uei", ''), r."name")) = 1)
          =
          ('["single-recipient"]'::jsonb @> COALESCE(recipient_single_or_multi_filter, '[]')::jsonb)
          ) != recipient_single_or_multi_not_filter
        )
      ),
      applied_filtered_out_activity_reports AS (
        SELECT
            fa.id
        FROM filtered_activity_reports fa
        LEFT JOIN applied_filtered_activity_reports afa ON fa.id = afa."activityReportId"
        GROUP BY 1
        HAVING COUNT(afa."activityReportId") = 0
        ORDER BY 1
      ),
      delete_from_activity_report_filter AS (
        DELETE FROM filtered_activity_reports fa
        USING applied_filtered_out_activity_reports afaoar
        WHERE fa.id = afaoar.id
        RETURNING fa.id
      ),
      applied_filtered_out_goals AS (
        SELECT
            fg.id
        FROM filtered_goals fg
        LEFT JOIN "ActivityReportGoals" arg ON fg.id = arg."goalId"
        LEFT JOIN filtered_activity_reports fa ON arg."activityReportId" = fa.id
        GROUP BY 1
        HAVING COUNT(fa.id) = 0
        ORDER BY 1
      ),
      delete_from_goal_filter AS (
        DELETE FROM filtered_goals fg
        USING applied_filtered_out_goals afog
        WHERE fg.id = afog.id
        RETURNING fg.id
      ),
      applied_filtered_out_grants AS (
        SELECT
            fgr.id
        FROM filtered_grants fgr
        LEFT JOIN "Goals" g ON fgr.id = g."grantId"
        LEFT JOIN filtered_goals fg ON g.id = fg.id
        GROUP BY 1
        HAVING COUNT(fg.id) = 0
        ORDER BY 1
      ),
      delete_from_grant_filter AS (
        DELETE FROM filtered_grants fgr
        USING applied_filtered_out_grants afog
        WHERE fgr.id = afog.id
        RETURNING fgr.id
      )
    INSERT INTO process_log (action, record_cnt)
    SELECT
      'Apply Activity Report Filters' AS action,
      COUNT(*)
    FROM delete_from_activity_report_filter
    GROUP BY 1
    UNION
    SELECT
      'Apply Activity Report Filters To Goals' AS action,
      COUNT(*)
    FROM delete_from_goal_filter
    GROUP BY 1
    UNION
    SELECT
      'Apply Activity Report Filters To Grants' AS action,
      COUNT(*)
    FROM delete_from_grant_filter
    GROUP BY 1;
  END IF;
---------------------------------------------------------------------------------------------------
-- Step 3.2: If activity reports filters (set 3), delete from filtered_activity_reports for any activity reports filtered, delete from filtered_goals using filterd_activity_reports, delete from filtered_grants using filtered_goals
  IF
        roles_filter IS NOT NULL
    THEN
    WITH
      applied_filtered_activity_reports AS (
        SELECT
          a.id "activityReportId"
        FROM filtered_activity_reports fa
        JOIN "ActivityReports" a
        ON fa.id = a.id
        WHERE 1 = 1
        -- Filter for roles if ssdi.roles is defined
        AND (
          roles_filter IS NULL
          OR (
            EXISTS (
              SELECT 1
              FROM json_array_elements_text(COALESCE(roles_filter, '[]')::json) AS value
              WHERE EXISTS (
                SELECT 1
                FROM "UserRoles" ur
                JOIN "Roles" r
                ON ur."roleId" = r.id
                WHERE ur."userId" = a."userId"
                AND r."fullName" = value::text
              )
              OR EXISTS (
                SELECT 1
                FROM "ActivityReportCollaborators" arc
                JOIN "UserRoles" ur
                ON arc."userId" = ur."userId"
                JOIN "Roles" r
                ON ur."roleId" = r.id
                WHERE arc."activityReportId" = a.id
                AND r."fullName" = value::text
              )
            )
          ) != roles_not_filter
        )
        GROUP BY 1
        ORDER BY 1
      ),
      applied_filtered_out_activity_reports AS (
        SELECT
            fa.id
        FROM filtered_activity_reports fa
        LEFT JOIN applied_filtered_activity_reports afa ON fa.id = afa."activityReportId"
        GROUP BY 1
        HAVING COUNT(afa."activityReportId") = 0
        ORDER BY 1
      ),
      delete_from_activity_report_filter AS (
        DELETE FROM filtered_activity_reports fa
        USING applied_filtered_out_activity_reports afaoar
        WHERE fa.id = afaoar.id
        RETURNING fa.id
      ),
      applied_filtered_out_goals AS (
        SELECT
            fg.id
        FROM filtered_goals fg
        LEFT JOIN "ActivityReportGoals" arg ON fg.id = arg."goalId"
        LEFT JOIN filtered_activity_reports fa ON arg."activityReportId" = fa.id
        GROUP BY 1
        HAVING COUNT(fa.id) = 0
        ORDER BY 1
      ),
      delete_from_goal_filter AS (
        DELETE FROM filtered_goals fg
        USING applied_filtered_out_goals afog
        WHERE fg.id = afog.id
        RETURNING fg.id
      ),
      applied_filtered_out_grants AS (
        SELECT
            fgr.id
        FROM filtered_grants fgr
        LEFT JOIN "Goals" g ON fgr.id = g."grantId"
        LEFT JOIN filtered_goals fg ON g.id = fg.id
        GROUP BY 1
        HAVING COUNT(fg.id) = 0
        ORDER BY 1
      ),
      delete_from_grant_filter AS (
        DELETE FROM filtered_grants fgr
        USING applied_filtered_out_grants afog
        WHERE fgr.id = afog.id
        RETURNING fgr.id
      )
    INSERT INTO process_log (action, record_cnt)
    SELECT
      'Apply Activity Report Filters' AS action,
      COUNT(*)
    FROM delete_from_activity_report_filter
    GROUP BY 1
    UNION
    SELECT
      'Apply Activity Report Filters To Goals' AS action,
      COUNT(*)
    FROM delete_from_goal_filter
    GROUP BY 1
    UNION
    SELECT
      'Apply Activity Report Filters To Grants' AS action,
      COUNT(*)
    FROM delete_from_grant_filter
    GROUP BY 1;
  END IF;

--EXCEPTION
--  WHEN OTHERS THEN
--    RAISE ERROR 'Error: %', SQLERRM;
END $$;
---------------------------------------------------------------------------------------------------
WITH
  active_filters_array AS (
    SELECT array_remove(ARRAY[
      CASE WHEN NULLIF(current_setting('ssdi.recipients', true), '') IS NOT NULL THEN 'recipients' END,
      CASE WHEN NULLIF(current_setting('ssdi.programType', true), '') IS NOT NULL THEN 'programType' END,
      CASE WHEN NULLIF(current_setting('ssdi.grantNumber', true), '') IS NOT NULL THEN 'grantNumber' END,
      CASE WHEN NULLIF(current_setting('ssdi.stateCode', true), '') IS NOT NULL THEN 'stateCode' END,
      CASE WHEN NULLIF(current_setting('ssdi.region', true), '') IS NOT NULL THEN 'region' END,
      CASE WHEN NULLIF(current_setting('ssdi.group', true), '') IS NOT NULL THEN 'group' END,
      CASE WHEN NULLIF(current_setting('ssdi.goalName', true), '') IS NOT NULL THEN 'goalName' END,
      CASE WHEN NULLIF(current_setting('ssdi.createDate', true), '') IS NOT NULL THEN 'createDate' END,
      CASE WHEN NULLIF(current_setting('ssdi.activityReportGoalResponse', true), '') IS NOT NULL THEN 'activityReportGoalResponse' END,
      CASE WHEN NULLIF(current_setting('ssdi.reportId', true), '') IS NOT NULL THEN 'reportId' END,
      CASE WHEN NULLIF(current_setting('ssdi.startDate', true), '') IS NOT NULL THEN 'startDate' END,
      CASE WHEN NULLIF(current_setting('ssdi.endDate', true), '') IS NOT NULL THEN 'endDate' END,
      CASE WHEN NULLIF(current_setting('ssdi.reason', true), '') IS NOT NULL THEN 'reason' END,
      CASE WHEN NULLIF(current_setting('ssdi.targetPopulations', true), '') IS NOT NULL THEN 'targetPopulations' END,
      CASE WHEN NULLIF(current_setting('ssdi.ttaType', true), '') IS NOT NULL THEN 'ttaType' END,
      CASE WHEN NULLIF(current_setting('ssdi.reportText', true), '') IS NOT NULL THEN 'reportText' END,
      CASE WHEN NULLIF(current_setting('ssdi.topic', true), '') IS NOT NULL THEN 'topic' END,
      CASE WHEN NULLIF(current_setting('ssdi.singleOrMultiRecipients', true), '') IS NOT NULL THEN 'singleOrMultiRecipients' END,
      CASE WHEN NULLIF(current_setting('ssdi.role', true), '') IS NOT NULL THEN 'role' END,
      CASE WHEN NULLIF(current_setting('ssdi.standard', true), '') IS NOT NULL THEN 'standard' END
    ], NULL) AS active_filters
),
  activity_widget AS (
    SELECT
      COUNT(DISTINCT a.id) filtered_reports
    FROM "ActivityReports" a
    JOIN filtered_activity_reports far
    ON a.id = far.id
    WHERE a."calculatedStatus" = 'approved'
  ),
  delivery_method_graph_values AS (
    SELECT
      DATE_TRUNC('month', "startDate")::DATE::TEXT AS month,
      COUNT(DISTINCT a.id) FILTER (WHERE a."deliveryMethod" IN ('In person', 'in-person', 'In-person')) AS in_person_count,
      COUNT(DISTINCT a.id) FILTER (WHERE a."deliveryMethod" IN ('Virtual', 'virtual')) AS virtual_count,
      COUNT(DISTINCT a.id) FILTER (WHERE a."deliveryMethod" IN ('Hybrid', 'hybrid')) AS hybrid_count,
      (COALESCE((COUNT(DISTINCT a.id) FILTER (WHERE a."deliveryMethod" IN ('In person', 'in-person', 'In-person')) * 100.0) / NULLIF(COUNT(DISTINCT a.id),0),0))::decimal(5,2) AS in_person_percentage,
      (COALESCE((COUNT(DISTINCT a.id) FILTER (WHERE a."deliveryMethod" IN ('Virtual', 'virtual')) * 100.0) / NULLIF(COUNT(DISTINCT a.id),0),0))::decimal(5,2) AS virtual_percentage,
      (COALESCE((COUNT(DISTINCT a.id) FILTER (WHERE a."deliveryMethod" IN ('Hybrid', 'hybrid')) * 100.0) / NULLIF(COUNT(DISTINCT a.id),0),0))::decimal(5,2) AS hybrid_percentage
    FROM "ActivityReports" a
    JOIN filtered_activity_reports far
    ON a.id = far.id
    WHERE a."calculatedStatus" = 'approved'
    AND a."startDate" IS NOT NULL
    GROUP BY DATE_TRUNC('month', "startDate")
    ORDER BY 1
  ),
  delivery_method_graph_totals AS (
    SELECT
      'Total' AS month,
      SUM(in_person_count) in_person_count,
      SUM(virtual_count) virtual_count,
      SUM(hybrid_count) hybrid_count,
      (COALESCE((SUM(in_person_count) * 100.0) / NULLIF(SUM(in_person_count + virtual_count + hybrid_count),0),0))::decimal(5,2) AS in_person_percentage,
      (COALESCE((SUM(virtual_count) * 100.0) / NULLIF(SUM(in_person_count + virtual_count + hybrid_count),0),0))::decimal(5,2) AS virtual_percentage,
      (COALESCE((SUM(hybrid_count) * 100.0) / NULLIF(SUM(in_person_count + virtual_count + hybrid_count),0),0))::decimal(5,2) AS hybrid_percentage
    FROM delivery_method_graph_values
  ),
  delivery_method_graph AS (
    SELECT *
    FROM delivery_method_graph_values
    UNION ALL 
    SELECT *
    FROM delivery_method_graph_totals
  ),
  role_graph AS (
    SELECT
      COALESCE(r.name, a."creatorRole"::text) AS role_name,
      COUNT(DISTINCT a.id) AS role_count,
      (COALESCE((COUNT(*) * 100.0) / NULLIF(SUM(COUNT(*)) OVER (), 0), 0))::decimal(5,2) AS percentage
    FROM "ActivityReports" a
    JOIN filtered_activity_reports far
    ON a.id = far.id
    LEFT JOIN "Roles" r
    ON a."creatorRole"::text = r."fullName"
    WHERE a."calculatedStatus" = 'approved'
    AND a."creatorRole" IS NOT NULL
    GROUP BY COALESCE(r.name, a."creatorRole"::text)
    ORDER BY 1 DESC
  ),
  datasets AS (
    SELECT
    'activity_widget' data_set,
    COUNT(*) records,
    JSONB_AGG(JSONB_BUILD_OBJECT(
      'filtered_reports', filtered_reports
    )) data,
      af.active_filters
    FROM activity_widget
    CROSS JOIN active_filters_array af
    GROUP BY af.active_filters

    UNION

    SELECT
    'delivery_method_graph' data_set,
    COUNT(*) records,
    JSONB_AGG(JSONB_BUILD_OBJECT(
      'month', month,
      'in_person_count', in_person_count,
      'virtual_count', virtual_count,
      'hybrid_count', hybrid_count,
      'in_person_percentage', in_person_percentage,
      'virtual_percentage', virtual_percentage,
      'hybrid_percentage', hybrid_percentage
    )) data,
      af.active_filters
    FROM delivery_method_graph
    CROSS JOIN active_filters_array af
    GROUP BY af.active_filters
    
    UNION

    SELECT
      'delivery_method_graph' data_set,
      0 records,
     '[]'::JSONB,
      af.active_filters  -- Use precomputed active_filters
    FROM active_filters_array af
    GROUP BY af.active_filters

    UNION

    SELECT
    'role_graph' data_set,
    COUNT(*) records,
    JSONB_AGG(JSONB_BUILD_OBJECT(
      'role_name', role_name,
      'role_count', role_count,
      'percentage', percentage
    )) data,
      af.active_filters
    FROM role_graph
    CROSS JOIN active_filters_array af
    GROUP BY af.active_filters
    
    UNION

    SELECT
      'role_graph' data_set,
      0 records,
     '[]'::JSONB,
      af.active_filters  -- Use precomputed active_filters
    FROM active_filters_array af
    GROUP BY af.active_filters

    UNION

    SELECT
      'process_log' data_set,
      COUNT(*) records,
      JSONB_AGG(JSONB_BUILD_OBJECT(
        'action', action,
        'record_cnt', record_cnt
      )) data,
      af.active_filters
    FROM process_log
    CROSS JOIN active_filters_array af
    GROUP BY af.active_filters
  )

SELECT
  data_set,
  MAX(records) records,
  JSONB_AGG(data ORDER BY records DESC) -> 0 data,
  active_filters
FROM datasets
-- Filter for datasets if ssdi.dataSetSelection is defined
WHERE 1 = 1
AND (
  NULLIF(current_setting('ssdi.dataSetSelection', true), '') IS NULL
  OR (
    COALESCE(NULLIF(current_setting('ssdi.dataSetSelection', true), ''), '[]')::jsonb @> to_jsonb("data_set")::jsonb
  )
)
GROUP BY 1,4;
