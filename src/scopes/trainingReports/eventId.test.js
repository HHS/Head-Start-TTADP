import {
  EventReportPilot,
  filtersToScopes,
  mockCollaboratorUser,
  mockUser,
  Op,
  sequelize,
  User,
} from './testHelpers';

describe('trainingReports/eventId', () => {
  let reportWithEventId;
  let reportWithoutEventId;
  let reportWithNullEventId;
  let possibleIds;

  beforeAll(async () => {
    // create user.
    await User.create(mockUser);

    // Report with event to find.
    reportWithEventId = await EventReportPilot.create(
      {
        ownerId: mockUser.id,
        pocIds: [mockUser.id],
        collaboratorIds: [mockUser.id],
        regionId: mockUser.homeRegionId,
        eventId: 'R01-TR-23-1035',
        data: { eventId: 'R01-TR-23-1035' },
      },
      { individualHooks: false }
    );

    // Report without event to find.
    reportWithoutEventId = await EventReportPilot.create(
      {
        ownerId: mockUser.id,
        pocIds: [mockUser.id],
        collaboratorIds: [mockUser.id],
        regionId: mockUser.homeRegionId,
        eventId: 'R01-TR-23-2484',
        data: { eventId: 'R01-TR-23-2484' },
      },
      { individualHooks: false }
    );

    // Report with a non-matching event id (previously created with a null event id,
    // which is no longer possible now that eventId is a required column).
    reportWithNullEventId = await EventReportPilot.create(
      {
        ownerId: mockUser.id,
        pocIds: [mockUser.id],
        collaboratorIds: [mockUser.id],
        regionId: mockUser.homeRegionId,
        eventId: 'R01-TR-23-0000',
        data: { eventId: 'R01-TR-23-0000' },
      },
      { individualHooks: false }
    );

    possibleIds = [reportWithEventId.id, reportWithoutEventId.id, reportWithNullEventId.id];
  });

  afterAll(async () => {
    // destroy reports.
    await EventReportPilot.destroy({
      where: {
        id: possibleIds,
      },
    });

    // destroy user.
    await User.destroy({ where: { id: [mockUser.id, mockCollaboratorUser.id] } });

    await sequelize.close();
  });

  it('returns event with event id', async () => {
    const filters = { 'eventId.ctn': '1035' };
    const { trainingReport: scope } = await filtersToScopes(filters);
    const found = await EventReportPilot.findAll({
      where: { [Op.and]: [scope, { id: possibleIds }] },
    });
    expect(found.length).toBe(1);
    expect(found[0].id).toBe(reportWithEventId.id);
  });

  it('returns events without event id', async () => {
    const filters = { 'eventId.nctn': '1035' };
    const { trainingReport: scope } = await filtersToScopes(filters);
    const found = await EventReportPilot.findAll({
      where: { [Op.and]: [scope, { id: possibleIds }] },
    });
    expect(found.length).toBe(2);
    const reportIds = found.map((report) => report.id);

    // Assert report ids includes the report without event id.
    expect(reportIds.includes(reportWithoutEventId.id)).toBe(true);
    expect(reportIds.includes(reportWithNullEventId.id)).toBe(true);
  });

  it('matches a substring containing dashes', async () => {
    const filters = { 'eventId.ctn': 'TR-23-1035' };
    const { trainingReport: scope } = await filtersToScopes(filters);
    const found = await EventReportPilot.findAll({
      where: { [Op.and]: [scope, { id: possibleIds }] },
    });
    expect(found.length).toBe(1);
    expect(found[0].id).toBe(reportWithEventId.id);
  });

  it('treats regex metacharacters literally instead of erroring', async () => {
    const filters = { 'eventId.ctn': '(R01-TR-23-1035' };
    const { trainingReport: scope } = await filtersToScopes(filters);
    const found = await EventReportPilot.findAll({
      where: { [Op.and]: [scope, { id: possibleIds }] },
    });
    expect(found.length).toBe(0);
  });

  it.each(['_', '%', '\\'])('treats LIKE wildcard %p literally', async (term) => {
    const filters = { 'eventId.ctn': term };
    const { trainingReport: scope } = await filtersToScopes(filters);
    const found = await EventReportPilot.findAll({
      where: { [Op.and]: [scope, { id: possibleIds }] },
    });
    expect(found.length).toBe(0);
  });

  it('excludes with regex metacharacters without erroring', async () => {
    const filters = { 'eventId.nctn': '(1035' };
    const { trainingReport: scope } = await filtersToScopes(filters);
    const found = await EventReportPilot.findAll({
      where: { [Op.and]: [scope, { id: possibleIds }] },
    });
    expect(found.length).toBe(3);
  });
});
