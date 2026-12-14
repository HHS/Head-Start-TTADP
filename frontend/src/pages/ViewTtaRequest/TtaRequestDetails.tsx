import { Button } from '@trussworks/react-uswds';
import React from 'react';
import ReadOnlyContent from '../../components/ReadOnlyContent';
import { MONITORING_STANDARD } from '../TtaRequestForm/constants';
import type { TtaRequestResponse } from '../TtaRequestForm/types';

const recipientAwareLabel = (recipientAware: boolean | null) => {
  if (recipientAware === null) {
    return '';
  }
  return recipientAware ? 'Yes' : 'No';
};

/** shown in place of the citations when the monitoring goal's grants had none to pick */
export const NO_CITATIONS_AVAILABLE = 'Not available at the time of this request';

// before approval, the finding type is shown in front of each citation
const citationLabel = ({ citation, findingType }: TtaRequestResponse['citations'][number]) =>
  findingType ? `${findingType} - ${citation}` : citation;

interface TtaRequestDetailsProps {
  ttaRequest: TtaRequestResponse;
  /** set when the details can be edited in place, as the reviewer can */
  onEdit?: (() => void) | null;
  /** the section titles' heading level, so they fit the outline of the page they are on */
  headingLevel?: 2 | 3;
  /** the first section's title, which the read-only view words as "this request" */
  requestForTitle?: string;
  /** end 24px below the last field, for a page whose next section adds no space above it */
  compactEnd?: boolean;
  /** end at the last field, for a page whose next section sets the space above it */
  flushEnd?: boolean;
  /**
   * set once the COR has approved the request: its citations show by their saved names and
   * come before its goal numbers
   */
  approved?: boolean;
}

/**
 * The creator's part of a request, read only: who it is for, and its goal and context.
 */
export default function TtaRequestDetails({
  ttaRequest,
  onEdit = null,
  headingLevel = 2,
  requestForTitle = 'Who is the request for?',
  compactEnd = false,
  flushEnd = false,
  approved = false,
}: TtaRequestDetailsProps): React.ReactElement {
  const { citations } = ttaRequest;
  const goals = ttaRequest.goals ?? [];
  const isMonitoringGoal = ttaRequest.goalTemplate?.standard === MONITORING_STANDARD;

  // a citation is saved under its display name, e.g. "ANC - 1302.91(e)(1) - Program Management"
  let citationsAddressed: React.ReactNode = null;
  if (citations.length) {
    citationsAddressed = (
      <ul className="usa-list margin-0">
        {citations.map((citation) => (
          <li key={`${citation.findingType}::${citation.citation}`}>
            {approved ? citation.citation : citationLabel(citation)}
          </li>
        ))}
      </ul>
    );
  } else if (isMonitoringGoal) {
    citationsAddressed = NO_CITATIONS_AVAILABLE;
  }
  const citationsField = citationsAddressed ? { 'Citations addressed': citationsAddressed } : {};
  let endClassName = '';
  if (compactEnd) {
    endClassName = 'ttahub-read-only-content-section-container__compact-end';
  } else if (flushEnd) {
    endClassName = 'ttahub-read-only-content-section-container__flush-end';
  }
  // as on the activity report: H3s are set in sans, H2s in serif
  const titleClassName = headingLevel === 3 ? 'font-sans-lg text-bold' : 'font-serif-xl';

  return (
    <>
      <ReadOnlyContent
        title={requestForTitle}
        titleHeadingLevel={headingLevel}
        titleClassName={titleClassName}
        spacing={{ section: 0, row: 3 }}
        titleAction={
          onEdit ? (
            <Button type="button" unstyled onClick={onEdit}>
              Edit request
            </Button>
          ) : null
        }
        sections={[
          {
            data: {
              // one grant per line, without the bullets an array would get
              'Recipient grant': (
                <>
                  {ttaRequest.grants.map((grant) => (
                    <div key={grant.id}>{grant.name}</div>
                  ))}
                </>
              ),
              'Recipient aware of request': recipientAwareLabel(ttaRequest.recipientAware),
              'Request originator': ttaRequest.originator ?? '',
            },
          },
        ]}
      />
      <ReadOnlyContent
        title="Goal and context"
        className={endClassName}
        titleHeadingLevel={headingLevel}
        titleClassName={titleClassName}
        spacing={{ title: 2, section: 1 }}
        sections={[
          {
            data: {
              // curated template names already lead with their standard, e.g. "(Monitoring) ..."
              "Recipient's Goal": ttaRequest.goalTemplate?.templateName ?? '',
              ...(approved ? citationsField : {}),
              // the goals are only created once the COR approves the request
              ...(approved && goals.length
                ? { 'Goal numbers': goals.map((goal) => `G-${goal.id}`).join(', ') }
                : {}),
              'Request background or context': ttaRequest.context ?? '',
              ...(approved ? {} : citationsField),
            },
          },
        ]}
      />
    </>
  );
}
