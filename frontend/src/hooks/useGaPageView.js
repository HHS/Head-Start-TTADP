import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import pushToDataLayer from '../utils/dataLayer';

// It's possible we may want to use a custom event
// but going with page_view for now
export const CONTENT_GROUP_EVENT = 'page_view';

export default function useGaPageView() {
  const location = useLocation();

  useEffect(() => {
    try {
      pushToDataLayer({
        event: CONTENT_GROUP_EVENT,
        content_group: location.pathname,
      });
    } catch (err) {
      // eslint-disable-next-line no-console
      console.log('Error sending page view to Google Analytics', err);
    }
  }, [location.pathname]);
}
