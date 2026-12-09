import { useEffect } from 'react';
import { trackEvent } from '../utils/analytics';

const USER_DATA_EVENT = 'userData';

export default function useGaUserData(user) {
  useEffect(() => {
    // we need a user to pass user data
    if (!user || !user.homeRegionId || !user.roles) {
      return;
    }

    const roles = user.roles.map((role) => role.fullName);

    trackEvent(USER_DATA_EVENT, {
      region_id: user.homeRegionId,
      user_roles: roles,
    });
  }, [user]);
}
