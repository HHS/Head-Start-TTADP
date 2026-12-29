import {
  TTA_REQUEST_NOTE_ACTIONS,
  TTA_REQUEST_REVIEW_STATUSES,
  TTA_REQUEST_STATUSES,
  TTA_REQUEST_STEPS,
} from '@ttahub/common';
import moment from 'moment';
import React, { useCallback, useContext } from 'react';
import { Helmet } from 'react-helmet';
import { Redirect, useParams } from 'react-router-dom';
import { DATE_DISPLAY_FORMAT } from '../../Constants';
import ApprovedReportSpecialButtons from '../../components/ApprovedReportSpecialButtons';
import BackLink from '../../components/BackLink';
import Container from '../../components/Container';
import TtaRequestNotesSummary from '../../components/TtaRequestNotesSummary';
import { toNotesSummary } from '../../components/TtaRequestNotesSummary/notes';
import { getTtaRequest } from '../../fetchers/ttaRequests';
import useFetch from '../../hooks/useFetch';
import { canApproveTtaRequest } from '../../permissions';
import UserContext from '../../UserContext';
import TtaRequestFormHeading from '../TtaRequestForm/TtaRequestFormHeading';
import type { TtaRequestResponse } from '../TtaRequestForm/types';
import TtaRequestApproval from './TtaRequestApproval';
import TtaRequestAssignmentSummary from './TtaRequestAssignmentSummary';
import TtaRequestDetails from './TtaRequestDetails';
import TtaRequestReview from './TtaRequestReview';
// the read-only view is laid out as the activity report's is
import '../ApprovedActivityReport/index.scss';

const formatDate = (date: string | null | undefined) =>
  date ? moment(date).format(DATE_DISPLAY_FORMAT) : '';

interface ViewTtaRequestProps {
  /** the list the request was opened from, all regions' or a recipient's */
  backLinkTo?: string;
}

/**
 * A submitted TTA request, read only, with every note left on it. The reviewer reviews it
 * here once it has been submitted to them: they can edit its details in place, assign staff
 * to it, and send it back to its creator, on to a COR for approval, or decline it. A primary or
 * backup COR in its region then approves it, which creates its goals, sends it back to the
 * reviewer, or declines it.
 */
export default function ViewTtaRequest({
  backLinkTo = '/tta-requests',
}: ViewTtaRequestProps): React.ReactElement | null {
  const { ttaRequestId } = useParams<{ ttaRequestId: string }>();
  const { user } = useContext(UserContext);

  const fetchTtaRequest = useCallback(
    (): Promise<TtaRequestResponse> => getTtaRequest(Number(ttaRequestId)),
    [ttaRequestId]
  );
  const {
    data: ttaRequest,
    error,
    statusCode,
  } = useFetch(null, fetchTtaRequest, [ttaRequestId], undefined, true) as {
    data: TtaRequestResponse | null;
    error: string;
    statusCode: number | null;
  };

  // useFetch sets the error a render before the status code, so wait for both
  if (error) {
    return statusCode ? <Redirect to={`/something-went-wrong/${statusCode}`} /> : null;
  }

  if (!ttaRequest) {
    return null;
  }

  const { displayId } = ttaRequest;
  const canReview =
    ttaRequest.status === TTA_REQUEST_STATUSES.SUBMITTED &&
    !!user &&
    ttaRequest.reviewer?.id === user.id;
  const canApprove = canApproveTtaRequest(user, ttaRequest);
  const notesSummary = <TtaRequestNotesSummary notes={toNotesSummary(ttaRequest.notes)} />;

  // the reviewer or COR is mid-review, so there is nothing finished to share or print yet
  if (canReview || canApprove) {
    return (
      <div className="maxw-widescreen">
        <Helmet>
          <title>TTA Request {displayId}</title>
        </Helmet>
        <TtaRequestFormHeading backLinkTo={backLinkTo} />
        <Container className="width-tablet" paddingX={3} paddingY={3}>
          {canReview ? (
            <TtaRequestReview ttaRequest={ttaRequest} backLinkTo={backLinkTo}>
              {notesSummary}
            </TtaRequestReview>
          ) : (
            <TtaRequestApproval ttaRequest={ttaRequest} backLinkTo={backLinkTo}>
              {notesSummary}
            </TtaRequestApproval>
          )}
        </Container>
      </div>
    );
  }

  // it is only finished, and so worth sharing or printing, once its COR has approved it or it
  // has been declined
  const approver = ttaRequest.approvers?.[0];
  const isApproved = approver?.status === TTA_REQUEST_REVIEW_STATUSES.APPROVED;
  const isDeclined = ttaRequest.status === TTA_REQUEST_STATUSES.DECLINED;
  // the COR's approval is the last thing recorded in the request's history
  const approvedAt = isApproved
    ? [...(ttaRequest.notes ?? [])]
        .reverse()
        .find(
          (note) =>
            note.step === TTA_REQUEST_STEPS.APPROVER &&
            note.action === TTA_REQUEST_NOTE_ACTIONS.APPROVED
        )?.createdAt
    : null;
  const userName = (stepUser?: { name: string; fullName?: string } | null) =>
    stepUser?.fullName ?? stepUser?.name;
  // a request its reviewer declined has no approver, even one it was sent to before the COR
  // sent it back; only the COR declining it makes them its approver
  const declinedByCor = isDeclined && approver?.status === TTA_REQUEST_REVIEW_STATUSES.DECLINED;
  let approverLabel: string | null = null;
  if (isDeclined) {
    approverLabel = declinedByCor ? userName(approver?.user) : 'N/A';
  } else if (approver) {
    approverLabel = userName(approver.user);
  }

  return (
    <div className="maxw-widescreen">
      <Helmet>
        <title>TTA Request {displayId}</title>
      </Helmet>
      <BackLink to={backLinkTo}>Back to TTA Requests</BackLink>
      {(isApproved || isDeclined) && <ApprovedReportSpecialButtons />}
      <Container className="ttahub-activity-report-view margin-top-2">
        <h1 className="landing">TTA Request {displayId}</h1>
        <div className="ttahub-activity-report-view-creator-data margin-bottom-4">
          <p>
            <strong>Creator:</strong> {userName(ttaRequest.creator)}
          </p>
          <p>
            <strong>Reviewer:</strong> {userName(ttaRequest.reviewer)}
          </p>
          {approverLabel && (
            <p>
              <strong>Approver:</strong> {approverLabel}
            </p>
          )}
          <p className="no-print">
            <strong>Date created:</strong> {formatDate(ttaRequest.createdAt)}
          </p>
          {ttaRequest.submittedAt && (
            <p>
              <strong>Date submitted:</strong> {formatDate(ttaRequest.submittedAt)}
            </p>
          )}
          {approvedAt && (
            <p>
              <strong>Date approved:</strong> {formatDate(approvedAt)}
            </p>
          )}
          {isDeclined && ttaRequest.declinedAt && (
            <p>
              <strong>Date declined:</strong> {formatDate(ttaRequest.declinedAt)}
            </p>
          )}
        </div>
        {/* 24px below the request's context, whichever section comes next */}
        <TtaRequestDetails
          ttaRequest={ttaRequest}
          headingLevel={2}
          requestForTitle="Who is this request for?"
          compactEnd
          approved={isApproved}
        />
        <TtaRequestAssignmentSummary ttaRequest={ttaRequest} flushTop />
        {notesSummary}
      </Container>
    </div>
  );
}
