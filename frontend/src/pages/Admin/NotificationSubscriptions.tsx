import { Checkbox, Label, Select, Tag } from '@trussworks/react-uswds';
import React, { useCallback, useMemo, useState } from 'react';
import { CENTRAL_OFFICE, REGIONS } from '../../Constants';
import JsDropdownMenu from '../../components/DropdownMenu';
import FilterInput from '../../components/filter/FilterInput';
import FilterPanelContainer from '../../components/filter/FilterPanelContainer';
import FilterPills from '../../components/filter/FilterPills';
import FilterSelect from '../../components/filter/FilterSelect';
import WidgetContainer from '../../components/WidgetContainer';
import { getNotificationSubscriptions, getRoles } from '../../fetchers/Admin';
import useFetch from '../../hooks/useFetch';
import { widgetRowsToCsv } from '../../hooks/useWidgetExport';
import { blobToCsvDownload } from '../../utils';
import HorizontalTableWidget from '../../widgets/HorizontalTableWidget';

// Labels match the user-facing wording on Account management > Notifications.
// A notification added there should be added here too.
export const NOTIFICATION_GROUPS: { title: string; items: { id: string; label: string }[] }[] = [
  {
    title: 'Activity Reports',
    items: [
      {
        id: 'WhenReportSubmittedForReview',
        label: 'Someone submits an Activity Report for my approval.',
      },
      {
        id: 'WhenCollaboratorReportSubmittedForReview',
        label: 'Someone submits an Activity Report for approval that I am a collaborator on.',
      },
      {
        id: 'WhenCreatorReportSubmittedForReview',
        label: 'Someone submits an Activity Report for approval that I created.',
      },
      {
        id: 'WhenChangeRequested',
        label:
          'A manager requests changes to an Activity Report that I created, collaborated on, or am assigned to approve.',
      },
      {
        id: 'WhenReportApproval',
        label:
          'A manager approves an Activity Report that I created, collaborated on, or am assigned to approve.',
      },
      {
        id: 'WhenAppointedCollaborator',
        label: "I'm added as a collaborator on an activity report.",
      },
      {
        id: 'WhenRecipientReportApprovedProgramSpecialist',
        label: "One of my recipients' activity reports is available. (Program specialists only)",
      },
    ],
  },
  {
    title: 'Collaboration Reports',
    items: [
      {
        id: 'WhenCollabReportSubmittedForReview',
        label: 'Someone submits a Collaboration Report for my approval.',
      },
      {
        id: 'WhenCollaborationReportSubmittedForReview',
        label: 'A Creator submits a Collaboration Report for approval that I am a Collaborator on.',
      },
      {
        id: 'WhenCollaborationReportCollaboratorSubmitted',
        label: 'A Collaborator submits an Collaboration Report for approval that I created.',
      },
      {
        id: 'WhenCollaborationChangeRequested',
        label:
          'A manager requests changes to a Collaboration report that I created or collaborated on.',
      },
      {
        id: 'WhenCollaborationReportApproved',
        label: 'A manager approves a Collaboration report that I created or collaborated on.',
      },
      {
        id: 'WhenAddedAsCollaborationCollaborator',
        label: "I'm added as a collaborator on a Collaboration report.",
      },
    ],
  },
  {
    title: 'Communication Logs',
    items: [
      {
        id: 'WhenAddedAsTTAStaffCommLog',
        label: "I'm added as TTA staff on a Communication Log.",
      },
      {
        id: 'WhenAddedAsRecipientCommLog',
        label: 'A Communication Log was entered for a recipient in one of “My groups”.',
      },
    ],
  },
  {
    title: 'Training Reports',
    items: [
      {
        id: 'WhenAddedAsPocTrainingReport',
        label: "I'm added as a Regional point of contact on a Training Report.",
      },
      {
        id: 'WhenAddedAsCollaboratorTrainingReport',
        label: "I'm added as a collaborator on a Training Report.",
      },
      {
        id: 'WhenSessionSubmittedCollaboratorTrainingReport',
        label:
          'Someone submits a Training Report session for approval that I am a collaborator on.',
      },
      {
        id: 'WhenSessionReviewRequestedTrainingReport',
        label: 'Someone submits an event session for my review.',
      },
      {
        id: 'WhenSessionChangesRequestedTrainingReport',
        label: 'A manager requests changes to an event session that I created or collaborated on.',
      },
      {
        id: 'WhenEventDetails20DaysCreatorCollaborator',
        label:
          "Event details are not completed within 20 days of the event start date where I'm the Creator or Collaborator.",
      },
      {
        id: 'WhenSessionDetails20DaysCreatorCollaborator',
        label:
          "Session details are not completed within 20 days of the session start date where I'm the Creator or Collaborator.",
      },
      {
        id: 'WhenSessionDetails20DaysPoc',
        label:
          "Session details are not completed within 20 days of the session start date where I'm the Regional point of contact.",
      },
      {
        id: 'WhenNoSessionsCreatorCollaborator',
        label:
          "No sessions have been created within 20 days of the event end date where I'm the Event Creator or Collaborator.",
      },
      {
        id: 'WhenEventNotCompleted',
        label: 'Event creator has not completed event within 20 days of event end date.',
      },
      // Not shown on the user's notification preferences page
      {
        id: 'WhenEventImportedTrainingReport',
        label: 'A Training Report event is imported. (Not user-configurable)',
      },
      {
        id: 'WhenNoSessionsPoc',
        label:
          "No sessions have been created within 20 days of the event end date where I'm the Regional point of contact. (Not user-configurable)",
      },
    ],
  },
  {
    title: 'System related',
    items: [
      { id: 'WhenPlannedOutage', label: 'Planned system outage alerts.' },
      { id: 'WhenUnplannedOutage', label: 'Unplanned system outage alerts.' },
    ],
  },
  {
    title: 'Other',
    items: [
      {
        id: 'WhenMonitoringDetailsAdded',
        label:
          "A new monitoring report is added for recipients in my region where I'm the TTAC or Manager.",
      },
      { id: 'WhenAddedAsCoOwner', label: "I'm added as a Co-owner of a “My group”." },
      { id: 'WhenSharedMyGroup', label: 'Someone shares their “My group” with me.' },
    ],
  },
];

const EMAIL_FREQUENCY_LABELS: Record<string, string> = {
  never: 'Off',
  immediately: 'Immediately',
  today: 'Daily digest',
  'this week': 'Weekly digest',
  'this month': 'Monthly digest',
};

type Subscriber = {
  id: number;
  name: string;
  email: string;
  homeRegionId: number | null;
  roles: string[];
  emailFrequency: string | null;
  emailIsDefault: boolean;
  inApp: boolean | null;
  inAppIsDefault: boolean;
};

type SubscriptionsResponse = {
  notification: string;
  hasEmail: boolean;
  hasInApp: boolean;
  count: number;
  users: Subscriber[];
};

const EMPTY: SubscriptionsResponse = {
  notification: '',
  hasEmail: false,
  hasInApp: false,
  count: 0,
  users: [],
};

const DEFAULT_TAG = (
  <Tag className="bg-base-lighter text-ink text-no-uppercase margin-left-0">Default</Tag>
);

const TABLE_HEADERS = ['Email address', 'Home region', 'Roles', 'Email', 'In-app'];

const regionLabel = (region: string | number) =>
  Number(region) === CENTRAL_OFFICE ? 'Central Office' : `Region ${region}`;
const REGION_OPTIONS = [...REGIONS, CENTRAL_OFFICE].map((r) => ({
  value: String(r),
  label: regionLabel(r),
}));

const EMAIL_OPTIONS = Object.entries(EMAIL_FREQUENCY_LABELS).map(([value, label]) => ({
  value,
  label,
}));

const IN_APP_LABELS: Record<string, string> = { true: 'On', false: 'Off' };

const NOTIFICATION_ID = 'notification-subscriptions-notification';
const REGION_ID = 'notification-subscriptions-region';
const ROLE_ID = 'notification-subscriptions-role';
const EMAIL_ID = 'notification-subscriptions-email';
const IN_APP_ID = 'notification-subscriptions-in-app';
const NAME_ID = 'notification-subscriptions-name';

// DropdownMenu is JS; its inferred prop types require every optional prop
const DropdownMenu = JsDropdownMenu as unknown as React.FC<{
  children: React.ReactNode;
  buttonText: string;
  buttonAriaLabel: string;
  onApply: () => boolean;
  applyButtonAria: string;
  showCancel: boolean;
  onCancel: () => void;
  onOpen: () => void;
  cancelAriaLabel: string;
  className: string;
  canBlur: () => boolean;
}>;

const NOTIFICATION_LABELS: Record<string, string> = Object.fromEntries(
  NOTIFICATION_GROUPS.flatMap((group) => group.items.map((item) => [item.id, item.label]))
);

type Role = { id: number; fullName: string; deletedAt: string | null };
type Option = { value: string; label: string };

type Filters = {
  notification: string;
  regions: string[];
  // role ids
  roles: string[];
  // effective email frequencies to match (any of)
  emailFrequencies: string[];
  // '' for any, otherwise 'true' or 'false'
  inApp: string;
  name: string;
  changedOnly: boolean;
};

const PER_PAGE = 10;

// table rows for a response; isDefault marks values the user never changed
const toRows = ({ users, hasEmail, hasInApp }: SubscriptionsResponse) =>
  users.map((user) => {
    const emailValue =
      hasEmail && user.emailFrequency !== null
        ? EMAIL_FREQUENCY_LABELS[user.emailFrequency] || user.emailFrequency
        : null;
    const inAppValue = hasInApp && user.inApp !== null ? (user.inApp ? 'On' : 'Off') : null;
    return {
      id: user.id,
      heading: user.name,
      data: [
        { title: 'Email address', value: user.email, isDefault: false },
        {
          title: 'Home region',
          value: user.homeRegionId ? String(user.homeRegionId) : null,
          isDefault: false,
        },
        {
          title: 'Roles',
          value: user.roles?.length ? user.roles.join(', ') : null,
          isDefault: false,
        },
        { title: 'Email', value: emailValue, isDefault: !!emailValue && user.emailIsDefault },
        { title: 'In-app', value: inAppValue, isDefault: !!inAppValue && user.inAppIsDefault },
      ],
    };
  });

type PillFilter = { id: keyof Filters; topic: string; condition: string; query: string };

// display config for FilterPills; the notification has no pill since it is required and is
// already the table title
const PILL_CONFIG = [
  { id: 'regions', display: 'Home region', displayQuery: (q: string) => q },
  { id: 'roles', display: 'Role', displayQuery: (q: string) => q },
  { id: 'emailFrequencies', display: 'Email', displayQuery: (q: string) => q },
  { id: 'inApp', display: 'In-app', displayQuery: (q: string) => q },
  { id: 'name', display: 'User', displayQuery: (q: string) => q },
  { id: 'changedOnly', display: 'Settings', displayQuery: (q: string) => q },
];

const toPills = (
  { regions, roles, emailFrequencies, inApp, name, changedOnly }: Filters,
  roleOptions: Option[]
): PillFilter[] => [
  ...(regions.length
    ? [
        {
          id: 'regions' as const,
          topic: 'regions',
          condition: 'is',
          query: [...regions]
            .sort((a, b) => Number(a) - Number(b))
            .map(regionLabel)
            .join(', '),
        },
      ]
    : []),
  ...(roles.length
    ? [
        {
          id: 'roles' as const,
          topic: 'roles',
          condition: 'is',
          // in the order the options are listed
          query: roleOptions
            .filter((o) => roles.includes(o.value))
            .map((o) => o.label)
            .join(', '),
        },
      ]
    : []),
  ...(emailFrequencies.length
    ? [
        {
          id: 'emailFrequencies' as const,
          topic: 'emailFrequencies',
          condition: 'is',
          // in the order the options are listed
          query: EMAIL_OPTIONS.filter((o) => emailFrequencies.includes(o.value))
            .map((o) => o.label)
            .join(', '),
        },
      ]
    : []),
  ...(inApp
    ? [{ id: 'inApp' as const, topic: 'inApp', condition: 'is', query: IN_APP_LABELS[inApp] }]
    : []),
  ...(name ? [{ id: 'name' as const, topic: 'name', condition: 'contains', query: name }] : []),
  ...(changedOnly
    ? [
        {
          id: 'changedOnly' as const,
          topic: 'changedOnly',
          condition: 'are',
          query: 'Changed from default',
        },
      ]
    : []),
];

const CLEARED: Pick<
  Filters,
  'regions' | 'roles' | 'emailFrequencies' | 'inApp' | 'name' | 'changedOnly'
> = {
  regions: [],
  roles: [],
  emailFrequencies: [],
  inApp: '',
  name: '',
  changedOnly: false,
};

const INITIAL_FILTERS: Filters = {
  notification: NOTIFICATION_GROUPS[0].items[0].id,
  regions: [],
  roles: [],
  emailFrequencies: [],
  inApp: '',
  name: '',
  changedOnly: true,
};

export default function NotificationSubscriptions() {
  // filters drive the request; draft holds edits in the panel until "Apply"
  const [filters, setFilters] = useState<Filters>(INITIAL_FILTERS);
  const [draft, setDraft] = useState<Filters>(INITIAL_FILTERS);
  const [activePage, setActivePage] = useState(1);

  const { notification, regions, roles, emailFrequencies, inApp, name, changedOnly } = filters;

  const { data: allRoles, error: rolesError } = useFetch(
    [],
    getRoles,
    [],
    'There was an error loading roles.'
  ) as { data: Role[]; error: string };

  const roleOptions = useMemo(
    () =>
      allRoles
        .filter((role) => !role.deletedAt)
        .map((role) => ({ value: String(role.id), label: role.fullName })),
    [allRoles]
  );

  const offset = (activePage - 1) * PER_PAGE;

  const { data, error, loading } = useFetch(
    EMPTY,
    () =>
      getNotificationSubscriptions(notification, {
        regions,
        roles,
        emailFrequencies,
        inApp,
        name,
        changedOnly,
        offset,
        limit: PER_PAGE,
      }),
    [notification, regions, roles, emailFrequencies, inApp, name, changedOnly, offset],
    'There was an error loading notification subscriptions.'
  ) as { data: SubscriptionsResponse; error: string; loading: boolean };

  const { count } = data;

  const onApply = () => {
    setFilters({ ...draft, name: draft.name.trim() });
    setActivePage(1);
    return true;
  };

  const resetDraft = () => setDraft(filters);

  const onRemovePill = (id: keyof typeof CLEARED) => {
    const next = { ...filters, [id]: CLEARED[id] };
    setFilters(next);
    setDraft(next);
    setActivePage(1);
  };

  const pills = toPills(filters, roleOptions);

  const rows = useMemo(
    () =>
      toRows(data).map((row) => ({
        ...row,
        data: row.data.map((cell) => ({
          title: cell.title,
          value: cell.value,
          suffixContent: cell.isDefault ? DEFAULT_TAG : null,
        })),
      })),
    [data]
  );

  const [exportError, setExportError] = useState('');
  const exportTable = useCallback(async () => {
    setExportError('');
    try {
      const all: SubscriptionsResponse = await getNotificationSubscriptions(notification, {
        regions,
        roles,
        emailFrequencies,
        inApp,
        name,
        changedOnly,
        all: true,
      });
      const exportRows = toRows(all).map((row) => ({
        ...row,
        data: row.data.map((cell) => ({
          value: cell.isDefault ? `${cell.value} (default)` : cell.value,
        })),
      }));
      const csv = widgetRowsToCsv(exportRows, TABLE_HEADERS, 'Name');
      blobToCsvDownload(
        new Blob([csv], { type: 'text/csv' }),
        `notification-subscriptions-${notification}.csv`
      );
    } catch {
      setExportError('There was an error exporting notification subscriptions.');
    }
  }, [notification, regions, roles, emailFrequencies, inApp, name, changedOnly]);

  const menuItems = useMemo(
    () => (count > 0 ? [{ label: 'Export table', onClick: exportTable }] : []),
    [count, exportTable]
  );

  const appliedCount = pills.length;
  const countText = `${count} ${count === 1 ? 'user' : 'users'}`;

  return (
    <div>
      <h2>Notification subscriptions</h2>
      <FilterPanelContainer>
        <DropdownMenu
          buttonText={`Filters${appliedCount ? ` (${appliedCount})` : ''}`}
          buttonAriaLabel={`open filters for this page${appliedCount ? ` , ${appliedCount} currently applied` : ''}`}
          onApply={onApply}
          applyButtonAria="apply filters for notification subscriptions"
          showCancel
          onCancel={resetDraft}
          onOpen={resetDraft}
          cancelAriaLabel="discard changes and close filter menu"
          className="ttahub-filter-menu"
          // react-select moves focus around inside the panel; don't close on blur
          canBlur={() => false}
        >
          <div className="padding-x-3 padding-y-2 width-mobile-lg maxw-full" data-testid="filters">
            <p className="margin-top-0 margin-bottom-2">
              <strong>Show results for the following filters.</strong>
            </p>
            <Label htmlFor={NOTIFICATION_ID} className="margin-top-0">
              Notification
            </Label>
            <Select
              id={NOTIFICATION_ID}
              name="notification"
              className="maxw-full"
              value={draft.notification}
              onChange={(e) => setDraft({ ...draft, notification: e.target.value })}
            >
              {NOTIFICATION_GROUPS.map((group) => (
                <optgroup key={group.title} label={group.title}>
                  {group.items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
            <Label htmlFor={REGION_ID}>Home region</Label>
            <FilterSelect
              inputId={REGION_ID}
              labelText="Home region"
              options={REGION_OPTIONS}
              selectedValues={draft.regions}
              onApply={(value: string[]) => setDraft({ ...draft, regions: value })}
              mapByValue
            />
            <Label htmlFor={ROLE_ID}>Role</Label>
            <FilterSelect
              inputId={ROLE_ID}
              labelText="Role"
              options={roleOptions}
              selectedValues={draft.roles}
              onApply={(value: string[]) => setDraft({ ...draft, roles: value })}
              mapByValue
            />
            <Label htmlFor={EMAIL_ID}>Email</Label>
            <FilterSelect
              inputId={EMAIL_ID}
              labelText="Email"
              options={EMAIL_OPTIONS}
              selectedValues={draft.emailFrequencies}
              onApply={(value: string[]) => setDraft({ ...draft, emailFrequencies: value })}
              mapByValue
            />
            <Label htmlFor={IN_APP_ID}>In-app</Label>
            <Select
              id={IN_APP_ID}
              name="inApp"
              className="maxw-full"
              value={draft.inApp}
              onChange={(e) => setDraft({ ...draft, inApp: e.target.value })}
            >
              <option value="">Any</option>
              <option value="true">On</option>
              <option value="false">Off</option>
            </Select>
            {/* FilterInput renders its own screen reader label */}
            <span className="usa-label" aria-hidden="true">
              User
            </span>
            <FilterInput
              inputId={NAME_ID}
              label="User name, email or HSES username"
              query={draft.name}
              onApply={(value: string) => setDraft({ ...draft, name: value })}
            />
            <Checkbox
              id="notification-subscriptions-changed-only"
              name="changedOnly"
              label="Only show settings changed from the default"
              className="margin-top-3"
              checked={draft.changedOnly}
              onChange={(e) => setDraft({ ...draft, changedOnly: e.target.checked })}
            />
          </div>
        </DropdownMenu>
        <FilterPills filters={pills} filterConfig={PILL_CONFIG} onRemoveFilter={onRemovePill} />
      </FilterPanelContainer>

      <WidgetContainer
        title={NOTIFICATION_LABELS[notification]}
        subtitle={
          <p role="status" className="margin-top-1 margin-bottom-3">
            {loading ? 'Loading...' : countText}
          </p>
        }
        loading={loading}
        error={error || exportError || rolesError || null}
        titleMargin={{ bottom: 1 }}
        // the Actions menu is absolutely positioned; reserve room so long titles don't run under it
        titleGroupClassNames={`padding-left-3 ${menuItems.length ? 'padding-right-15' : 'padding-right-3'} padding-top-3 position-relative desktop:display-flex flex-justify flex-align-center flex-gap-2`}
        menuItems={menuItems}
        showPagingBottom={count > 0}
        currentPage={activePage}
        totalCount={count}
        offset={offset}
        perPage={PER_PAGE}
        handlePageChange={setActivePage}
      >
        {!loading && !error && (
          <HorizontalTableWidget
            caption="Users signed up for the selected notification"
            headers={TABLE_HEADERS}
            data={rows}
            firstHeading="Name"
            showTotalColumn={false}
            stickyLastColumn={false}
            showDashForNullValue
            hideFirstColumnBorder
          />
        )}
      </WidgetContainer>
    </div>
  );
}
