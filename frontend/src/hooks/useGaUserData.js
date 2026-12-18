import { useEffect } from 'react';
import pushToDataLayer from '../utils/dataLayer';

const USER_DATA_EVENT = 'userData';

export default function useGaUserData(user) {
  useEffect(() => {
    try {
      // we need a user to pass user data
      if (!user || !user.homeRegionId || !user.roles) {
        return;
      }

      const roles = user.roles.map((role) => role.fullName);

      pushToDataLayer({
        event: USER_DATA_EVENT,
        region_id: user.homeRegionId,
        user_roles: roles,
      });
    } catch (err) {
      // eslint-disable-next-line no-console
      console.log('Error sending user data to Google Analytics', err);
    }
  }, [user]);
}
