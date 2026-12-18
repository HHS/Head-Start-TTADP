import { faker } from '@faker-js/faker';
import { removeUsersFlags } from '../lib/migration';
import SCOPES from '../middleware/scopeConstants';
import db, { EventReportPilot, Permission, Role, User, UserRole } from '../models';
import {
  activeUsersWithScopesInRegion,
  findAllUsersWithScope,
  getTrainingReportUsersByRegion,
  getUserNamesByIds,
  primaryApproverConflicts,
  regionsWithExclusiveScopeConflicts,
  setFlag,
  userByEmail,
  userById,
  usersByRoles,
  usersWithPermissions,
} from './users';

describe('Users DB service', () => {
  afterAll(async () => {
    await db.sequelize.close();
  });

  describe('userById', () => {
    beforeEach(async () => {
      await User.create({
        id: 54,
        name: 'user 54',
        hsesUsername: 'user.54',
        hsesUserId: '54',
        lastLogin: new Date(),
      });
      await User.create({
        id: 55,
        name: 'user 55',
        hsesUsername: 'user.55',
        hsesUserId: '55',
        lastLogin: new Date(),
      });

      // Active user.
      await User.create({
        id: 56,
        name: 'user 56',
        hsesUsername: 'user.56',
        hsesUserId: '56',
        lastLogin: new Date(),
      });

      await Permission.create({
        userId: 56,
        regionId: 14,
        scopeId: SCOPES.SITE_ACCESS,
      });

      await Permission.create({
        userId: 56,
        regionId: 1,
        scopeId: SCOPES.READ_REPORTS,
      });

      // In-active users.
      await User.create({
        id: 57,
        name: 'user 57',
        hsesUsername: 'user.57',
        hsesUserId: '57',
      });

      await Permission.create({
        userId: 57,
        regionId: 1,
        scopeId: SCOPES.READ_REPORTS,
      });
    });

    afterEach(async () => {
      await Permission.destroy({ where: { userId: [56, 57] } });
      await User.destroy({ where: { id: [54, 55, 56, 57] } });
    });

    it('retrieves the correct user', async () => {
      const user = await userById(54);
      expect(user.id).toBe(54);
      expect(user.name).toBe('user 54');
    });

    it('retrieves user if they are active', async () => {
      const user = await userById(56, true);
      expect(user.id).toBe(56);
      expect(user.name).toBe('user 56');
    });

    it('does not retrieve user if they are inactive', async () => {
      const user = await userById(57, true);
      expect(user).toBe(null);
    });
  });

  describe('getUserNamesByIds', () => {
    beforeEach(async () => {
      await User.create({
        id: 54,
        name: 'user 54',
        hsesUsername: 'user.54',
        hsesUserId: '54',
        lastLogin: new Date(),
      });

      const r = await Role.create({
        name: 'TTTT',
        fullName: 'Test taker',
        isSpecialist: false,
        id: 99_883,
      });

      await UserRole.create({
        userId: 54,
        roleId: r.id,
      });

      await User.create({
        id: 55,
        name: 'user 55',
        hsesUsername: 'user.55',
        hsesUserId: '55',
        lastLogin: new Date(),
      });
    });

    afterEach(async () => {
      const users = [54, 55];
      await UserRole.destroy({ where: { userId: users } });
      await Role.destroy({
        where: {
          fullName: 'Test taker',
        },
      });
      await User.destroy({ where: { id: users } });
    });

    it('retrieves the correct userNames', async () => {
      const users = await getUserNamesByIds([54, 55]);
      expect(users).toStrictEqual(['user 54, TTTT', 'user 55']);
    });
  });

  describe('userByEmail', () => {
    beforeEach(async () => {
      await User.create({
        id: 50,
        name: 'user 50',
        email: 'user50@test.gov',
        hsesUsername: 'user50',
        hsesUserId: '50',
        lastLogin: new Date(),
      });
      await User.create({
        id: 51,
        name: 'user 51',
        email: 'user51@test.gov',
        hsesUsername: 'user51',
        hsesUserId: '51',
        lastLogin: new Date(),
      });
    });

    afterEach(async () => {
      await User.destroy({ where: { id: [50, 51] } });
    });

    it('retrieves the correct user', async () => {
      const user = await userByEmail('user50@test.gov');
      expect(user.id).toBe(50);
    });
    it('retrieves the correct user if case differs', async () => {
      const user = await userByEmail('User51@Test.Gov');
      expect(user.id).toBe(51);
    });
  });

  describe('findAllUsersWithScope', () => {
    let user1;
    let user2;
    let user3;

    beforeAll(async () => {
      // User 1.
      user1 = await db.User.create({
        id: faker.number.int({ min: 0, max: 99999 }),
        name: faker.string.sample(),
        homeRegionId: 1,
        hsesUsername: faker.string.sample(),
        hsesUserId: faker.string.sample(),
        lastLogin: new Date(),
      });

      await db.Permission.create({
        userId: user1.id,
        regionId: 1,
        scopeId: SCOPES.READ_WRITE_TRAINING_REPORTS,
      });

      // User 2.
      user2 = await db.User.create({
        id: faker.number.int({ min: 0, max: 99999 }),
        name: faker.string.sample(),
        homeRegionId: 2,
        hsesUsername: faker.string.sample(),
        hsesUserId: faker.string.sample(),
        lastLogin: new Date(),
      });

      await db.Permission.create({
        userId: user2.id,
        regionId: 2,
        scopeId: SCOPES.READ_WRITE_REPORTS,
      });

      // User 3.
      user3 = await db.User.create({
        id: faker.number.int({ min: 0, max: 99999 }),
        name: faker.string.sample(),
        homeRegionId: 3,
        hsesUsername: faker.string.sample(),
        hsesUserId: faker.string.sample(),
        lastLogin: new Date(),
      });

      await db.Permission.create({
        userId: user3.id,
        regionId: 3,
        scopeId: SCOPES.READ_REPORTS,
      });

      await db.Permission.create({
        userId: user3.id,
        regionId: 1,
        scopeId: SCOPES.READ_WRITE_TRAINING_REPORTS,
      });
    });

    afterAll(async () => {
      // Destroy scopes for user 1, user 2, and user 3.
      await db.Permission.destroy({
        where: {
          userId: [user1.id, user2.id, user3.id],
        },
      });

      // Destroy all users.
      await db.User.destroy({
        where: {
          id: [user1.id, user2.id, user3.id],
        },
      });
    });

    it('returns all users with the scope', async () => {
      const results = await findAllUsersWithScope(SCOPES.READ_WRITE_TRAINING_REPORTS);
      expect(results.length).toBeGreaterThanOrEqual(2);

      // Ensure that user 1 and user 3 are returned.
      const user1Result = results.find((result) => result.id === user1.id);
      expect(user1Result).not.toBe(undefined);

      const user3Result = results.find((result) => result.id === user3.id);
      expect(user3Result).not.toBe(undefined);

      // Ensure any remaining results are not user 2.
      const user2Result = results.find((result) => result.id === user2.id);
      expect(user2Result).toBe(undefined);
    });

    it('returns empty array if invalid scope passed', async () => {
      const results = await findAllUsersWithScope('invalid scope');
      expect(results.length).toBe(0);
    });
  });

  describe('usersWithPermissions', () => {
    const users = [
      {
        id: 50,
        regionId: 5,
        scopeId: SCOPES.APPROVE_REPORTS,
      },
      {
        id: 51,
        regionId: 6,
        scopeId: SCOPES.APPROVE_REPORTS,
      },
      {
        id: 52,
        regionId: 7,
        scopeId: SCOPES.APPROVE_REPORTS,
      },
      {
        id: 53,
        regionId: 5,
        scopeId: SCOPES.READ_REPORTS,
      },
    ];

    beforeEach(async () => {
      await Promise.all(
        users.map((u) =>
          User.create(
            {
              id: u.id,
              name: u.id,
              hsesUsername: u.id,
              hsesUserId: u.id,
              permissions: [
                {
                  userId: u.id,
                  regionId: u.regionId,
                  scopeId: u.scopeId,
                },
              ],
              lastLogin: new Date(),
            },
            { include: [{ model: Permission, as: 'permissions' }] }
          )
        )
      );
    });

    afterEach(async () => {
      await User.destroy({ where: { id: [50, 51, 52, 53] } });
    });

    it("returns a list of users that have permissions on the user's regions", async () => {
      const matchingUsers = await usersWithPermissions([5, 6], [SCOPES.APPROVE_REPORTS]);
      const foundIds = matchingUsers.map((u) => u.id);
      expect(foundIds.includes(50)).toBeTruthy();
      expect(foundIds.includes(51)).toBeTruthy();
      expect(foundIds.length).toBe(2);
    });
  });

  describe('setFlag', () => {
    const users = [
      {
        id: 50,
        regionId: 5,
        scopeId: SCOPES.SITE_ACCESS,
      },
      {
        id: 51,
        regionId: 6,
        scopeId: SCOPES.SITE_ACCESS,
      },
      {
        id: 52,
        regionId: 7,
        scopeId: SCOPES.SITE_ACCESS,
      },
      {
        id: 53,
        regionId: 5,
        scopeId: SCOPES.READ_REPORTS,
      },
    ];
    // setFlag updates every user with site access, so each test runs in a transaction that is
    // rolled back, leaving other users in the shared database untouched.
    let transaction;
    const QA_FLAG = 'quality_assurance_dashboard';
    const flagsFor = async (id) => (await User.findOne({ where: { id }, transaction })).flags;

    beforeEach(async () => {
      transaction = await db.sequelize.transaction();
      await Promise.all(
        users.map((u) =>
          User.create(
            {
              id: u.id,
              name: u.id,
              hsesUsername: u.id,
              hsesUserId: u.id,
              permissions: [
                {
                  userId: u.id,
                  regionId: u.regionId,
                  scopeId: u.scopeId,
                },
              ],
              lastLogin: new Date(),
            },
            { include: [{ model: Permission, as: 'permissions' }], transaction }
          )
        )
      );
    });

    afterEach(async () => {
      await transaction.rollback();
    });

    it('adds a flag to users that do not have the flag', async () => {
      const result = await setFlag(QA_FLAG, true, { transaction });
      expect(result[1]).toBeGreaterThanOrEqual(3);
      expect(await flagsFor(50)).toEqual([QA_FLAG]);
    });
    it('removes a flag from users that have the flag', async () => {
      await setFlag(QA_FLAG, true, { transaction });
      const result = await setFlag(QA_FLAG, false, { transaction });
      expect(result[1]).toBeGreaterThanOrEqual(3);
      expect(await flagsFor(50)).toEqual([]);
    });
    it('does not set a flag for users without permissions', async () => {
      await setFlag(QA_FLAG, true, { transaction });
      expect(await flagsFor(53)).toEqual([]);
    });
    it('does not add a flag twice', async () => {
      await setFlag(QA_FLAG, true, { transaction });
      await setFlag(QA_FLAG, true, { transaction });
      expect(await flagsFor(50)).toEqual([QA_FLAG]);
    });
    it('rejects a flag that is not in FEATURE_FLAGS', async () => {
      await expect(
        setFlag('not_a_flag\'; DROP TABLE "Users"; --', true, { transaction })
      ).rejects.toThrow('Invalid feature flag');
    });
  });

  describe('setFlag on the legacy enum-array column', () => {
    // The app is pushed before migrations run, so setFlag must also work while Users.flags is
    // still an enum array. Temp tables come first in search_path, so inside this rolled-back
    // transaction they hide the real "Users" and "Permissions" tables.
    const QA_FLAG = 'quality_assurance_dashboard';
    let transaction;

    const legacyFlags = async () => {
      const rows = await db.sequelize.query(
        'SELECT id, flags::text[] AS flags FROM "Users" ORDER BY id;',
        { type: db.Sequelize.QueryTypes.SELECT, transaction }
      );
      return Object.fromEntries(rows.map(({ id, flags }) => [id, flags]));
    };

    beforeEach(async () => {
      transaction = await db.sequelize.transaction();
      await db.sequelize.query(
        `
        CREATE TYPE "enum_legacy_setflag_users_flags" AS ENUM ('quality_assurance_dashboard', 'tta_timeline');
        CREATE TEMP TABLE "Users" (
          "id" INTEGER PRIMARY KEY,
          "flags" "enum_legacy_setflag_users_flags"[] DEFAULT ARRAY[]::"enum_legacy_setflag_users_flags"[]
        ) ON COMMIT DROP;
        CREATE TEMP TABLE "Permissions" ("userId" INTEGER, "scopeId" INTEGER) ON COMMIT DROP;
        INSERT INTO "Users" ("id", "flags") VALUES
          (1, ARRAY[]::"enum_legacy_setflag_users_flags"[]),
          (2, ARRAY['tta_timeline']::"enum_legacy_setflag_users_flags"[]),
          (3, ARRAY[]::"enum_legacy_setflag_users_flags"[]);
        INSERT INTO "Permissions" ("userId", "scopeId") VALUES
          (1, :siteAccess), (2, :siteAccess), (3, :readReports);
      `,
        {
          transaction,
          replacements: { siteAccess: SCOPES.SITE_ACCESS, readReports: SCOPES.READ_REPORTS },
        }
      );
    });

    afterEach(async () => {
      await transaction.rollback();
    });

    it('turns a flag on and off for users with site access', async () => {
      const [, added] = await setFlag(QA_FLAG, true, { transaction });
      expect(added).toBe(2);
      expect(await legacyFlags()).toEqual({
        1: [QA_FLAG],
        2: ['tta_timeline', QA_FLAG],
        3: [],
      });

      const [, removed] = await setFlag(QA_FLAG, false, { transaction });
      expect(removed).toBe(2);
      expect(await legacyFlags()).toEqual({
        1: [],
        2: ['tta_timeline'],
        3: [],
      });
    });
  });

  describe('removeUsersFlags', () => {
    // Users.flags is validated against FEATURE_FLAGS by the model, so the made-up flags are set
    // with raw SQL. The transaction is rolled back so no other users are changed.
    const userIds = [60, 61, 62];
    let transaction;

    beforeEach(async () => {
      transaction = await db.sequelize.transaction();
      await Promise.all(
        userIds.map((id) =>
          User.create(
            { id, name: `user ${id}`, hsesUsername: `user.${id}`, hsesUserId: `${id}` },
            { transaction }
          )
        )
      );
      await db.sequelize.query(
        `
        UPDATE "Users" SET "flags" = CASE "id"
          WHEN 60 THEN ARRAY['test_flag_a', 'test_flag_b']::VARCHAR(255)[]
          WHEN 61 THEN ARRAY['test_flag_b']::VARCHAR(255)[]
          ELSE ARRAY[]::VARCHAR(255)[]
        END
        WHERE "id" IN (:userIds);
      `,
        { transaction, replacements: { userIds } }
      );
    });

    afterEach(async () => {
      await transaction.rollback();
    });

    it('removes the given flags from every user that holds them', async () => {
      await removeUsersFlags(db.sequelize.getQueryInterface(), transaction, ['test_flag_b']);
      const rows = await db.sequelize.query(
        'SELECT id, flags FROM "Users" WHERE id IN (:userIds) ORDER BY id;',
        { type: db.Sequelize.QueryTypes.SELECT, transaction, replacements: { userIds } }
      );
      expect(rows).toEqual([
        { id: 60, flags: ['test_flag_a'] },
        { id: 61, flags: [] },
        { id: 62, flags: [] },
      ]);
    });

    it('removes several flags at once', async () => {
      await removeUsersFlags(db.sequelize.getQueryInterface(), transaction, [
        'test_flag_a',
        'test_flag_b',
      ]);
      const rows = await db.sequelize.query(
        'SELECT id, flags FROM "Users" WHERE id IN (:userIds) ORDER BY id;',
        { type: db.Sequelize.QueryTypes.SELECT, transaction, replacements: { userIds } }
      );
      expect(rows.map(({ flags }) => flags)).toEqual([[], [], []]);
    });
  });

  describe('User flags', () => {
    const userId = 58;

    afterEach(async () => {
      await User.destroy({ where: { id: userId } });
    });

    it('defaults to an empty array', async () => {
      await User.create({ id: userId, name: 'user 58', hsesUsername: 'user.58', hsesUserId: '58' });
      const user = await User.findByPk(userId);
      expect(user.flags).toEqual([]);
    });

    it('saves and returns valid flags as an array', async () => {
      await User.create({
        id: userId,
        name: 'user 58',
        hsesUsername: 'user.58',
        hsesUserId: '58',
        flags: ['quality_assurance_dashboard', 'recipient_tta_request'],
      });
      const user = await User.findByPk(userId);
      expect(Array.isArray(user.flags)).toBe(true);
      expect(user.flags).toEqual(['quality_assurance_dashboard', 'recipient_tta_request']);
    });

    it('lets findOrCreate insert the flags default into a legacy enum-array column', async () => {
      // Between deploy and migration Users.flags is still an enum array, and findOrCreate inlines
      // the default into its insert, so the default must not be a typed VARCHAR array. Reproduce
      // the legacy column on a temp table (dropped with the rolled-back transaction) so the test
      // neither depends on existing users' flags nor locks the shared Users table.
      const flagsAttribute = User.getAttributes().flags;
      const LegacyFlagsUser = db.sequelize.define(
        'LegacyFlagsUser',
        {
          id: { type: db.Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
          name: { type: db.Sequelize.STRING, unique: true },
          flags: { type: flagsAttribute.type, defaultValue: flagsAttribute.defaultValue },
        },
        { tableName: 'legacy_flags_users', timestamps: false }
      );
      const transaction = await db.sequelize.transaction();
      try {
        await db.sequelize.query(
          `
          CREATE TYPE "enum_legacy_flags_users_flags" AS ENUM ('quality_assurance_dashboard');
          CREATE TEMP TABLE "legacy_flags_users" (
            "id" SERIAL PRIMARY KEY,
            "name" VARCHAR(255) UNIQUE,
            "flags" "enum_legacy_flags_users_flags"[] DEFAULT ARRAY[]::"enum_legacy_flags_users_flags"[]
          ) ON COMMIT DROP;
        `,
          { transaction }
        );
        const [, created] = await LegacyFlagsUser.findOrCreate({
          where: { name: 'legacy flags user' },
          transaction,
        });
        expect(created).toBe(true);
      } finally {
        await transaction.rollback();
        db.sequelize.modelManager.removeModel(LegacyFlagsUser);
      }
    });

    it('rejects flags that are not in FEATURE_FLAGS', async () => {
      await expect(
        User.create({
          id: userId,
          name: 'user 58',
          hsesUsername: 'user.58',
          hsesUserId: '58',
          flags: ['not_a_flag'],
        })
      ).rejects.toThrow('Invalid feature flag: not_a_flag');
    });
  });

  describe('getTrainingReportUsersByRegion', () => {
    const userIds = [
      faker.number.int({ min: 25000, max: 25000 + 99999 }),
      faker.number.int({ min: 25000, max: 25000 + 99999 }),
      faker.number.int({ min: 25000, max: 25000 + 99999 }),
      faker.number.int({ min: 25000, max: 25000 + 99999 }),
      faker.number.int({ min: 25000, max: 25000 + 99999 }),
      faker.number.int({ min: 25000, max: 25000 + 99999 }),
    ];
    const users = [
      {
        id: userIds[0],
        regionId: 5,
        scopeId: SCOPES.POC_TRAINING_REPORTS,
      },
      {
        id: userIds[1],
        regionId: 5,
        scopeId: SCOPES.POC_TRAINING_REPORTS,
      },
      {
        id: userIds[2],
        regionId: 5,
        scopeId: SCOPES.READ_WRITE_TRAINING_REPORTS,
      },
      {
        id: userIds[3],
        regionId: 7,
        scopeId: SCOPES.READ_WRITE_TRAINING_REPORTS,
      },
      {
        id: userIds[4],
        regionId: 5,
        scopeId: SCOPES.SITE_ACCESS,
      },
      {
        id: userIds[5],
        regionId: 1,
        scopeId: SCOPES.SITE_ACCESS,
      },
    ];

    const eventReportPilotId = faker.number.int({ min: 25000, max: 25000 + 99999 });
    const eventDisplayId = `R01-PD-25-${eventReportPilotId}`;

    beforeAll(async () => {
      await Promise.all(
        users.map((u) =>
          User.create(
            {
              id: u.id,
              name: u.id,
              hsesUsername: u.id,
              hsesUserId: u.id,
              permissions: [
                {
                  userId: u.id,
                  regionId: u.regionId,
                  scopeId: u.scopeId,
                },
              ],
              lastLogin: new Date(),
            },
            { include: [{ model: Permission, as: 'permissions' }] }
          )
        ),
        EventReportPilot.create({
          id: eventReportPilotId,
          ownerId: userIds[5],
          pocIds: [],
          collaboratorIds: [],
          regionId: 5,
          eventId: eventDisplayId,
          // eventId lives in its own column, not in the JSONB data
          data: {},
          imported: {},
        })
      );
    });

    afterAll(async () => {
      await User.destroy({ where: { id: userIds } });
      await EventReportPilot.destroy({ where: { id: eventReportPilotId } });
    });

    it('returns a list of users that have permissions on the region', async () => {
      const result = await getTrainingReportUsersByRegion(5);

      const collaboratorIds = result.collaborators.map((u) => u.id);
      const pointOfContact = result.pointOfContact.map((u) => u.id);
      const creators = result.creators.map((u) => u.id);

      expect(collaboratorIds.includes(userIds[2])).toBeTruthy();
      expect(collaboratorIds.length).toBe(1);

      expect(pointOfContact.includes(userIds[0])).toBeTruthy();
      expect(pointOfContact.includes(userIds[1])).toBeTruthy();
      expect(pointOfContact.length).toBe(2);

      expect(creators.includes(userIds[2])).toBeTruthy();
      expect(creators.length).toBe(1);
    });

    it('does not return sensitive user attributes', async () => {
      const result = await getTrainingReportUsersByRegion(5);
      const [poc] = result.pointOfContact;
      const fields = Object.keys(poc.toJSON());

      ['phoneNumber', 'hsesUserId', 'lastLogin', 'hsesAuthorities', 'hsesUsername'].forEach(
        (field) => {
          expect(fields).not.toContain(field);
        }
      );
      expect(fields).toContain('fullName');
    });

    it('adds missing creator id when event id is passed', async () => {
      const result = await getTrainingReportUsersByRegion(5, eventDisplayId);

      const collaboratorIds = result.collaborators.map((u) => u.id);
      const pointOfContact = result.pointOfContact.map((u) => u.id);
      const creators = result.creators.map((u) => u.id);

      expect(collaboratorIds.includes(userIds[2])).toBeTruthy();
      expect(collaboratorIds.length).toBe(1);

      expect(pointOfContact.includes(userIds[0])).toBeTruthy();
      expect(pointOfContact.includes(userIds[1])).toBeTruthy();
      expect(pointOfContact.length).toBe(2);

      expect(creators.includes(userIds[2])).toBeTruthy();
      expect(creators.includes(userIds[5])).toBeTruthy();
      expect(creators.length).toBe(2);
    });

    it('does not add the owner of an event in another region', async () => {
      const result = await getTrainingReportUsersByRegion(7, eventDisplayId);
      const creators = result.creators.map((u) => u.id);

      expect(creators).toEqual([userIds[3]]);
    });

    describe('when a user has both POC and collaborator permissions', () => {
      let dualPermUser;

      beforeAll(async () => {
        dualPermUser = await User.create({
          id: faker.number.int({ min: 25000, max: 25000 + 99999 }),
          name: 'dual-perm-user',
          hsesUsername: `dual-perm-${faker.number.int({ min: 25000, max: 25000 + 99999 })}`,
          hsesUserId: `dual-perm-${faker.number.int({ min: 25000, max: 25000 + 99999 })}`,
          lastLogin: new Date(),
        });
        await Permission.bulkCreate([
          { userId: dualPermUser.id, regionId: 5, scopeId: SCOPES.POC_TRAINING_REPORTS },
          { userId: dualPermUser.id, regionId: 5, scopeId: SCOPES.READ_WRITE_TRAINING_REPORTS },
        ]);
      });

      afterAll(async () => {
        await Permission.destroy({ where: { userId: dualPermUser.id } });
        await User.destroy({ where: { id: dualPermUser.id } });
      });

      it('appears in both pointOfContact and collaborators', async () => {
        const result = await getTrainingReportUsersByRegion(5);
        const pocIds = result.pointOfContact.map((u) => u.id);
        const collabIds = result.collaborators.map((u) => u.id);

        expect(pocIds).toContain(dualPermUser.id);
        expect(collabIds).toContain(dualPermUser.id);
      });
    });
  });

  describe('usersByRoles', () => {
    let user1;
    let user2;
    let user3;
    let user4;
    let role1;
    let role2;

    beforeAll(async () => {
      // Create roles with high IDs to avoid conflicts
      role1 = await Role.create({
        id: faker.number.int({ min: 40000, max: 40000 + 99999 }),
        name: 'Wiggler',
        fullName: 'Wiggler',
        isSpecialist: true,
      });

      role2 = await Role.create({
        id: faker.number.int({ min: 40000, max: 40000 + 99999 }),
        name: 'Waggler',
        fullName: 'Waggler',
        isSpecialist: true,
      });

      // User 1 - Health Specialist in region 1
      user1 = await User.create({
        id: faker.number.int({ min: 30000, max: 30000 + 99999 }),
        name: 'user1',
        email: 'user1@test.gov',
        homeRegionId: 1,
        hsesUsername: faker.string.sample(),
        hsesUserId: faker.string.sample(),
        lastLogin: new Date(),
      });

      await db.UserRole.create({
        userId: user1.id,
        roleId: role1.id,
      });

      // User 2 - Health Specialist in region 2
      user2 = await User.create({
        id: faker.number.int({ min: 30000, max: 30000 + 99999 }),
        name: 'user2',
        email: 'user2@test.gov',
        homeRegionId: 2,
        hsesUsername: faker.string.sample(),
        hsesUserId: faker.string.sample(),
        lastLogin: new Date(),
      });

      await db.UserRole.create({
        userId: user2.id,
        roleId: role1.id,
      });

      // User 3 - Early Childhood Specialist in region 1
      user3 = await User.create({
        id: faker.number.int({ min: 30000, max: 30000 + 99999 }),
        name: 'user3',
        email: 'user3@test.gov',
        homeRegionId: 1,
        hsesUsername: faker.string.sample(),
        hsesUserId: faker.string.sample(),
        lastLogin: new Date(),
      });

      await db.UserRole.create({
        userId: user3.id,
        roleId: role2.id,
      });

      // User 4 - Early Childhood Specialist in region 2
      user4 = await User.create({
        id: faker.number.int({ min: 30000, max: 30000 + 99999 }),
        name: 'user4',
        email: 'user4@test.gov',
        homeRegionId: 2,
        hsesUsername: faker.string.sample(),
        hsesUserId: faker.string.sample(),
        lastLogin: new Date(),
      });

      await Permission.bulkCreate(
        [user1, user2, user3, user4].map((u) => ({
          scopeId: SCOPES.SITE_ACCESS,
          userId: u.id,
          regionId: 14,
        }))
      );

      await db.UserRole.create({
        userId: user4.id,
        roleId: role2.id,
      });
    });

    afterAll(async () => {
      await db.UserRole.destroy({
        where: {
          userId: [user1.id, user2.id, user3.id, user4.id],
        },
      });

      await Permission.destroy({
        where: {
          userId: [user1.id, user2.id, user3.id, user4.id],
        },
      });

      await User.destroy({
        where: {
          id: [user1.id, user2.id, user3.id, user4.id],
        },
      });

      await Role.destroy({
        where: {
          id: [role1.id, role2.id],
        },
      });
    });

    it('returns users by role without region filter', async () => {
      const results = await usersByRoles(['Wiggler']);
      const resultIds = results.map((u) => u.id);

      expect(resultIds).toContain(user1.id);
      expect(resultIds).toContain(user2.id);
      expect(resultIds).not.toContain(user3.id);
      expect(resultIds).not.toContain(user4.id);
      expect(results.length).toBe(2);
    });

    it('returns users by role with region filter', async () => {
      const results = await usersByRoles(['Wiggler'], 1);
      const resultIds = results.map((u) => u.id);

      expect(resultIds).toContain(user1.id);
      expect(resultIds).not.toContain(user2.id);
      expect(resultIds).not.toContain(user3.id);
      expect(resultIds).not.toContain(user4.id);
      expect(results.length).toBe(1);
    });

    it('returns users by multiple roles', async () => {
      const results = await usersByRoles(['Wiggler', 'Waggler']);
      const resultIds = results.map((u) => u.id);

      expect(resultIds).toContain(user1.id);
      expect(resultIds).toContain(user2.id);
      expect(resultIds).toContain(user3.id);
      expect(resultIds).toContain(user4.id);
      expect(results.length).toBe(4);
    });

    it('returns users by multiple roles with region filter', async () => {
      const results = await usersByRoles(['Wiggler', 'Waggler'], 1);
      const resultIds = results.map((u) => u.id);

      expect(resultIds).toContain(user1.id);
      expect(resultIds).not.toContain(user2.id);
      expect(resultIds).toContain(user3.id);
      expect(resultIds).not.toContain(user4.id);
      expect(results.length).toBe(2);
    });

    it('only returns users with site access', async () => {
      await Permission.destroy({
        where: {
          userId: user2.id,
          scopeId: SCOPES.SITE_ACCESS,
        },
      });
      const results = await usersByRoles(['Waggler']);
      const resultIds = results.map((u) => u.id);

      expect(resultIds).not.toContain(user1.id);
      expect(resultIds).not.toContain(user2.id);
      expect(resultIds).toContain(user3.id);
      expect(resultIds).toContain(user4.id);
      expect(results.length).toBe(2);

      await Permission.create({
        userId: user2.id,
        regionId: 14,
        scopeId: SCOPES.SITE_ACCESS,
      });
    });

    it('returns empty array when no users match role', async () => {
      const results = await usersByRoles(['Nonexistent Role']);
      expect(results.length).toBe(0);
    });

    it('returns empty array when no users match role in region', async () => {
      const results = await usersByRoles(['Wiggler'], 999);
      expect(results.length).toBe(0);
    });
  });

  describe('activeUsersWithScopesInRegion', () => {
    let both;
    let one;
    let otherScope;
    let otherRegion;
    let inactive;

    beforeAll(async () => {
      [both, one, otherScope, otherRegion, inactive] = await Promise.all(
        ['both', 'one', 'otherScope', 'otherRegion', 'inactive'].map((name) =>
          User.create({
            id: faker.number.int({ min: 30000, max: 30000 + 99999 }),
            name: `activeUsersWithScopesInRegion ${name}`,
            email: `${name}@test.gov`,
            hsesUsername: faker.string.sample(),
            hsesUserId: faker.string.sample(),
            lastLogin: new Date(),
          })
        )
      );

      const active = [both, one, otherScope, otherRegion];

      await Permission.bulkCreate([
        ...active.map((user) => ({ userId: user.id, regionId: 14, scopeId: SCOPES.SITE_ACCESS })),
        { userId: both.id, regionId: 1, scopeId: SCOPES.REVIEW_TTA_REQUESTS },
        { userId: both.id, regionId: 1, scopeId: SCOPES.APPROVE_TTA_REQUESTS },
        { userId: one.id, regionId: 1, scopeId: SCOPES.BACKUP_APPROVE_TTA_REQUESTS },
        { userId: otherScope.id, regionId: 1, scopeId: SCOPES.READ_WRITE_TTA_REQUESTS },
        { userId: otherRegion.id, regionId: 2, scopeId: SCOPES.REVIEW_TTA_REQUESTS },
        { userId: inactive.id, regionId: 1, scopeId: SCOPES.REVIEW_TTA_REQUESTS },
      ]);
    });

    afterAll(async () => {
      const ids = [both, one, otherScope, otherRegion, inactive].map((u) => u.id);
      await Permission.destroy({ where: { userId: ids } });
      await User.destroy({ where: { id: ids } });
    });

    it('returns active users holding any of the scopes in the region, once each', async () => {
      const results = await activeUsersWithScopesInRegion(
        [
          SCOPES.REVIEW_TTA_REQUESTS,
          SCOPES.APPROVE_TTA_REQUESTS,
          SCOPES.BACKUP_APPROVE_TTA_REQUESTS,
        ],
        1
      );
      const ids = results.map((u) => u.id);

      expect(ids.filter((id) => id === both.id)).toHaveLength(1);
      expect(ids).toContain(one.id);
      [otherScope, otherRegion, inactive].forEach((user) => {
        expect(ids).not.toContain(user.id);
      });
    });
  });

  describe('regionsWithExclusiveScopeConflicts', () => {
    it('lists the regions holding both approve and backup approve', () => {
      expect(
        regionsWithExclusiveScopeConflicts([
          { regionId: 1, scopeId: SCOPES.APPROVE_TTA_REQUESTS },
          { regionId: 1, scopeId: SCOPES.BACKUP_APPROVE_TTA_REQUESTS },
          { regionId: 3, scopeId: SCOPES.APPROVE_TTA_REQUESTS },
          { regionId: 3, scopeId: SCOPES.BACKUP_APPROVE_TTA_REQUESTS },
        ])
      ).toEqual([1, 3]);
    });

    it('allows approve in one region and backup approve in another', () => {
      expect(
        regionsWithExclusiveScopeConflicts([
          { regionId: 1, scopeId: SCOPES.APPROVE_TTA_REQUESTS },
          { regionId: 2, scopeId: SCOPES.BACKUP_APPROVE_TTA_REQUESTS },
        ])
      ).toEqual([]);
    });

    it("ignores the admin page's all regions stand-in", () => {
      expect(
        regionsWithExclusiveScopeConflicts([
          { regionId: 15, scopeId: SCOPES.APPROVE_TTA_REQUESTS },
          { regionId: 15, scopeId: SCOPES.BACKUP_APPROVE_TTA_REQUESTS },
        ])
      ).toEqual([]);
    });

    it('is empty without permissions', () => {
      expect(regionsWithExclusiveScopeConflicts()).toEqual([]);
    });
  });

  describe('primaryApproverConflicts', () => {
    let primary;
    let other;

    beforeAll(async () => {
      [primary, other] = await Promise.all(
        ['Monica Geller', 'primaryApproverConflicts other'].map((name) =>
          User.create({
            id: faker.number.int({ min: 30000, max: 30000 + 99999 }),
            name,
            hsesUsername: faker.string.sample(),
            hsesUserId: faker.string.sample(),
          })
        )
      );
      await Permission.create({
        userId: primary.id,
        regionId: 3,
        scopeId: SCOPES.APPROVE_TTA_REQUESTS,
      });
    });

    afterAll(async () => {
      await Permission.destroy({ where: { userId: [primary.id, other.id] } });
      await User.destroy({ where: { id: [primary.id, other.id] } });
    });

    it('names the primary approver a second one would clash with', async () => {
      const conflicts = await primaryApproverConflicts(other.id, [
        { regionId: 3, scopeId: SCOPES.APPROVE_TTA_REQUESTS },
        { regionId: 4, scopeId: SCOPES.APPROVE_TTA_REQUESTS },
      ]);
      expect(conflicts).toEqual(['Region 3 already has a primary COR approver: Monica Geller']);
    });

    it('allows backup approvers alongside the primary', async () => {
      const conflicts = await primaryApproverConflicts(other.id, [
        { regionId: 3, scopeId: SCOPES.BACKUP_APPROVE_TTA_REQUESTS },
      ]);
      expect(conflicts).toEqual([]);
    });

    it("doesn't count the primary approver against themselves", async () => {
      const conflicts = await primaryApproverConflicts(primary.id, [
        { regionId: 3, scopeId: SCOPES.APPROVE_TTA_REQUESTS },
      ]);
      expect(conflicts).toEqual([]);
    });

    it("ignores the admin page's all regions stand-in", async () => {
      const conflicts = await primaryApproverConflicts(other.id, [
        { regionId: 15, scopeId: SCOPES.APPROVE_TTA_REQUESTS },
      ]);
      expect(conflicts).toEqual([]);
    });
  });
});
