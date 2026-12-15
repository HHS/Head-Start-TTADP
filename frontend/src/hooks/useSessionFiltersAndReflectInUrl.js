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
 * @param {{ current: Object[]|null }|null} automaticFilters optional ref to a filters array that
 * was set by code rather than the user; it replaces the history entry so Back isn't trapped
 * @returns {[ Object[], Function ]}
 */
export default function useSessionFiltersAndReflectInUrl(
  key,
  defaultFilters,
  replaceInitialUrl = false,
  automaticFilters = null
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
    const replace = (replaceInitialUrl && isInitialSync) || automaticFilters?.current === filters;
    updateUrl(filters, replace, explicitlyCleared || initiallyEmpty);
    initialSync.current = false;
    previousFilters.current = filters;
  }, [automaticFilters, filters, replaceInitialUrl, updateUrl]);

  return [filters, setFilters];
}
