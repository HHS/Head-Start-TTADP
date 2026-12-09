import { useEffect } from 'react';
import { trackEvent } from '../utils/analytics';

const USER_DATA_EVENT = 'userData';

export default function useGaUserData(user) {
  useEffect(() => {
    // we need a user with valid roles to pass user data; skip the event otherwise
    if (!user?.homeRegionId || !Array.isArray(user.roles)) {
      return;
    }

    if (!user.roles.every((role) => role && typeof role.fullName === 'string')) {
      return;
    }

    const roles = user.roles.map((role) => role.fullName);

    trackEvent(USER_DATA_EVENT, {
      region_id: user.homeRegionId,
      user_roles: roles,
    });
  }, [user]);
}
