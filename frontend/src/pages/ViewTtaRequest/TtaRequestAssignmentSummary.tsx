import { TTA_REQUEST_STATUSES } from '@ttahub/common';
import moment from 'moment';
import React from 'react';
import { DATE_DISPLAY_FORMAT } from '../../Constants';
import ReadOnlyContent from '../../components/ReadOnlyContent';
import type { TtaRequestResponse } from '../TtaRequestForm/types';

// the reviewer has sent the request on to the COR, and so submitted their review; once the COR
// approves it, its date submitted shows in the page's header instead
const SENT_TO_COR: string[] = [TTA_REQUEST_STATUSES.AWAITING_APPROVAL];

const formatDate = (date: string | null | undefined) =>
  date ? moment(date).format(DATE_DISPLAY_FORMAT) : '';

interface TtaRequestAssignmentSummaryProps {
  ttaRequest: TtaRequestResponse;
  /** leave out the space above the first heading, for a page that sets it itself */
  flushTop?: boolean;
}

/**
 * The reviewer's part of a request, read only, laid out as they saw it in TtaRequestReview: the
 * staff they assigned, and the date it was submitted while it waits on the COR
 */
export default function TtaRequestAssignmentSummary({
  ttaRequest,
  flushTop = false,
}: TtaRequestAssignmentSummaryProps): React.ReactElement {
  const hasAssignedStaff = !!ttaRequest.assignedStaff?.length;
  // laid out as TtaRequestDetails' sections, ending 24px below the last field
  const sectionClassName = (isFirst: boolean) =>
    `${flushTop && isFirst ? 'margin-top-0' : 'margin-top-4'} ttahub-read-only-content-section-container__compact-end`;
  const spacing = { title: 2, section: 0, row: 3 };

  return (
    <>
      {hasAssignedStaff && (
        <ReadOnlyContent
          title="TTA assignment"
          className={sectionClassName(true)}
          titleHeadingLevel={2}
          titleClassName="font-serif-xl"
          spacing={spacing}
          sections={[
            {
              data: {
                // one specialist per line, without the bullets an array would get
                'Assigned specialist': (
                  <>
                    {ttaRequest.assignedStaff.map((staff) => (
                      <div key={staff.id}>{staff.fullName ?? staff.name}</div>
                    ))}
                  </>
                ),
              },
            },
          ]}
        />
      )}
      {SENT_TO_COR.includes(ttaRequest.status) && (
        <ReadOnlyContent
          title="Review and submit"
          className={sectionClassName(!hasAssignedStaff)}
          titleHeadingLevel={2}
          titleClassName="font-serif-xl"
          spacing={spacing}
          sections={[{ data: { 'Date submitted': formatDate(ttaRequest.submittedAt) } }]}
        />
      )}
    </>
  );
}
