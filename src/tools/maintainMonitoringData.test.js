import { sequelize } from '../models';
import maintainMonitoringData from './maintainMonitoringData';

const ROLLBACK = new Error('rollback');

// Runs inside a transaction that is always rolled back, so the shared database is left untouched.
// Sequelize uses CLS, so every query made by the code under test joins this transaction, and the
// locks it takes are still held when the assertions run.
const inRolledBackTransaction = async (callback) => {
  try {
    await sequelize.transaction(async () => {
      await callback();
      throw ROLLBACK;
    });
  } catch (error) {
    if (error !== ROLLBACK) throw error;
  }
};

const select = async (sql) => {
  const [rows] = await sequelize.query(sql);
  return rows;
};

describe('maintainMonitoringData', () => {
  beforeAll(() => {
    jest.spyOn(console, 'info').mockImplementation(() => {});
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await sequelize.close();
  });

  it('does not block writes to application tables while it runs', async () => {
    await inRolledBackTransaction(async () => {
      await maintainMonitoringData();

      // A separate connection writes while maintenance is still uncommitted.
      await sequelize.transaction({ transaction: null }, async (transaction) => {
        await sequelize.query("SET LOCAL lock_timeout = '2s'", { transaction });
        await sequelize.query('UPDATE "Users" SET "lastLogin" = NOW() WHERE id = -1', {
          transaction,
        });
        await sequelize.query('DELETE FROM "ActivityReportObjectiveCitations" WHERE id = -1', {
          transaction,
        });
      });
    });
  });

  it('removes timestamp-only audit entries and re-enables the audit triggers', async () => {
    await inRolledBackTransaction(async () => {
      const [{ standardId }] = await select(
        'SELECT COALESCE(MAX("standardId"), 0) + 1 AS "standardId" FROM "MonitoringStandardLinks"'
      );
      await sequelize.query(`
        INSERT INTO "MonitoringStandardLinks" ("standardId", "createdAt", "updatedAt")
        VALUES (${standardId}, NOW(), NOW());
        INSERT INTO "MonitoringStandards"
          ("standardId", "contentId", citable, hash, "sourceCreatedAt", "sourceUpdatedAt",
           "createdAt", "updatedAt")
        VALUES (${standardId}, 'maintenance-test', 1, 'maintenance-test', NOW(), NOW(), NOW(), NOW());

        -- The audit triggers skip timestamp-only updates, so add historical ones directly.
        INSERT INTO "ZALMonitoringStandards"
          (data_id, dml_type, new_row_data, dml_timestamp, dml_by, dml_as, dml_txid)
        SELECT id, 'UPDATE', jsonb_build_object('updatedAt', NOW()), NOW(), 0, 0,
          md5(random()::text)::uuid
        FROM "MonitoringStandards", generate_series(1, 2)
        WHERE "standardId" = ${standardId};
      `);
      const auditEntries = () =>
        select(`
          SELECT z.dml_type
          FROM "ZALMonitoringStandards" z
          JOIN "MonitoringStandards" s ON s.id = z.data_id
          WHERE s."standardId" = ${standardId}
          ORDER BY z.id
        `);
      expect(await auditEntries()).toHaveLength(3);

      await maintainMonitoringData();

      // The insert and the latest update are kept; the earlier timestamp-only update is removed.
      expect((await auditEntries()).map((entry) => entry.dml_type)).toEqual(['INSERT', 'UPDATE']);
      expect(
        await select(`SELECT tgname FROM pg_trigger WHERE tgname LIKE 'ZAL%' AND tgenabled = 'D'`)
      ).toEqual([]);
    });
  });
});
