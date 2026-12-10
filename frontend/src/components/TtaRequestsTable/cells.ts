import type { TtaRequestsTableCell } from './index';
import type { TtaRequestListItem } from './types';

export const RECIPIENT_COLUMN = 'Recipient';

/** the recipient record a request's recipient column links to - profile is its first tab */
export const recipientRecordUrl = (recipientId: number, regionId: number) =>
  `/recipient-tta-records/${recipientId}/region/${regionId}/profile`;

// a draft may not have a recipient yet, so it has nothing to link to
export const recipientCell = (request: TtaRequestListItem): TtaRequestsTableCell =>
  request.recipient
    ? {
        title: RECIPIENT_COLUMN,
        value: request.recipient.name,
        isUrl: true,
        isInternalLink: true,
        link: recipientRecordUrl(request.recipient.id, request.regionId),
      }
    : { title: RECIPIENT_COLUMN, value: '' };

// the states the request's grants are in
export const stateCodes = (request: TtaRequestListItem) =>
  [...new Set(request.grants.map((grant) => grant.stateCode).filter(Boolean))].join(', ');
