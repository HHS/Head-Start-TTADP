const { prepMigration } = require('../lib/migration');

/**
 * Builds the SQL that defines "ZAFCreateAuditTruncateTable", the function that generates the
 * ZALTruncateF<table> function and ZALTruncateT<table> trigger for an audited table.
 *
 * The original definition (20220115000000-audit-system.js) generated a function that failed on
 * every TRUNCATE, because of:
 *   1. a missing comma after 'TRUNCATE', which left 8 values for 9 columns
 *   2. no RETURN, which PL/pgSQL requires of a trigger function
 *
 * @param {boolean} fixed - true for the corrected definition, false for the original
 */
const createAuditTruncateTableSql = (fixed) => /* sql */ `
  CREATE OR REPLACE FUNCTION "ZAFCreateAuditTruncateTable"(t_name varchar(63))
    RETURNS VOID
    LANGUAGE plpgsql AS
  $func$
  BEGIN
    EXECUTE format($sql$
        CREATE FUNCTION %I()
          RETURNS trigger
          LANGUAGE plpgsql AS
        $body$
        DECLARE
          CREATED_BY bigint;
          TRANSACTION_ID uuid;
          SESSION_SIG TEXT;
          DESCRIPTOR_ID int;
        BEGIN
          CREATED_BY := COALESCE(current_setting('var.loggedUser', true)::BIGINT, -1);

          TRANSACTION_ID := COALESCE(
              current_setting('var.transactionId', true)::uuid,
              lpad(txid_current()::text,32,'0')::uuid);

          SESSION_SIG := NULLIF(current_setting('audit.sessionSig', true), '')::TEXT;

          DESCRIPTOR_ID := "ZAFDescriptorToID"(
              NULLIF(current_setting('var.auditDescriptor', true)::TEXT, ''));

          RAISE NOTICE 'command_tag: %%','TRUNCATE';
          RAISE NOTICE 'object_type: %%','TABLE';
          RAISE NOTICE 'schema_name: %%','ttasmarthub';
          RAISE NOTICE 'object_identity: %%',%L;
          RAISE NOTICE 'ddl_timestamp: %%',CURRENT_TIMESTAMP;
          RAISE NOTICE 'ddl_by: %%',CREATED_BY;
          RAISE NOTICE 'ddl_txid: %%',TRANSACTION_ID;
          RAISE NOTICE 'descriptor_id: %%',DESCRIPTOR_ID;

          INSERT INTO "ZALDDL" (
            command_tag,
            object_type,
            schema_name,
            object_identity,
            ddl_timestamp,
            ddl_by,
            ddl_txid,
            session_sig,
            descriptor_id)
        VALUES (
            'TRUNCATE'${fixed ? ',' : ''}
            'TABLE',
            'ttasmarthub',
            %L,
            CURRENT_TIMESTAMP,
            CREATED_BY,
            TRANSACTION_ID,
            SESSION_SIG,
            DESCRIPTOR_ID);
        ${fixed ? 'RETURN NULL;' : ''}
        END;
        $body$;$sql$,
        'ZALTruncateF' || t_name,
        t_name,
        t_name);

    EXECUTE format($sql$
        CREATE TRIGGER %I
          AFTER TRUNCATE ON %I
          FOR EACH STATEMENT EXECUTE FUNCTION %I()$sql$,
        'ZALTruncateT' || t_name,
        t_name,
        'ZALTruncateF' || t_name);
  END
  $func$;`;

// The generator uses plain CREATE FUNCTION, so existing triggers and functions have to be dropped
// before they can be regenerated. Names are read from the catalog rather than derived from the
// table name, so a table renamed since its trigger was created is handled too.
const rebuildTruncateTriggersSql = /* sql */ `
  DO $$
  DECLARE
    obj record;
  BEGIN
    FOR obj IN
      SELECT
        c.relname::varchar AS table_name,
        t.tgname AS trigger_name,
        p.proname AS function_name
      FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN pg_proc p ON p.oid = t.tgfoid
      WHERE NOT t.tgisinternal
        AND n.nspname = 'public'
        AND t.tgname LIKE 'ZALTruncateT%'
      ORDER BY c.relname
    LOOP
      EXECUTE format('DROP TRIGGER %I ON %I', obj.trigger_name, obj.table_name);
      EXECUTE format('DROP FUNCTION %I()', obj.function_name);
      PERFORM "ZAFCreateAuditTruncateTable"(obj.table_name);
    END LOOP;
  END
  $$;`;

const replaceTruncateTriggers = async (queryInterface, fixed) =>
  queryInterface.sequelize.transaction(async (transaction) => {
    await prepMigration(queryInterface, transaction, __filename);
    // Rebuilding the triggers locks every audited table until the transaction ends. If a long-running
    // query holds one of them, fail and roll back (the migration can be rerun) instead of making the
    // app wait on the tables already locked.
    await queryInterface.sequelize.query(`SET LOCAL lock_timeout = '5s';`, { transaction });
    await queryInterface.sequelize.query(createAuditTruncateTableSql(fixed), { transaction });
    await queryInterface.sequelize.query(rebuildTruncateTriggersSql, { transaction });
  });

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await replaceTruncateTriggers(queryInterface, true);
  },

  async down(queryInterface) {
    await replaceTruncateTriggers(queryInterface, false);
  },
};
