import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SCOPE_IDS } from '@ttahub/common';
import { createMemoryHistory } from 'history';
import { Router } from 'react-router';
import { mockDocumentProperty, mockWindowProperty } from '../../testHelpers';
import UserContext from '../../UserContext';
import HeaderUserMenu from '../HeaderUserMenu';

jest.mock('../../fetchers/notifications', () => ({
  fetchNotificationsCount: jest.fn().mockResolvedValue({ count: 0, rows: [] }),
}));

describe('HeaderUserMenu', () => {
  const adminUser = {
    id: 1,
    name: 'harry potter',
    roles: [],
    permissions: [{ regionId: 1, scopeId: SCOPE_IDS.ADMIN }],
  };
  const hydratedUser = {
    id: 1,
    name: 'harry potter',
    permissions: [],
    roles: [],
  };

  const renderHeaderUserMenu = async (user = hydratedUser) => {
    const history = createMemoryHistory();

    await act(async () => {
      render(
        <Router history={history}>
          <UserContext.Provider value={{ user }}>
            <HeaderUserMenu
              areThereUnreadWhatsNewNotifications={false}
              setAreThereUnreadWhatsNewNotifications={jest.fn()}
            />
          </UserContext.Provider>
        </Router>
      );
    });

    return history;
  };

  const openMenu = async (user = hydratedUser) => {
    const history = await renderHeaderUserMenu(user);
    await act(async () => userEvent.click(screen.getByTestId('header-avatar')));
    return history;
  };

  mockDocumentProperty('documentElement', {
    scrollTo: jest.fn(),
  });

  describe('when authenticated', () => {
    describe('as non-admin user', () => {
      beforeEach(async () => openMenu());

      it('displays the logout button', async () => {
        const logoutLink = screen.getByRole('link', { name: 'Log out' });
        expect(logoutLink).toBeVisible();
      });
    });

    describe('as admin user', () => {
      beforeEach(async () => openMenu(adminUser));

      it('displays the admin button', async () => {
        const adminLink = screen.getByRole('link', { name: 'Admin' });
        expect(adminLink).toBeVisible();
      });

      describe('as admin user doing an impersonation', () => {
        const setItem = jest.fn();
        const getItem = jest.fn(() => true);
        const removeItem = jest.fn();

        mockWindowProperty('sessionStorage', {
          setItem,
          getItem,
          removeItem,
        });

        beforeEach(() => {
          removeItem.mockClear();
        });

        afterAll(() => jest.restoreAllMocks());

        it('displays the admin button', async () => {
          const btn = await screen.findByRole('button', { name: /stop impersonating/i });
          expect(btn).toBeVisible();
          userEvent.click(btn);
          expect(removeItem).toHaveBeenCalled();
        });
      });
    });

    describe('when navigating', () => {
      it('closes', async () => {
        const history = await openMenu(adminUser);
        const adminLink = screen.getByRole('link', { name: 'Admin' });
        expect(adminLink).toBeVisible();
        await act(async () => fireEvent.click(adminLink));
        expect(history.location.pathname).toBe('/admin');
        expect(screen.queryByRole('link', { name: 'Admin' })).toBeNull();
      });
    });

    describe('logout button', () => {
      beforeEach(async () => openMenu());

      it('points to the RP-initiated logout endpoint', () => {
        const logoutLink = screen.getByRole('link', { name: /log out/i });
        expect(logoutLink).toHaveAttribute('href', '/api/logout-oidc');

        expect(logoutLink).toHaveAttribute('rel', expect.stringContaining('noopener'));
        // The referrer tells the server which page to return to after the next login.
        expect(logoutLink.getAttribute('rel')).not.toContain('noreferrer');
        expect(logoutLink).not.toHaveAttribute('data-router-link');
      });
    });
  });

  describe('notifications menu item', () => {
    it('shows the Notifications link to a user without the actionable_notifications flag', async () => {
      await openMenu(hydratedUser);
      expect(screen.getByRole('link', { name: /^notifications$/i })).toBeVisible();
    });

    it('shows the Notifications link when the user has the actionable_notifications flag', async () => {
      const flaggedUser = { ...hydratedUser, flags: ['actionable_notifications'] };
      await openMenu(flaggedUser);
      expect(screen.getByRole('link', { name: /^notifications$/i })).toBeVisible();
      expect(screen.getByRole('link', { name: /^notification center$/i })).toBeVisible();
    });

    it('shows the Notifications link to an admin user', async () => {
      await openMenu(adminUser);
      expect(screen.getByRole('link', { name: /^notifications$/i })).toBeVisible();
      expect(screen.getByRole('link', { name: /^notification center$/i })).toBeVisible();
    });
  });

  describe('when unauthenticated', () => {
    beforeEach(async () => {
      await renderHeaderUserMenu(null);
    });

    it("doesn't show the user menu", async () => {
      expect(screen.queryByTestId('header-avatar')).toBeNull();
    });
  });
});
