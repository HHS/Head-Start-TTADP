import { faUsers } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Alert, Button, Checkbox, Dropdown } from '@trussworks/react-uswds';
import type { RecipientTimelineView } from '@ttahub/common/src/recipientTimeline';
import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Helmet } from 'react-helmet';
import { useHistory, useLocation } from 'react-router-dom';
import Container from '../../../components/Container';
import ContentFromFeedByTag from '../../../components/ContentFromFeedByTag';
import Drawer from '../../../components/Drawer';
import DrawerTriggerButton from '../../../components/DrawerTriggerButton';
import FilterPanel from '../../../components/filter/FilterPanel';
import {
  createInitialTimelineFilters,
  getTimelineFilterConfig,
  getTimelineFilterKey,
} from '../../../components/filter/timelineFilters';
import NoResultsFound from '../../../components/NoResultsFound';
import PrintToPdf from '../../../components/PrintToPDF';
import TimelineCategory from '../../../components/TimelineCategory';
import TimelineEvent from '../../../components/TimelineEvent';
import useFilters from '../../../hooks/useFilters';
import useTimelineNavigation from '../../../hooks/useTimelineNavigation';
import isAdmin, {
  allRegionsUserHasTtaRequestPermissionTo,
  canSeeBehindFeatureFlag,
} from '../../../permissions';
import UserContext from '../../../UserContext';
import { filtersToQueryString } from '../../../utils';
import { RECIPIENT_TTA_REQUEST_FEATURE_FLAG } from './constants';
import './Timeline.css';

const VIEW_LABELS: Record<string, string> = {
  desc: 'All TTA activity by date (most recent first)',
  asc: 'All TTA activity by date (oldest first)',
  monitoring: 'Monitoring related TTA only',
  goals: 'TTA activity by RTTAPA goal',
};

interface TimelineProps {
  recipientId: string;
  regionId: string;
}

interface TimelineContentProps extends TimelineProps {
  focusViewOnMount: boolean;
}

export default function Timeline(props: TimelineProps): React.ReactElement {
  const { pathname, search, state } = useLocation<{
    timelineView?: { mode?: RecipientTimelineView };
  }>();
  const mode = state?.timelineView?.mode || 'chronological';
  const { action } = useHistory();
  const [navigation, setNavigation] = useState({
    pathname,
    search,
    mode,
    version: 0,
    focusView: false,
  });
  if (
    navigation.pathname !== pathname ||
    navigation.search !== search ||
    navigation.mode !== mode
  ) {
    // useFilters reads URL filters on mount. Reinitialize before its effects can overwrite a
    // Back/Forward destination with the previous entry's filters. Normal filter edits stay mounted.
    // View switches also initialize filters from their new, atomically written history entry.
    setNavigation({
      pathname,
      search,
      mode,
      version: navigation.version + (action === 'POP' || navigation.mode !== mode ? 1 : 0),
      // The remount drops focus to the page body. Put it back on View, but not on Back/Forward.
      focusView: action !== 'POP' && navigation.mode !== mode,
    });
  }
  // Filters are saved per recipient, so switching recipients must remount to read the
  // destination's filters instead of writing the previous recipient's under its key.
  return (
    <TimelineContent
      key={`${props.recipientId}-${props.regionId}-${navigation.version}`}
      focusViewOnMount={navigation.focusView}
      {...props}
    />
  );
}

function TimelineContent({
  recipientId,
  regionId,
  focusViewOnMount,
}: TimelineContentProps): React.ReactElement {
  const aboutDrawerRef = useRef<HTMLButtonElement>(null);
  const filterHelpDrawerRef = useRef<HTMLButtonElement>(null);
  const { user } = useContext(UserContext);
  const canViewTtaRequests =
    canSeeBehindFeatureFlag(user, RECIPIENT_TTA_REQUEST_FEATURE_FLAG) &&
    (isAdmin(user) || allRegionsUserHasTtaRequestPermissionTo(user).includes(Number(regionId)));
  const initialFilters = useMemo(() => createInitialTimelineFilters(), []);
  const { filters, onApplyFilters, onRemoveFilter, filterConfig } = useFilters(
    user,
    getTimelineFilterKey(recipientId),
    false,
    initialFilters,
    getTimelineFilterConfig(canViewTtaRequests),
    undefined,
    true
  );

  useEffect(() => {
    if (focusViewOnMount) document.getElementById('timeline-sort')?.focus();
  }, [focusViewOnMount]);

  const supportedFilterTopics = useMemo(
    () => new Set(filterConfig.map(({ id }) => id)),
    [filterConfig]
  );
  const supportedFilters = useMemo(
    () => filters.filter(({ topic }) => supportedFilterTopics.has(topic)),
    [filters, supportedFilterTopics]
  );
  // Matches the URL encoding, so panel filters and filters read back from the URL share a key.
  const filterQuery = useMemo(() => filtersToQueryString(supportedFilters), [supportedFilters]);

  const {
    events,
    categories,
    count,
    error,
    loading,
    hasMore,
    loadMore,
    direction,
    mode,
    excludeMultiRecipientCommunications,
    setView,
    listRef,
    restoring,
  } = useTimelineNavigation(recipientId, regionId, supportedFilters, filterQuery);
  const changeView = (value: string) => {
    const nextMode: RecipientTimelineView =
      value === 'monitoring' || value === 'goals' ? value : 'chronological';
    const changes = {
      mode: nextMode,
      direction: value === 'asc' ? ('asc' as const) : ('desc' as const),
    };
    // The API applies each view's goal category constraint itself, so the Monitoring view adds
    // no filter pill, and a goal category filter chosen by the user persists across views.
    // A mode change keeps the current filters but still starts a new history entry.
    setView(changes, nextMode !== mode ? supportedFilters : undefined);
  };
  const viewValue = mode === 'chronological' ? direction : mode;
  // Applied filters as plain text for the printed summary, worded like the filter pills.
  const printedFilters = useMemo(
    () =>
      supportedFilters.map(({ topic, condition, query }) => {
        const config = filterConfig.find(({ id }) => id === topic);
        const value = config ? config.displayQuery(query) : query;
        return [config?.display ?? topic, condition?.toLowerCase(), value]
          .filter(Boolean)
          .join(' ');
      }),
    [supportedFilters, filterConfig]
  );

  // Printing loads every remaining slice first, so the PDF holds the whole filtered timeline
  // rather than only the events scrolled into view so far.
  const [preparingPrint, setPreparingPrint] = useState(false);
  // A different view or filter set replaces the events, so drop a print request made for the old one.
  const printQueryKey = JSON.stringify([
    filterQuery,
    viewValue,
    excludeMultiRecipientCommunications,
  ]);
  const [printRequestKey, setPrintRequestKey] = useState(printQueryKey);
  if (preparingPrint && printRequestKey !== printQueryKey) {
    setPreparingPrint(false);
  }
  const onPrint = () => {
    if (!hasMore && !loading) {
      window.print();
      return;
    }
    setPrintRequestKey(printQueryKey);
    setPreparingPrint(true);
    // A failed slice waits for a retry, so the print request starts one.
    if (error && !loading) loadMore();
  };
  useEffect(() => {
    if (!preparingPrint || loading) return;
    // Checked before restoring: a failed restore keeps restoring set until a retry succeeds.
    if (error) {
      setPreparingPrint(false);
      return;
    }
    if (restoring) return;
    if (hasMore) {
      loadMore();
      return;
    }
    setPreparingPrint(false);
    window.print();
  }, [preparingPrint, loading, restoring, error, hasMore, loadMore]);

  const groupedEvents = useMemo(
    () =>
      categories
        .map((category) => ({
          category,
          events: events.filter((event) =>
            event.tags.some(({ label }) => label === category.label)
          ),
        }))
        // The API lists every category with events in the filters, so show all of them while more
        // events are still to come. Once everything has loaded, hide any category left empty.
        .filter((group) => hasMore || group.events.length > 0),
    [categories, events, hasMore]
  );
  const [collapsedCategories, setCollapsedCategories] = useState<Set<string>>(() => new Set());
  const allCategoriesCollapsed =
    mode !== 'chronological' &&
    groupedEvents.length > 0 &&
    groupedEvents.every(({ category }) => collapsedCategories.has(category.label));
  // A notification already queued by a disconnected observer must honor the latest state.
  const automaticLoadingPaused = useRef(false);
  automaticLoadingPaused.current = allCategoriesCollapsed;
  const sentinelRef = useRef<HTMLDivElement>(null);
  const supportsIntersectionObserver = typeof window.IntersectionObserver === 'function';

  // Rebuilding the observer on every loading flip is intentional. A fresh observe() fires an
  // initial callback, which chains the next load when a short slice leaves the sentinel in view.
  // Keeping one long lived observer would stall the timeline until the user scrolls.
  useEffect(() => {
    if (
      restoring ||
      loading ||
      error ||
      !hasMore ||
      allCategoriesCollapsed ||
      !sentinelRef.current ||
      !supportsIntersectionObserver
    ) {
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!automaticLoadingPaused.current && entries.some((entry) => entry.isIntersecting)) {
          loadMore();
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [
    restoring,
    loading,
    error,
    hasMore,
    loadMore,
    supportsIntersectionObserver,
    allCategoriesCollapsed,
  ]);

  return (
    <>
      <Helmet>
        <title>TTA Timeline</title>
      </Helmet>
      <div className="maxw-widescreen">
        <div
          className="no-print display-flex flex-wrap flex-align-center flex-gap-1 margin-bottom-2"
          data-testid="timeline-filter-panel"
        >
          <FilterPanel
            filters={supportedFilters}
            onApplyFilters={onApplyFilters}
            onRemoveFilter={onRemoveFilter}
            filterConfig={filterConfig}
            applyButtonAria="Apply filters to the TTA timeline"
            allUserRegions={[]}
            manageRegions={false}
          />
        </div>
        <div className="no-print margin-bottom-3">
          <DrawerTriggerButton drawerTriggerRef={filterHelpDrawerRef} customClass="">
            Get help using filters
          </DrawerTriggerButton>
          <Drawer title="TTA timeline filters" triggerRef={filterHelpDrawerRef}>
            <ContentFromFeedByTag tagName="ttahub-timeline-filters" />
          </Drawer>
        </div>

        <Container
          className="width-full position-relative"
          paddingX={0}
          paddingY={0}
          loading={loading && events.length === 0}
          loadingLabel="Loading TTA timeline"
        >
          <div className="padding-3">
            <div className="display-flex flex-align-center flex-justify flex-gap-2 margin-bottom-2">
              <h2 className="font-sans-lg margin-0">TTA timeline</h2>
              <PrintToPdf
                id="print-timeline"
                className="usa-button--unstyled width-auto margin-right-0"
                disabled={preparingPrint || (restoring && !error)}
                onClick={onPrint}
              />
            </div>
            <dl className="print-only margin-0" data-testid="timeline-print-summary">
              <div className="margin-bottom-1">
                <dt className="display-inline text-bold">View: </dt>
                <dd className="display-inline margin-0">{VIEW_LABELS[viewValue]}</dd>
              </div>
              <div className="margin-bottom-1">
                <dt className="display-inline text-bold">Filters: </dt>
                <dd className="display-inline margin-0">
                  {printedFilters.length > 0 ? printedFilters.join('; ') : 'None'}
                </dd>
              </div>
              {excludeMultiRecipientCommunications && (
                <div className="margin-bottom-1">
                  <dt className="display-inline text-bold">Multi-recipient communications: </dt>
                  <dd className="display-inline margin-0">Hidden</dd>
                </div>
              )}
            </dl>
            <div className="no-print display-flex flex-align-center flex-wrap flex-gap-3">
              <div className="display-flex flex-align-center flex-wrap maxw-full">
                <label className="margin-right-1 text-no-wrap" htmlFor="timeline-sort">
                  View
                </label>
                <Dropdown
                  className="margin-top-0 width-mobile maxw-full"
                  id="timeline-sort"
                  name="timeline-sort"
                  value={viewValue}
                  onChange={(event) => changeView(event.target.value)}
                >
                  <option value="desc">All TTA activity by date (most recent first)</option>
                  <option value="asc">All TTA activity by date (oldest first)</option>
                  <option value="monitoring">Monitoring related TTA only</option>
                  <option value="goals">TTA activity by RTTAPA goal</option>
                </Dropdown>
              </div>
              <div className="display-flex flex-align-center">
                <Checkbox
                  className="ttahub-timeline-checkbox"
                  id="hide-multi-recipient-communications"
                  name="hide-multi-recipient-communications"
                  label={
                    <span className="display-flex flex-align-center">
                      Hide multi-recipient communications
                      <FontAwesomeIcon
                        aria-hidden="true"
                        className="height-2 margin-left-1 width-2"
                        focusable="false"
                        icon={faUsers}
                      />
                    </span>
                  }
                  checked={excludeMultiRecipientCommunications}
                  onChange={(event) =>
                    setView({ excludeMultiRecipientCommunications: event.target.checked })
                  }
                />
              </div>
            </div>
            <div className="no-print margin-top-2">
              <DrawerTriggerButton drawerTriggerRef={aboutDrawerRef} customClass="">
                About this data
              </DrawerTriggerButton>
              <Drawer title="About the TTA timeline" triggerRef={aboutDrawerRef}>
                <ContentFromFeedByTag tagName="ttahub-timeline" />
              </Drawer>
            </div>
          </div>

          <div className="border-top smart-hub-border-base-lighter padding-3 minh-card">
            {error && events.length === 0 && (
              <Alert type="error" role="alert" headingLevel="h3" slim>
                {error}
              </Alert>
            )}
            {!loading && !error && events.length === 0 && <NoResultsFound hideFilterHelp />}
            {events.length > 0 && (
              <p className="usa-sr-only" data-testid="timeline-results">
                {count} timeline {count === 1 ? 'event' : 'events'}
              </p>
            )}
            {events.length > 0 && (
              <ol ref={listRef} className="usa-list--unstyled" aria-label="Timeline events">
                {mode !== 'chronological'
                  ? groupedEvents.map(({ category, events: categoryEvents }) => (
                      <li key={category.label}>
                        <TimelineCategory
                          category={category}
                          events={categoryEvents}
                          awaitingEvents={hasMore}
                          expanded={!collapsedCategories.has(category.label)}
                          onExpandedChange={(expanded) => {
                            setCollapsedCategories((current) => {
                              const next = new Set(current);
                              if (expanded) next.delete(category.label);
                              else next.add(category.label);
                              return next;
                            });
                          }}
                        />
                      </li>
                    ))
                  : events.map((event, index) => (
                      <li
                        key={JSON.stringify([event.source, event.sourceId])}
                        data-timeline-event={JSON.stringify([event.source, event.sourceId])}
                      >
                        <TimelineEvent event={event} isLast={index === events.length - 1} />
                      </li>
                    ))}
              </ol>
            )}
            <div ref={sentinelRef}>
              <p role="status" className="no-print margin-bottom-0">
                {restoring && !error && 'Restoring timeline position…'}
                {!restoring &&
                  preparingPrint &&
                  `Preparing the timeline for printing. ${events.length} of ${count} events loaded.`}
                {!restoring &&
                  !preparingPrint &&
                  loading &&
                  events.length > 0 &&
                  'Loading more events…'}
                {!restoring &&
                  !loading &&
                  !error &&
                  hasMore &&
                  events.length > 0 &&
                  `${events.length} of ${count} events loaded.`}
                {!restoring && !loading && !error && !hasMore && events.length > 0 && (
                  <span className="usa-sr-only">
                    {events.length} {events.length === 1 ? 'event' : 'events'} loaded.
                  </span>
                )}
              </p>
              {/* A failed later slice reports next to Retry, not above the list. */}
              {error && events.length > 0 && (
                <Alert type="error" role="alert" headingLevel="h3" slim>
                  {error}
                </Alert>
              )}
              {/* Infinite scroll replaces "Load more" where supported; retry is always offered. */}
              {!loading && (error || (hasMore && !restoring && !supportsIntersectionObserver)) && (
                <Button type="button" onClick={loadMore} className="no-print margin-top-2">
                  {error ? 'Retry loading events' : 'Load more events'}
                </Button>
              )}
            </div>
          </div>
        </Container>
      </div>
    </>
  );
}
