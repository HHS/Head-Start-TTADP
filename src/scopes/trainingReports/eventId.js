/* eslint-disable import/prefer-default-export */
import { filterAssociation } from './utils';

const eventIdSql = `
SELECT
 DISTINCT erp."id"
FROM "EventReportPilots" erp
WHERE erp."eventId"`;

// Search terms are user-typed text, so match them literally ("contains") rather than
// as regular expressions: escape LIKE wildcards and the escape character itself.
const toContainsPattern = (term) =>
  `%${String(term)
    .trim()
    .replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

export function withEventId(names) {
  return filterAssociation(eventIdSql, names.map(toContainsPattern), false, 'ILIKE');
}

export function withoutEventId(names) {
  return filterAssociation(eventIdSql, names.map(toContainsPattern), true, 'ILIKE');
}
