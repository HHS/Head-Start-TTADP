import { faAnglesLeft, faChevronDown } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import React from 'react';
import { Link, NavLink } from 'react-router-dom';

export interface AdminTool {
  label: string;
  to: string;
  description: string;
  // additional path prefixes that should mark this tool as current
  aliases?: string[];
}

export interface AdminSection {
  heading: string;
  tools: AdminTool[];
}

export const getAdminSections = (showEmailTesting: boolean): AdminSection[] => [
  {
    heading: 'People & access',
    tools: [
      {
        label: 'Users',
        to: '/admin/users',
        description: 'Look up users and manage their roles and permissions.',
      },
      {
        label: 'Feature flags',
        to: '/admin/flags',
        description: 'See which users have each feature flag turned on.',
      },
    ],
  },
  {
    heading: 'Content',
    tools: [
      {
        label: 'Courses',
        to: '/admin/courses',
        description: 'Add, edit and import courses from a CSV file.',
        aliases: ['/admin/course/'],
      },
      {
        label: 'Goals',
        to: '/admin/goals',
        description: 'Create or close goals in bulk.',
      },
      {
        label: 'National centers',
        to: '/admin/national-centers',
        description: 'Manage national centers and their assigned users.',
      },
      {
        label: 'Training Reports',
        to: '/admin/training-reports',
        description: 'Import Training Reports from a CSV file.',
      },
    ],
  },
  {
    heading: 'Communications',
    tools: [
      {
        label: 'Site alerts',
        to: '/admin/site-alerts',
        description: 'Publish banners and maintenance notices shown to all users.',
      },
      {
        label: 'Notification subscriptions',
        to: '/admin/notification-subscriptions',
        description: 'See which users are subscribed to each email notification.',
      },
      ...(showEmailTesting
        ? [
            {
              label: 'Email testing',
              to: '/admin/email-testing',
              description: 'Trigger test emails and digests (non-production only).',
            },
          ]
        : []),
      {
        label: 'Confluence feed preview',
        to: '/admin/feed-preview',
        description: 'Preview how a Confluence RSS feed renders in the app.',
      },
      {
        label: 'Feedback surveys',
        to: '/admin/feedback-surveys',
        description: 'Create and manage page feedback surveys and view responses.',
      },
    ],
  },
  {
    heading: 'System',
    tools: [
      {
        label: 'Diagnostics',
        to: '/admin/diag',
        description: 'Browse request errors and monitoring import data.',
      },
      {
        label: 'Sheets',
        to: '/admin/ss',
        description: 'Browse imported sheets and their contents.',
      },
      {
        label: 'Redis info',
        to: '/admin/redis',
        description: 'Inspect Redis server info and flush the cache.',
      },
    ],
  },
];

const isToolActive =
  (tool: AdminTool) =>
  (_match: unknown, location: { pathname: string }): boolean =>
    [tool.to, ...(tool.aliases || [])].some((path) => location.pathname.startsWith(path));

// tools whose pages need the full content width; the nav starts collapsed on these
const FULL_WIDTH_PATHS = ['/admin/diag', '/admin/ss'];

export const isFullWidthPath = (pathname: string): boolean =>
  FULL_WIDTH_PATHS.some((path) => pathname.startsWith(path));

export const ADMIN_NAV_ID = 'admin-tools-nav';

interface AdminNavToggleProps {
  collapsed: boolean;
  onToggle: () => void;
}

export function AdminNavToggle({ collapsed, onToggle }: AdminNavToggleProps) {
  return (
    <button
      type="button"
      className={`usa-button usa-button--outline display-inline-flex flex-align-center ttahub-admin-toggle ${
        collapsed ? 'ttahub-admin-toggle--collapsed' : ''
      }`}
      aria-expanded={!collapsed}
      aria-controls={ADMIN_NAV_ID}
      onClick={onToggle}
    >
      <FontAwesomeIcon
        icon={faAnglesLeft}
        className="ttahub-admin-toggle__icon margin-right-1"
        aria-hidden="true"
      />
      {collapsed ? 'Show menu' : 'Hide menu'}
    </button>
  );
}

export function AdminSideNav({ sections }: { sections: AdminSection[] }) {
  return (
    <nav
      id={ADMIN_NAV_ID}
      aria-label="Admin tools"
      className="ttahub-admin-nav bg-white radius-md shadow-2 padding-2"
    >
      {sections.map((section, index) => (
        <div key={section.heading} className={index === 0 ? '' : 'margin-top-3'}>
          <h2 className="font-sans-3xs text-uppercase text-base-dark letter-spacing-1 margin-top-0 margin-bottom-1">
            {section.heading}
          </h2>
          <ul className="usa-sidenav">
            {section.tools.map((tool) => (
              <li key={tool.to} className="usa-sidenav__item">
                <NavLink to={tool.to} activeClassName="usa-current" isActive={isToolActive(tool)}>
                  {tool.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function AdminLanding({ sections }: { sections: AdminSection[] }) {
  return (
    <div>
      {sections.map((section) => (
        <details key={section.heading} className="ttahub-admin-section margin-bottom-3" open>
          <summary className="ttahub-admin-section__summary display-flex flex-align-center margin-bottom-2">
            <FontAwesomeIcon
              icon={faChevronDown}
              className="ttahub-admin-section__icon margin-right-1"
              aria-hidden="true"
            />
            <h2 className="margin-0">{section.heading}</h2>
          </summary>
          <ul className="add-list-reset grid-row grid-gap-2">
            {section.tools.map((tool) => (
              <li
                key={tool.to}
                className="grid-col-12 tablet:grid-col-6 desktop-lg:grid-col-4 margin-bottom-2 display-flex"
              >
                <div className="ttahub-admin-tile flex-1 bg-white border-2px border-base-lighter radius-lg padding-3">
                  <h3 className="font-sans-md margin-top-0 margin-bottom-1">
                    <Link to={tool.to}>{tool.label}</Link>
                  </h3>
                  <p className="margin-0">{tool.description}</p>
                </div>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </div>
  );
}
