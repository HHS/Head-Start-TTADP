/**
 * Escapes LIKE/ILIKE wildcards (`%`, `_`) and the escape character (`\`) so a
 * user-supplied value is matched literally, e.g. `%${escapeLike(term)}%` for "contains".
 */
export default function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}
