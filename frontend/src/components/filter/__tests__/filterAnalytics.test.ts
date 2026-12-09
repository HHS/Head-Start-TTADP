import { FILTER_EVENTS, knownTopic, trackFilterApply, trackFilterEvent } from '../filterAnalytics';

const FILTER_PARAMS = [
  'filter_page',
  'topic',
  'condition',
  'filter_count',
  'active_filter_count',
  'topics_added',
  'topics_removed',
];

describe('filterAnalytics', () => {
  beforeEach(() => {
    window.dataLayer = [];
    window.history.pushState({}, '', '/recipient-tta-records/123/region/1/tta-history');
  });

  afterEach(() => {
    delete window.dataLayer;
    window.history.pushState({}, '', '/');
  });

  it('sends the normalized page and clears every other filter param', () => {
    trackFilterEvent(FILTER_EVENTS.PILL_REMOVE, { topic: 'region' });

    const [pushed] = window.dataLayer;
    expect(pushed.event).toBe('filter_pill_remove');
    expect(pushed.filter_page).toBe('/recipient-tta-records/:id/region/:id/tta-history');
    expect(pushed.topic).toBe('region');
    expect(Object.keys(pushed)).toEqual(expect.arrayContaining(FILTER_PARAMS));
    expect(pushed.condition).toBeUndefined();
  });

  describe('knownTopic', () => {
    const config = [{ id: 'region' }, { id: 'startDate' }];

    it('returns a configured topic', () => {
      expect(knownTopic('region', config)).toBe('region');
    });

    it.each([['Jane Doe <script>'], [''], [undefined]])('drops %p', (topic) => {
      expect(knownTopic(topic, config)).toBeUndefined();
    });

    it('drops every topic when there is no config', () => {
      expect(knownTopic('region', undefined)).toBeUndefined();
    });
  });

  describe('trackFilterApply', () => {
    const filterConfig = [
      { id: 'region' },
      { id: 'startDate' },
      { id: 'recipient' },
      { id: 'specialistName' },
      { id: 'grantNumber' },
    ];
    const previous = [
      { id: '1', topic: 'region', condition: 'is', query: '1' },
      { id: '2', topic: 'startDate', condition: 'is within', query: '2021/01/01-2021/11/05' },
      { id: '3', topic: 'recipient', condition: 'contains', query: 'Secret Recipient' },
    ];

    it('summarizes added and removed topics and sends one event per added or changed filter', () => {
      const next = [
        // unchanged
        { id: '1', topic: 'region', condition: 'is', query: '1' },
        // query changed
        { id: '2', topic: 'startDate', condition: 'is within', query: '2022/01/01-2022/11/05' },
        // added
        { id: '4', topic: 'specialistName', condition: 'is', query: ['Jane Specialist'] },
        // new row with no topic picked yet
        { id: '5' },
      ];

      trackFilterApply(previous, next, filterConfig);

      const [apply, ...topicEvents] = window.dataLayer;
      expect(apply).toMatchObject({
        event: 'filter_apply',
        filter_count: 3,
        topics_added: 'specialistName',
        topics_removed: 'recipient',
      });
      expect(topicEvents).toHaveLength(2);
      expect(topicEvents.map((e) => [e.event, e.topic, e.condition])).toEqual([
        ['filter_topic_used', 'startDate', 'is within'],
        ['filter_topic_used', 'specialistName', 'is'],
      ]);
    });

    it('sends no topic events when nothing changed', () => {
      trackFilterApply(previous, previous, filterConfig);

      expect(window.dataLayer).toHaveLength(1);
      expect(window.dataLayer[0]).toMatchObject({
        event: 'filter_apply',
        filter_count: 3,
        topics_added: undefined,
        topics_removed: undefined,
      });
    });

    it('never sends filter values', () => {
      trackFilterApply(
        previous,
        [
          { id: '6', topic: 'recipient', condition: 'contains', query: 'Another Recipient' },
          { id: '7', topic: 'grantNumber', condition: 'is', query: '01HP044444' },
        ],
        filterConfig
      );

      const sent = JSON.stringify(window.dataLayer);
      ['Secret Recipient', 'Another Recipient', '01HP044444', '2021/01/01'].forEach((value) => {
        expect(sent).not.toContain(value);
      });
      expect(window.dataLayer.every((e) => !('query' in e))).toBe(true);
    });

    it('leaves out topics that are not configured', () => {
      const fromUrl = { id: '8', topic: 'Secret Recipient Name', condition: 'is', query: 'x' };

      // removed by clearing it and applying
      trackFilterApply([...previous, fromUrl], previous, filterConfig);
      // added (for example, an Apply with the URL filter still present)
      trackFilterApply(previous, [...previous, fromUrl], filterConfig);

      const sent = JSON.stringify(window.dataLayer);
      expect(sent).not.toContain('Secret Recipient Name');
      expect(window.dataLayer[0]).toMatchObject({ filter_count: 3, topics_removed: undefined });
      expect(window.dataLayer[1]).toMatchObject({ filter_count: 3, topics_added: undefined });
      expect(window.dataLayer).toHaveLength(2);
    });
  });
});
