import { useEffect, useMemo, useRef } from 'react';
import useSessionFiltersAndReflectInUrl from './useSessionFiltersAndReflectInUrl';

/**
 * useSanitizedFilters wraps useSessionFiltersAndReflectInUrl and removes any
 * filter whose topic is not in the allowed set. Invalid filters (for example
 * from an old bookmarked URL or a filter that has since been removed from the
 * config) are stripped from the returned value, the URL and session storage so
 * they never reach the UI or the API.
 *
 * @param {String} key session storage key
 * @param {Object[]} defaultFilters
 * @param {Set<string>|null} validTopics allowed filter topic ids, null skips sanitizing
 * @param {Boolean} replaceInitialUrl
 * @returns {[ Object[], Function ]}
 */
export default function useSanitizedFilters(
  key,
  defaultFilters,
  validTopics,
  replaceInitialUrl = false
) {
  const automaticFilters = useRef(null);
  const [filters, setFilters] = useSessionFiltersAndReflectInUrl(
    key,
    defaultFilters,
    replaceInitialUrl,
    automaticFilters
  );

  const sanitizedFilters = useMemo(() => {
    if (!validTopics || filters.every((f) => validTopics.has(f.topic))) {
      // keep the same reference so consumers don't refetch when nothing was removed
      return filters;
    }
    return filters.filter((f) => validTopics.has(f.topic));
  }, [filters, validTopics]);

  useEffect(() => {
    if (sanitizedFilters !== filters) {
      automaticFilters.current = sanitizedFilters;
      setFilters(sanitizedFilters);
    }
  }, [filters, sanitizedFilters, setFilters]);

  return [sanitizedFilters, setFilters];
}
