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
  let reportWithSpecialChars;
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

    // Report whose event id literally contains regex metacharacters and LIKE wildcards.
    reportWithSpecialChars = await EventReportPilot.create(
      {
        ownerId: mockUser.id,
        pocIds: [mockUser.id],
        collaboratorIds: [mockUser.id],
        regionId: mockUser.homeRegionId,
        eventId: 'R01-TR-23-(9_9%9\\)',
        data: { eventId: 'R01-TR-23-(9_9%9\\)' },
      },
      { individualHooks: false }
    );

    possibleIds = [
      reportWithEventId.id,
      reportWithoutEventId.id,
      reportWithNullEventId.id,
      reportWithSpecialChars.id,
    ];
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
    expect(found.length).toBe(3);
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

  // Each character appears only in reportWithSpecialChars, so a single match shows it is
  // matched literally (a bare _ or % wildcard would match every report).
  it.each(['(', '_', '%', '\\', '9_9%9\\)'])('matches %p literally', async (term) => {
    const filters = { 'eventId.ctn': term };
    const { trainingReport: scope } = await filtersToScopes(filters);
    const found = await EventReportPilot.findAll({
      where: { [Op.and]: [scope, { id: possibleIds }] },
    });
    expect(found.length).toBe(1);
    expect(found[0].id).toBe(reportWithSpecialChars.id);
  });

  it('excludes with regex metacharacters without erroring', async () => {
    const filters = { 'eventId.nctn': '(1035' };
    const { trainingReport: scope } = await filtersToScopes(filters);
    const found = await EventReportPilot.findAll({
      where: { [Op.and]: [scope, { id: possibleIds }] },
    });
    expect(found.length).toBe(4);
  });
});
