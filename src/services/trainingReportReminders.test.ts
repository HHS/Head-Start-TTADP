import { faker } from '@faker-js/faker';
import { TRAINING_REPORT_STATUSES } from '@ttahub/common';
import moment from 'moment';
import db from '../models';
import { createUser } from '../testUtils';
import { getEventDetailsReminders, getReminderDay } from './trainingReportReminders';

const { EventReportPilot, User, sequelize } = db;

// a Wednesday, so only reminders due that day are covered
const TODAY = moment('2026-09-16');
const daysAgo = (days: number) => TODAY.clone().subtract(days, 'days').format('MM/DD/YYYY');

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
    await sequelize.close();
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
