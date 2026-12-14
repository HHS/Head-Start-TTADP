/* eslint-disable import/prefer-default-export */
import escapeLike from '../../lib/escapeLike';
import { filterAssociation } from './utils';

const eventIdSql = `
SELECT
 DISTINCT erp."id"
FROM "EventReportPilots" erp
WHERE erp."eventId"`;

// Search terms are user-typed text, so match them literally ("contains") rather than
// as regular expressions.
const toContainsPattern = (term) => `%${escapeLike(String(term).trim())}%`;

export function withEventId(names) {
  return filterAssociation(eventIdSql, names.map(toContainsPattern), false, 'ILIKE');
}

export function withoutEventId(names) {
  return filterAssociation(eventIdSql, names.map(toContainsPattern), true, 'ILIKE');
}
