import { isEqual } from 'lodash';
import { normalizePath, trackEvent } from '../../utils/analytics';

export const FILTER_EVENTS = {
  MENU_OPEN: 'filter_menu_open',
  APPLY: 'filter_apply',
  TOPIC_USED: 'filter_topic_used',
  CANCEL: 'filter_cancel',
  CLEAR_ALL: 'filter_clear_all',
  PILL_REMOVE: 'filter_pill_remove',
} as const;

type FilterEvent = (typeof FILTER_EVENTS)[keyof typeof FILTER_EVENTS];

// Every parameter any filter event sends. Each push clears the ones it doesn't set.
const FILTER_PARAMS = [
  'filter_page',
  'topic',
  'condition',
  'filter_count',
  'active_filter_count',
  'topics_added',
  'topics_removed',
];

type FilterParams = {
  topic?: string;
  condition?: string;
  filter_count?: number;
  active_filter_count?: number;
  topics_added?: string;
  topics_removed?: string;
};

type Filter = {
  id?: string;
  topic?: string;
  condition?: string;
  query?: unknown;
};

type FilterConfig = {
  id?: string;
};

/**
 * Returns the topic only if it's one of the configured filters. Filters can be restored
 * from the URL, so a topic may be arbitrary text that must not reach analytics.
 */
export const knownTopic = (
  topic: string | undefined,
  filterConfig: FilterConfig[] = []
): string | undefined =>
  topic && filterConfig.some((config) => config.id === topic) ? topic : undefined;

/**
 * Sends a filter event with the current page. Never pass filter values (the query):
 * they can contain recipient names, staff names and grant numbers.
 */
export const trackFilterEvent = (event: FilterEvent, params: FilterParams = {}): void => {
  trackEvent(
    event,
    { filter_page: normalizePath(window.location.pathname), ...params },
    FILTER_PARAMS
  );
};

const toList = (topics: string[]): string | undefined =>
  topics.length ? topics.join(',') : undefined;

/**
 * Sends filter_apply with a summary of what changed, plus filter_topic_used for each filter
 * that was added or changed. The query is compared to detect changes but is never sent.
 * Filters whose topic isn't in filterConfig are left out.
 */
export const trackFilterApply = (
  previous: Filter[],
  next: Filter[],
  filterConfig: FilterConfig[]
): void => {
  // A new row in the menu has no topic until the user picks one, and a filter restored
  // from the URL may have a topic that isn't configured
  const isKnown = (filter: Filter) => knownTopic(filter.topic, filterConfig) !== undefined;
  const before = previous.filter(isKnown);
  const after = next.filter(isKnown);

  const beforeTopics = new Set(before.map((filter) => filter.topic));
  const afterTopics = new Set(after.map((filter) => filter.topic));

  trackFilterEvent(FILTER_EVENTS.APPLY, {
    filter_count: after.length,
    topics_added: toList([...afterTopics].filter((topic) => !beforeTopics.has(topic))),
    topics_removed: toList([...beforeTopics].filter((topic) => !afterTopics.has(topic))),
  });

  after
    .filter((filter) => {
      const original = before.find((f) => f.id === filter.id);
      return (
        !original ||
        original.topic !== filter.topic ||
        original.condition !== filter.condition ||
        !isEqual(original.query, filter.query)
      );
    })
    .forEach((filter) => {
      trackFilterEvent(FILTER_EVENTS.TOPIC_USED, {
        topic: filter.topic,
        condition: filter.condition,
      });
    });
};
