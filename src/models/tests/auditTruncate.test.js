import db from '..';

const TABLE = 'AuditTruncateTests';

// Everything runs in a transaction that is rolled back, because ZALDDL rows cannot be deleted
describe('audit truncate triggers', () => {
  let transaction;

  const select = (sql, replacements = {}) =>
    db.sequelize.query(sql, {
      type: db.sequelize.QueryTypes.SELECT,
      replacements,
      transaction,
    });

  const truncateLogs = (table) =>
    select(
      `SELECT command_tag, object_type, schema_name, object_identity
      FROM "ZALDDL"
      WHERE command_tag = 'TRUNCATE'
        AND object_identity = :table
        AND ddl_timestamp = CURRENT_TIMESTAMP`,
      { table }
    );

  const expectedLog = (table) => ({
    command_tag: 'TRUNCATE',
    object_type: 'TABLE',
    schema_name: 'ttasmarthub',
    object_identity: table,
  });

  beforeEach(async () => {
    transaction = await db.sequelize.transaction();
  });

  afterEach(async () => {
    await transaction.rollback();
  });

  afterAll(async () => {
    await db.sequelize.close();
  });

  it('logs a truncate of an existing audited table', async () => {
    await db.sequelize.query('TRUNCATE "NotificationUserStates"', { transaction });

    expect(await truncateLogs('NotificationUserStates')).toEqual([
      expectedLog('NotificationUserStates'),
    ]);
  });

  it('logs Model.destroy({ truncate: true }) on a newly created table', async () => {
    const Test = db.sequelize.define(
      TABLE,
      { value: db.Sequelize.STRING },
      { freezeTableName: true, timestamps: false, hooks: false }
    );

    try {
      await Test.sync({ transaction });
      await Test.create({ value: 'a' }, { transaction });
      await Test.destroy({ truncate: true, transaction });

      expect(await Test.count({ transaction })).toBe(0);
      expect(await truncateLogs(TABLE)).toEqual([expectedLog(TABLE)]);
    } finally {
      db.sequelize.modelManager.removeModel(Test);
    }
  });

  it('has a working truncate function for every audited table', async () => {
    const broken = await select(
      `SELECT c.relname
      FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      JOIN pg_proc p ON p.oid = t.tgfoid
      WHERE t.tgname LIKE 'ZALTruncateT%'
        AND (p.prosrc NOT LIKE '%RETURN NULL;%' OR p.prosrc !~ '''TRUNCATE'',\\s+''TABLE''')`
    );

    expect(broken).toEqual([]);
  });
});
