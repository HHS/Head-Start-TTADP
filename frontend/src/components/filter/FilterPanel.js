import { isArray } from 'lodash';
import PropTypes from 'prop-types';
import React, { useEffect, useState } from 'react';
import useSubFilters from '../../hooks/useSubFilters';
import FilterMenu from './FilterMenu';
import FilterPills from './FilterPills';
import { FILTER_EVENTS, knownTopic, trackFilterEvent } from './filterAnalytics';
import { filterConfigProp, filterProp } from './props';

const REGION = 'region';

const determineRegionalFilters = (filters, allUserRegions) => {
  const passedRegionFilters = filters
    .filter((f) => f.topic === REGION)
    .flatMap((r) => {
      const values = isArray(r.query) ? r.query : [r.query];
      return values.map((v) => parseInt(v, 10));
    });

  const containsAllRegions = allUserRegions.every((region) => passedRegionFilters.includes(region));
  return containsAllRegions ? filters.filter((f) => f.topic !== REGION) : filters;
};

export default function FilterPanel({
  onRemoveFilter,
  filters,
  filterConfig,
  onApplyFilters,
  applyButtonAria,
  allUserRegions,
  manageRegions,
  allowedSubfilters,
}) {
  // eslint-disable-next-line max-len
  const [filtersToShow, setFiltersToShow] = useState(
    determineRegionalFilters(filters, allUserRegions)
  );
  const { subFilters, filteredFilterConfig } = useSubFilters(
    filtersToShow,
    filterConfig,
    allowedSubfilters
  );

  useEffect(() => {
    // Hide or Show Region Filters.
    setFiltersToShow(determineRegionalFilters(filters, allUserRegions));
  }, [filters, allUserRegions]);

  const onApply = (items) => {
    // Check for region filters.
    const regionFilters = items.filter((f) => f.topic === 'region');
    onApplyFilters(items, regionFilters.length === 0 && manageRegions);
  };

  const onRemoveFilterPill = (id) => {
    // Check if pill being removed is a region filter.
    const pillToRemove = filters.find((f) => f.id === id);
    trackFilterEvent(FILTER_EVENTS.PILL_REMOVE, {
      topic: knownTopic(pillToRemove?.topic, filterConfig),
    });

    const isRegionFilter = pillToRemove && pillToRemove.topic === 'region';

    if (isRegionFilter) {
      // Check if we removed the last region filter.
      const otherRegions = filters.filter((f) => f.id !== id && f.topic === 'region');
      onRemoveFilter(id, otherRegions.length === 0);
    } else {
      onRemoveFilter(id, false);
    }
  };

  return (
    <>
      <FilterMenu
        filters={subFilters}
        onApplyFilters={onApply}
        applyButtonAria={applyButtonAria}
        filterConfig={filteredFilterConfig}
      />
      <FilterPills
        filterConfig={filteredFilterConfig}
        filters={subFilters}
        onRemoveFilter={onRemoveFilterPill}
      />
    </>
  );
}

FilterPanel.propTypes = {
  filters: PropTypes.arrayOf(filterProp).isRequired,
  onApplyFilters: PropTypes.func.isRequired,
  onRemoveFilter: PropTypes.func.isRequired,
  applyButtonAria: PropTypes.string.isRequired,
  filterConfig: PropTypes.arrayOf(filterConfigProp).isRequired,
  allUserRegions: PropTypes.arrayOf(PropTypes.number).isRequired,
  manageRegions: PropTypes.bool,
  allowedSubfilters: PropTypes.arrayOf(PropTypes.string),
};

FilterPanel.defaultProps = {
  manageRegions: true,
  allowedSubfilters: [],
};
