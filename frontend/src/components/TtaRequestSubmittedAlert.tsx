import { Alert } from '@trussworks/react-uswds';
import { TTA_REQUEST_STATUSES } from '@ttahub/common';
import React, { useEffect, useState } from 'react';
import { Link, useHistory, useLocation } from 'react-router-dom';
import { ttaRequestViewPath } from '../pages/TtaRequestForm/constants';

/** the message the submitting form leaves in the location, shaped as LandingMessage's is */
export interface TtaRequestSubmittedMessage {
  reportId: number;
  displayId: string;
  /** when it was submitted, already formatted, e.g. "06/23/2026 at 11:00 am EDT" */
  time: string;
  status: string;
  /** the COR sent the request back to its reviewer, which leaves it submitted again */
  sentBackToReviewer?: boolean;
}

interface LocationState {
  message?: TtaRequestSubmittedMessage | null;
}

interface TtaRequestSubmittedAlertProps {
  /** the list the alert is shown on, so the request opens under it */
  requestRoot?: string;
}

/**
 * Says a TTA request was submitted, sent back to its creator or reviewer for changes, sent on
 * to the approving COR, approved, or declined, on the page the form, review or approval returned the
 * user to. They put the message in the location's state; it is
 * taken from there once, so it doesn't show again on a refresh or on coming back to the page.
 */
export default function TtaRequestSubmittedAlert({
  requestRoot,
}: TtaRequestSubmittedAlertProps): React.ReactElement | null {
  const location = useLocation<LocationState>();
  const history = useHistory();
  const [message] = useState(location.state?.message ?? null);

  useEffect(() => {
    if (location.state?.message) {
      // keep whatever else is in the state; the recipient record reads its own flag from it
      const { message: _message, ...restState } = location.state;
      history.replace({ ...location, state: restState });
    }
  }, [history, location]);

  if (!message?.reportId) {
    return null;
  }

  const link = (
    <Link to={ttaRequestViewPath(message.reportId, requestRoot)}>{message.displayId}</Link>
  );

  return (
    <Alert type="success" headingLevel="h2" slim role="alert" className="margin-bottom-3">
      {message.status === TTA_REQUEST_STATUSES.NEEDS_ACTION && (
        <>
          You sent request {link} back to its creator for changes on {message.time}.
        </>
      )}
      {message.status === TTA_REQUEST_STATUSES.AWAITING_APPROVAL && (
        <>
          You sent request {link} to the COR for approval on {message.time}.
        </>
      )}
      {message.status === TTA_REQUEST_STATUSES.SUBMITTED && message.sentBackToReviewer && (
        <>
          You sent request {link} back to its reviewer for changes on {message.time}.
        </>
      )}
      {message.status === TTA_REQUEST_STATUSES.SUBMITTED && !message.sentBackToReviewer && (
        <>
          You submitted request {link} on {message.time}.
        </>
      )}
      {message.status === TTA_REQUEST_STATUSES.APPROVED && (
        <>
          You approved request {link} on {message.time}.
        </>
      )}
      {message.status === TTA_REQUEST_STATUSES.DECLINED && (
        <>
          You declined request {link} on {message.time}.
        </>
      )}
    </Alert>
  );
}
