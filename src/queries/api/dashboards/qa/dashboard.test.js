import { readFileSync } from 'node:fs';
import path from 'node:path';
import { QueryTypes } from 'sequelize';
import { CREATION_METHOD } from '../../../../constants';
import db, { ActivityReportGoal, Goal, GoalTemplate, Grant, Recipient } from '../../../../models';
import { setFilters } from '../../../../services/ssdi';
import { createReport, destroyReport, getUniqueId } from '../../../../testUtils';

describe('QA dashboard SQL parity guards', () => {
  const sql = readFileSync(path.join(__dirname, 'dashboard.sql'), 'utf8');

  it('uses reportId filter variables for report ID matching', () => {
    expect(sql).toContain("COALESCE(report_id_filter, '[]')::json");
    expect(sql).toContain('!= report_id_not_filter');
    expect(sql).not.toMatch(
      /json_array_elements_text\(COALESCE\(report_text_filter, '\[\]'\)::json\)\s+AS value[\s\S]*CONCAT\('R', LPAD\(a\."regionId"::text, 2, '0'\), '-AR-', a\.id\) ~\* value::text/
    );
  });

  it('uses inclusive date boundary logic for start/end date filters', () => {
    expect(sql).toContain('a."startDate"::date <= (');
    expect(sql).toContain('a."startDate"::date >= (');
    expect(sql).toContain('a."endDate"::date <= (');
    expect(sql).toContain('a."endDate"::date >= (');
  });

  it('matches report text with set-based LIKE queries instead of correlated regex scans', () => {
    expect(sql).toContain('report_text_search AS (');
    expect(sql).toContain('report_text_matching_reports AS (');
    expect(sql).toContain("LOWER(COALESCE(a.context, '')) LIKE rts.search_pattern");
    expect(sql).toContain('JOIN filtered_activity_reports fa ON fa.id = arg."activityReportId"');
    expect(sql).toContain('JOIN filtered_activity_reports fa ON fa.id = aro."activityReportId"');
    expect(sql).toContain('JOIN filtered_activity_reports fa ON fa.id = ns."activityReportId"');
    expect(sql).not.toMatch(/COALESCE\([^)]+, ''\) ~\* value::text/);
  });

  it('joins multiple report_text_filter terms into a single ordered LIKE search pattern', () => {
    expect(sql).toMatch(
      /'%'\s+\|\|\s+LOWER\(STRING_AGG\(value, ',' ORDER BY position\)\)\s+\|\|\s+'%'/
    );
    expect(sql).toContain('WITH ORDINALITY AS terms(value, position)');
  });

  it('uses matching array types in the shared reportText/topic filter block', () => {
    expect(sql).toMatch(
      /COALESCE\(a\."topics", ARRAY\[\]::TEXT\[\]\) && ARRAY\(\s+SELECT value::varchar/
    );
  });

  it('applies topic.not to the combined report-topic and objective-topic match block', () => {
    expect(sql).toContain('COALESCE(a."topics", ARRAY[]::TEXT[]) && ARRAY(');
    expect(sql).toContain('OR EXISTS (');
    expect(sql).toContain("AND COALESCE(topic_filter, '[]')::jsonb @> to_jsonb(t.name)");
    expect(sql).toContain(') != topic_not_filter');
  });

  it('matches specialist roles from author OR collaborators', () => {
    expect(sql).toContain('WHERE ur."userId" = a."userId"');
    expect(sql).toContain('WHERE arc."activityReportId" = a.id');
  });

  it('expands grouped program types like the activity report API', () => {
    expect(sql).toContain(
      "value::text = 'EHS' AND p.\"programType\" IN ('EHS', 'AIAN EHS', 'Migrant EHS')"
    );
    expect(sql).toContain(
      "value::text = 'HS' AND p.\"programType\" IN ('HS', 'AIAN HS', 'Migrant HS')"
    );
  });

  it('filters FEI root cause from activity report goal field responses at report level', () => {
    expect(sql).toContain('JOIN "ActivityReportGoalFieldResponses" argfr');
    expect(sql).toContain('arg.id = argfr."activityReportGoalId"');
    expect(sql).toContain('arg."activityReportId" = a.id');
  });

  it('normalizes and applies TTA type filtering with AR-style case-insensitive matching', () => {
    expect(sql).toContain('tta_type_filter_normalized TEXT := NULL;');
    expect(sql).toContain(
      "WHERE value::text IN ('technical-assistance', 'training', 'training,technical-assistance')"
    );
    expect(sql).toContain("string_agg(v.value, ',' ORDER BY v.first_position)");
    expect(sql).toContain(
      "COALESCE(ARRAY_TO_STRING(a.\"ttaType\", ','), '') ILIKE tta_type_filter_normalized"
    );
  });

  it('normalizes TTA type filters by preserving first-seen ordering for allowed values', () => {
    expect(sql).toContain('WITH ORDINALITY AS t(value, ordinality)');
    expect(sql).toContain('MIN(ordinality) AS first_position');
    expect(sql).toContain(
      "WHERE value::text IN ('technical-assistance', 'training', 'training,technical-assistance')"
    );
    expect(sql).toContain("string_agg(v.value, ',' ORDER BY v.first_position)");
  });

  it('seeds filtered_activity_reports without requiring goal links', () => {
    const seedStep = sql.match(/seed_filtered_activity_reports AS \([\s\S]*?RETURNING/);

    expect(seedStep?.[0]).toContain('LEFT JOIN "ActivityRecipients" ar');
    expect(seedStep?.[0]).toContain('LEFT JOIN filtered_grants fgr');
    expect(seedStep?.[0]).not.toContain('JOIN "ActivityReportGoals" arg');
    expect(seedStep?.[0]).not.toContain('JOIN filtered_goals fg');
    expect(seedStep?.[0]).toContain('fgr.id IS NOT NULL');
    expect(seedStep?.[0]).toContain('FROM "ActivityRecipients" ar_scope');
    expect(seedStep?.[0]).toContain('JOIN "Grants" gr_scope');
    expect(seedStep?.[0]).toContain('to_jsonb(a."regionId")::jsonb');
    expect(seedStep?.[0]).toContain('goal_name_filter IS NULL');
    expect(seedStep?.[0]).not.toContain('current_user_id_filter IS NULL');
  });

  it('only applies current-user grant filtering when a group filter is active', () => {
    expect(sql).toMatch(/IF\s+group_filter IS NOT NULL\s+THEN[\s\S]*?GroupCollaborators/);
    expect(sql).not.toMatch(
      /IF\s+group_filter IS NOT NULL OR\s+current_user_id_filter IS NOT NULL\s+THEN/
    );
  });

  it('does not require recipient or program rows for unrelated grant filters', () => {
    const grantFilterStep = sql.match(/-- Step 1\.2:[\s\S]*?-- Step 1\.3:/);

    expect(grantFilterStep?.[0]).not.toContain('JOIN "Recipients" r');
    expect(grantFilterStep?.[0]).not.toContain('JOIN "Programs" p');
    expect(grantFilterStep?.[0]).toContain('FROM "Recipients" r');
    expect(grantFilterStep?.[0]).toContain('FROM "Programs" p');
  });

  it('applies state filtering to grants and the seeded report set', () => {
    expect(sql).toContain('state_code_filter IS NULL');
    expect(sql).toContain('COALESCE(state_code_filter, \'[]\')::jsonb @> to_jsonb(gr."stateCode")');
    expect(sql).toContain('AND state_code_filter IS NULL');
  });
});

describe('dashboard.sql goal category (standard) filter', () => {
  const sqlContent = readFileSync(path.join(__dirname, 'dashboard.sql'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//, '')
    .trim();

  const runWithFilters = (filterValues) =>
    db.sequelize.transaction(async () => {
      // setFilters uses session-level set_config, so clear values left by earlier tests.
      await db.sequelize.query(
        "SELECT set_config('ssdi.standard', '', false), set_config('ssdi.standard.not', '', false)"
      );
      await setFilters(filterValues);
      return db.sequelize.query(sqlContent, { type: QueryTypes.SELECT });
    });

  const getDataset = (result, dataSet) =>
    result.find((d) => d.data_set === dataSet && Number(d.records) > 0);

  const filteredReportCount = (result) =>
    result.find((d) => d.data_set === 'activity_widget').data[0].filtered_reports;

  const roleCount = (result) =>
    (getDataset(result, 'role_graph')?.data || []).reduce((sum, r) => sum + r.role_count, 0);

  const deliveryTotals = (result) =>
    (getDataset(result, 'delivery_method_graph')?.data || []).find((r) => r.month === 'Total');

  const suffix = getUniqueId();
  const matchingStandard = `QA Goal Category Match ${suffix}`;
  const otherStandard = `QA Goal Category Other ${suffix}`;

  let recipient;
  let grant;
  let templates;
  let goals;
  let reports;
  let activityReportGoals;

  beforeAll(async () => {
    recipient = await Recipient.create({
      id: getUniqueId(),
      name: `QA Goal Category Recipient ${suffix}`,
      uei: `QAGC${getUniqueId(1000, 9999)}`,
    });

    grant = await Grant.create(
      {
        id: getUniqueId(),
        number: `QAGC-${suffix}`,
        regionId: 1,
        recipientId: recipient.id,
        status: 'Active',
        startDate: new Date('2024-01-01'),
        endDate: new Date('2026-12-31'),
      },
      { individualHooks: true }
    );

    templates = await Promise.all(
      [matchingStandard, otherStandard].map((standard) =>
        // "standard" is a generated column: the "(Category)" prefix of a curated template name.
        GoalTemplate.create({
          hash: `qa-goal-category-${standard}`,
          templateName: `(${standard}) QA goal category test template`,
          creationMethod: CREATION_METHOD.CURATED,
          templateNameModifiedAt: new Date(),
        })
      )
    );

    goals = await Promise.all(
      templates.map((template) =>
        Goal.create({
          name: template.templateName,
          status: 'In Progress',
          grantId: grant.id,
          goalTemplateId: template.id,
          isFromSmartsheetTtaPlan: false,
        })
      )
    );

    // One approved report per goal category, with distinct delivery methods so the
    // graphs show which report survived the filter.
    reports = await Promise.all(
      [
        { deliveryMethod: 'virtual', creatorRole: 'Health Specialist' },
        { deliveryMethod: 'hybrid', creatorRole: 'Grantee Specialist' },
      ].map((fields) =>
        createReport({
          ...fields,
          activityRecipients: [{ grantId: grant.id }],
          regionId: 1,
          startDate: '2025-03-15T12:00:00Z',
          endDate: '2025-03-15T12:00:00Z',
        })
      )
    );

    activityReportGoals = await Promise.all(
      reports.map((report, i) =>
        ActivityReportGoal.create({
          activityReportId: report.id,
          goalId: goals[i].id,
          isActivelyEdited: false,
        })
      )
    );
  });

  afterAll(async () => {
    await ActivityReportGoal.destroy({
      where: { id: activityReportGoals.map(({ id }) => id) },
      individualHooks: false,
    });
    await Promise.all(reports.map((report) => destroyReport(report)));
    await Goal.destroy({ where: { id: goals.map(({ id }) => id) }, force: true });
    await GoalTemplate.destroy({ where: { id: templates.map(({ id }) => id) }, force: true });
    await Grant.destroy({ where: { id: grant.id }, force: true, individualHooks: true });
    await Recipient.destroy({ where: { id: recipient.id }, force: true });
  });

  const baseFilters = () => ({
    region: [1],
    grantNumber: [grant.number],
    dataSetSelection: ['activity_widget', 'role_graph', 'delivery_method_graph'],
  });

  it('includes both reports without a goal category filter', async () => {
    const result = await runWithFilters(baseFilters());

    expect(filteredReportCount(result)).toBe(2);
    expect(roleCount(result)).toBe(2);
  });

  it('limits the role and delivery method data to reports with the selected goal category', async () => {
    const result = await runWithFilters({ ...baseFilters(), standard: [matchingStandard] });

    expect(filteredReportCount(result)).toBe(1);
    // Only the matching report's creator role (Health Specialist) remains.
    const roleRows = getDataset(result, 'role_graph').data;
    expect(roleRows).toHaveLength(1);
    expect(roleRows[0].role_count).toBe(1);
    expect(['HS', 'Health Specialist']).toContain(roleRows[0].role_name);
    expect(deliveryTotals(result)).toEqual(
      expect.objectContaining({ virtual_count: 1, hybrid_count: 0, in_person_count: 0 })
    );
    expect(result[0].active_filters).toContain('standard');
  });

  it('matches any of several selected goal categories', async () => {
    const result = await runWithFilters({
      ...baseFilters(),
      standard: [matchingStandard, otherStandard],
    });

    expect(filteredReportCount(result)).toBe(2);
  });

  it('excludes reports with the goal category when the filter is negated', async () => {
    const result = await runWithFilters({ ...baseFilters(), 'standard.not': [matchingStandard] });

    expect(filteredReportCount(result)).toBe(1);
    expect(deliveryTotals(result)).toEqual(
      expect.objectContaining({ virtual_count: 0, hybrid_count: 1 })
    );
  });

  describe('with soft-deleted goals and goal templates', () => {
    const deletedTemplateStandard = `QA Goal Category Deleted ${suffix}`;
    let deletedTemplate;
    let extraGoals;
    let extraReports;
    let extraLinks;

    beforeAll(async () => {
      deletedTemplate = await GoalTemplate.create({
        hash: `qa-goal-category-${deletedTemplateStandard}`,
        templateName: `(${deletedTemplateStandard}) QA goal category test template`,
        creationMethod: CREATION_METHOD.CURATED,
        templateNameModifiedAt: new Date(),
      });

      // One goal in the matching category that gets deleted, and one goal on a
      // template that gets deleted.
      extraGoals = await Promise.all(
        [templates[0], deletedTemplate].map((template) =>
          Goal.create({
            name: `${template.templateName} (deleted case)`,
            // Closed so it doesn't collide with the open goal on the same grant and template.
            status: 'Closed',
            grantId: grant.id,
            goalTemplateId: template.id,
            isFromSmartsheetTtaPlan: false,
          })
        )
      );

      extraReports = await Promise.all(
        extraGoals.map(() =>
          createReport({
            deliveryMethod: 'in-person',
            creatorRole: 'Health Specialist',
            activityRecipients: [{ grantId: grant.id }],
            regionId: 1,
            startDate: '2025-03-15T12:00:00Z',
            endDate: '2025-03-15T12:00:00Z',
          })
        )
      );

      extraLinks = await Promise.all(
        extraReports.map((report, i) =>
          ActivityReportGoal.create({
            activityReportId: report.id,
            goalId: extraGoals[i].id,
            isActivelyEdited: false,
          })
        )
      );

      await Promise.all([
        Goal.destroy({ where: { id: extraGoals[0].id }, individualHooks: false }),
        GoalTemplate.destroy({ where: { id: deletedTemplate.id } }),
      ]);
    });

    afterAll(async () => {
      await ActivityReportGoal.destroy({
        where: { id: extraLinks.map(({ id }) => id) },
        individualHooks: false,
      });
      await Promise.all(extraReports.map((report) => destroyReport(report)));
      await Goal.destroy({
        where: { id: extraGoals.map(({ id }) => id) },
        force: true,
        paranoid: false,
      });
      await GoalTemplate.destroy({ where: { id: deletedTemplate.id }, force: true });
    });

    it('does not match a report through a deleted goal', async () => {
      const result = await runWithFilters({ ...baseFilters(), standard: [matchingStandard] });

      expect(filteredReportCount(result)).toBe(1);
    });

    it('keeps a report whose only matching goal is deleted when the filter is negated', async () => {
      const result = await runWithFilters({ ...baseFilters(), 'standard.not': [matchingStandard] });

      // The other-category report plus both reports from this block.
      expect(filteredReportCount(result)).toBe(3);
    });

    it('does not match a report through a deleted goal template', async () => {
      const result = await runWithFilters({
        ...baseFilters(),
        standard: [deletedTemplateStandard],
      });

      expect(filteredReportCount(result)).toBe(0);
    });
  });

  describe('when every curated goal category is selected', () => {
    let reportWithoutGoals;
    let allStandards;

    beforeAll(async () => {
      const [report, curated] = await Promise.all([
        createReport({
          deliveryMethod: 'in-person',
          creatorRole: 'Health Specialist',
          activityRecipients: [{ grantId: grant.id }],
          regionId: 1,
          startDate: '2025-03-15T12:00:00Z',
          endDate: '2025-03-15T12:00:00Z',
        }),
        GoalTemplate.findAll({
          attributes: ['standard'],
          where: { creationMethod: CREATION_METHOD.CURATED },
          raw: true,
        }),
      ]);
      reportWithoutGoals = report;
      allStandards = [...new Set(curated.map(({ standard }) => standard).filter(Boolean))];
    });

    afterAll(async () => {
      await destroyReport(reportWithoutGoals);
    });

    it('does not filter out any reports, including ones without goals', async () => {
      const result = await runWithFilters({ ...baseFilters(), standard: allStandards });

      expect(filteredReportCount(result)).toBe(3);
    });

    it('filters out every report when the filter is negated', async () => {
      const result = await runWithFilters({ ...baseFilters(), 'standard.not': allStandards });

      expect(filteredReportCount(result)).toBe(0);
    });
  });
});
