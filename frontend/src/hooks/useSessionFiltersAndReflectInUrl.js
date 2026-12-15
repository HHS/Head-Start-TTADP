import { useEffect, useRef } from 'react';
import useSession from './useSession';
import useUrlFilters from './useUrlFilters';

/**
 * useSessionFiltersAndReflectInUrl takes in an array of default filters
 * and returns a useState like array of a getter and a setter
 * while updating the filters in the session storage and in the URL
 *
 * @param {String} key
 * @param {Object[]} defaultFilters
 * @param {Boolean} replaceInitialUrl
 * @param {Set<string>|null} validTopics optional allowed filter topic ids; syncing or cleaning up
 * filters with any other topic replaces the history entry so Back isn't trapped
 * @returns {[ Object[], Function ]}
 */
export default function useSessionFiltersAndReflectInUrl(
  key,
  defaultFilters,
  replaceInitialUrl = false,
  validTopics = null
) {
  const [initialValue, updateUrl] = useUrlFilters(defaultFilters, key);
  const [filters, setFilters] = useSession(key, initialValue);
  const initialSync = useRef(true);
  const previousFilters = useRef(filters);

  useEffect(() => {
    const isInitialSync = initialSync.current;
    const explicitlyCleared =
      !isInitialSync && previousFilters.current.length > 0 && filters.length === 0;
    const initiallyEmpty = replaceInitialUrl && isInitialSync && filters.length === 0;
    const hasInvalidTopic = (f) => !!validTopics && !validTopics.has(f.topic);
    const replace =
      (replaceInitialUrl && isInitialSync) ||
      filters.some(hasInvalidTopic) ||
      previousFilters.current.some(hasInvalidTopic);
    updateUrl(filters, replace, explicitlyCleared || initiallyEmpty);
    initialSync.current = false;
    previousFilters.current = filters;
  }, [filters, replaceInitialUrl, updateUrl, validTopics]);

  return [filters, setFilters];
}
