import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { trackEvent } from '../utils/analytics';

// It's possible we may want to use a custom event
// but going with page_view for now
export const CONTENT_GROUP_EVENT = 'page_view';

export default function useGaPageView() {
  const location = useLocation();

  useEffect(() => {
    trackEvent(CONTENT_GROUP_EVENT, { content_group: location.pathname });
  }, [location.pathname]);
}
