import { faker } from '@faker-js/faker';
import { TRAINING_REPORT_STATUSES } from '@ttahub/common';
import moment from 'moment';
import db from '../models';
import { createUser } from '../testUtils';
import { REGIONAL_PD_WITH_NATIONAL_CENTERS, REGIONAL_TTA_NO_NATIONAL_CENTERS } from './eventFlow';
import {
  getEventDetailsReminders,
  getReminderDay,
  getSessionDetailsRecipients,
  getSessionDetailsReminders,
} from './trainingReportReminders';

const { EventReportPilot, SessionReportPilot, User, sequelize } = db;

// a Wednesday, so only reminders due that day are covered
const TODAY = moment('2026-09-16');
const daysAgo = (days: number) => TODAY.clone().subtract(days, 'days').format('MM/DD/YYYY');

afterAll(() => sequelize.close());

describe('getReminderDay', () => {
  it.each([
    [0, null],
    [19, null],
    [20, 20],
    [21, null],
    [30, null],
    [39, null],
    [40, 40],
    [45, null],
    [50, 50],
    [120, 120],
  ])('on day %i returns %s', (day, expected) => {
    expect(getReminderDay(daysAgo(day), TODAY)).toBe(expected);
  });

  it('covers the weekend on Monday, since the daily job only runs on weekdays', () => {
    const friday = moment('2026-09-18');
    const monday = moment('2026-09-21');
    const startingBefore = (date: string, days: number) =>
      moment(date).subtract(days, 'days').format('MM/DD/YYYY');

    const friday20 = startingBefore('2026-09-18', 20);
    expect(getReminderDay(friday20, friday)).toBe(20);
    expect(getReminderDay(friday20, monday)).toBeNull();

    const saturday40 = startingBefore('2026-09-19', 40);
    expect(getReminderDay(saturday40, friday)).toBeNull();
    expect(getReminderDay(saturday40, monday)).toBe(40);
    expect(getReminderDay(saturday40, moment('2026-09-22'))).toBeNull();

    expect(getReminderDay(startingBefore('2026-09-20', 50), monday)).toBe(50);
  });

  it('counts calendar days, whatever the time of day', () => {
    expect(getReminderDay(daysAgo(20), TODAY.clone().hour(23))).toBe(20);
    expect(getReminderDay(TODAY.clone().subtract(20, 'days').format('YYYY-MM-DD'), TODAY)).toBe(20);
  });

  it('returns null for future, missing or invalid dates', () => {
    [daysAgo(-20), '', null, undefined, 'soon'].forEach((date) => {
      expect(getReminderDay(date, TODAY)).toBeNull();
    });
  });
});

describe('getSessionDetailsRecipients', () => {
  // 1 owns the event, 2 is a collaborator, and 3 is a POC
  const event = { ownerId: 1, collaboratorIds: [2], pocIds: [3] };
  const recipients = (eventOrganizer: string, data = {}, overrides = {}) =>
    getSessionDetailsRecipients(
      { ...event, data: { eventOrganizer }, ...overrides },
      { approverId: 9, data }
    ).map(({ userId, role }) => [userId, role]);

  const creator = [1, 'creator'];
  const collaborator = [2, 'collaborator'];
  const poc = [3, 'poc'];
  const PD = REGIONAL_PD_WITH_NATIONAL_CENTERS;
  const TTA = REGIONAL_TTA_NO_NATIONAL_CENTERS;
  const national = { facilitation: 'national_center' };
  const regional = { facilitation: 'regional_tta_staff' };
  const both = { facilitation: 'both' };

  it.each([
    ['no National Centers', TTA, {}, [creator, collaborator]],
    ['no National Centers, submitted', TTA, { collabComplete: true }, []],
    ['National Center', PD, national, [creator, collaborator]],
    ['National Center, creator done', PD, { ...national, ownerComplete: true }, [collaborator]],
    ['National Center, POC did it', PD, { ...national, pocComplete: true }, [collaborator]],
    ['National Center, collaborator done', PD, { ...national, collabComplete: true }, [creator]],
    ['regional staff', PD, regional, [poc]],
    ['regional staff and National Center', PD, both, [poc]],
    ['regional staff, POC done', PD, { ...regional, pocComplete: true }, []],
    ['no facilitation', PD, {}, [creator, collaborator, poc]],
    ['no facilitation, POC done', PD, { pocComplete: true }, [creator, collaborator]],
    ['no facilitation, collaborator done', PD, { collabComplete: true }, [poc]],
    ['complete session', PD, { status: TRAINING_REPORT_STATUSES.COMPLETE }, []],
  ])('%s', (_, organizer, data, expected) => {
    expect(recipients(organizer, data)).toEqual(expected);
  });

  it('lists each person once, in their first role with a part to submit', () => {
    const everyRole = { collaboratorIds: [1, 2, 2], pocIds: [1, 2, 3] };

    expect(recipients(PD, {}, everyRole)).toEqual([creator, collaborator, poc]);
    // the creator's own part is done, but they are also a collaborator
    expect(recipients(PD, { ...national, ownerComplete: true }, everyRole)).toEqual([
      [1, 'collaborator'],
      collaborator,
    ]);
    // only POCs can submit this session
    expect(recipients(PD, regional, everyRole)).toEqual([[1, 'poc'], [2, 'poc'], poc]);
  });

  it('handles missing lists', () => {
    expect(recipients(PD, {}, { collaboratorIds: null, pocIds: null })).toEqual([creator]);
  });
});

describe('getEventDetailsReminders', () => {
  let owner;
  let collaborator;
  const eventIds: number[] = [];

  const createEvent = async (data = {}, attributes = {}) => {
    const event = await EventReportPilot.create({
      ownerId: owner.id,
      pocIds: [],
      collaboratorIds: [collaborator.id],
      regionId: 1,
      eventId: `R01-TR-${faker.string.numeric(8)}`,
      data: {
        eventName: 'Health Webinar',
        status: TRAINING_REPORT_STATUSES.IN_PROGRESS,
        startDate: daysAgo(20),
        ...data,
      },
      ...attributes,
    });
    eventIds.push(event.id);
    return event;
  };

  const remindersFor = async (event, today = TODAY) =>
    (await getEventDetailsReminders(today)).filter((r) => r.event.id === event.id);

  beforeAll(async () => {
    [owner, collaborator] = await Promise.all([createUser({}), createUser({})]);
  });

  afterAll(async () => {
    await EventReportPilot.destroy({ where: { id: eventIds } });
    await User.destroy({ where: { id: [owner.id, collaborator.id] } });
  });

  it('reminds the creator and collaborators 20 days after the start date', async () => {
    // the end date doesn't matter, so events that run for several days are included
    const event = await createEvent({ endDate: daysAgo(-5) });

    const shared = {
      isPastDue: false,
      event: { id: event.id, displayId: event.eventId, eventName: 'Health Webinar' },
    };
    expect(await remindersFor(event)).toEqual([
      { ...shared, userId: owner.id, role: 'creator' },
      { ...shared, userId: collaborator.id, role: 'collaborator' },
    ]);
    expect(await remindersFor(event, TODAY.clone().add(1, 'day'))).toEqual([]);
  });

  it('checks a single event', async () => {
    const [event, submitted] = await Promise.all([
      createEvent(),
      createEvent({ eventSubmitted: true }),
      createEvent(),
    ]);

    expect((await getEventDetailsReminders(TODAY, event.id)).map((r) => r.event.id)).toEqual([
      event.id,
      event.id,
    ]);
    expect(await getEventDetailsReminders(TODAY, submitted.id)).toEqual([]);
  });

  it('is past due from day 40', async () => {
    const event = await createEvent({ startDate: daysAgo(40) });

    expect((await remindersFor(event)).map((r) => r.isPastDue)).toEqual([true, true]);
  });

  it('includes events without a status', async () => {
    const event = await createEvent({ status: null });

    expect(await remindersFor(event)).toHaveLength(2);
  });

  it('skips submitted, complete and suspended events', async () => {
    const events = await Promise.all([
      createEvent({ eventSubmitted: true }),
      createEvent({ status: TRAINING_REPORT_STATUSES.COMPLETE }),
      createEvent({ status: TRAINING_REPORT_STATUSES.SUSPENDED }),
    ]);

    const reminded = (await getEventDetailsReminders(TODAY)).map((r) => r.event.id);
    expect(reminded.filter((id) => events.some((event) => event.id === id))).toEqual([]);
  });

  it('reminds each person once, as the creator if they are also a collaborator', async () => {
    const event = await createEvent(
      {},
      { collaboratorIds: [owner.id, collaborator.id, collaborator.id] }
    );

    expect((await remindersFor(event)).map(({ userId, role }) => [userId, role])).toEqual([
      [owner.id, 'creator'],
      [collaborator.id, 'collaborator'],
    ]);
  });

  it('does not remind a collaborator who was removed', async () => {
    const event = await createEvent();
    await event.update({ collaboratorIds: [] });

    expect((await remindersFor(event)).map((r) => r.userId)).toEqual([owner.id]);
  });
});

describe('getSessionDetailsReminders', () => {
  let owner;
  let collaborator;
  let event;

  const createSession = (attributes = {}) =>
    SessionReportPilot.create({
      eventId: event.id,
      startDate: TODAY.clone().subtract(20, 'days').format('YYYY-MM-DD'),
      data: { sessionName: 'Opening session' },
      ...attributes,
    });

  const remindersFor = async (session, today = TODAY) =>
    (await getSessionDetailsReminders(today)).filter((r) => r.session?.id === session.id);

  beforeAll(async () => {
    [owner, collaborator] = await Promise.all([createUser({}), createUser({})]);
    event = await EventReportPilot.create({
      ownerId: owner.id,
      pocIds: [],
      collaboratorIds: [collaborator.id],
      regionId: 1,
      eventId: `R01-TR-${faker.string.numeric(8)}`,
      data: {
        eventName: 'Health Webinar',
        eventOrganizer: REGIONAL_TTA_NO_NATIONAL_CENTERS,
        status: TRAINING_REPORT_STATUSES.IN_PROGRESS,
      },
    });
  });

  afterAll(async () => {
    await SessionReportPilot.destroy({ where: { eventId: event.id } });
    await EventReportPilot.destroy({ where: { id: event.id } });
    await User.destroy({ where: { id: [owner.id, collaborator.id] } });
  });

  it("counts from each session's start date", async () => {
    const [due, dueAgain, notDue, noDate] = await Promise.all([
      createSession(),
      createSession({ startDate: null, data: { startDate: daysAgo(50) } }),
      createSession({ startDate: TODAY.clone().subtract(21, 'days').format('YYYY-MM-DD') }),
      createSession({ startDate: null }),
    ]);

    const shared = {
      // session reminders never become past due
      isPastDue: false,
      event: { id: event.id, displayId: event.eventId, eventName: 'Health Webinar' },
      session: { id: due.id, sessionName: 'Opening session' },
    };
    expect(await remindersFor(due)).toEqual([
      { ...shared, userId: owner.id, role: 'creator' },
      { ...shared, userId: collaborator.id, role: 'collaborator' },
    ]);
    expect((await remindersFor(dueAgain)).map((r) => r.isPastDue)).toEqual([false, false]);
    expect(await remindersFor(notDue)).toEqual([]);
    expect(await remindersFor(noDate)).toEqual([]);
  });

  it('checks a single session', async () => {
    const [session, submitted] = await Promise.all([
      createSession(),
      createSession({ data: { collabComplete: true } }),
      createSession(),
    ]);

    expect((await getSessionDetailsReminders(TODAY, session.id)).map((r) => r.session?.id)).toEqual(
      [session.id, session.id]
    );
    expect(await getSessionDetailsReminders(TODAY, submitted.id)).toEqual([]);
  });

  it('skips submitted parts, and sessions on suspended events', async () => {
    const [session, submitted] = await Promise.all([
      createSession(),
      createSession({ data: { collabComplete: true } }),
    ]);
    expect(await remindersFor(submitted)).toEqual([]);

    const { data } = event;
    await event.update({ data: { ...data, status: TRAINING_REPORT_STATUSES.SUSPENDED } });
    expect(await remindersFor(session)).toEqual([]);

    await event.update({ data });
    expect(await remindersFor(session)).toHaveLength(2);
  });
});
