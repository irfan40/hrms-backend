/**
 * Escapes regex metacharacters so user input matches literally in RegExp or MongoDB $regex.
 * Non-string input becomes an empty string (which matches everything, like an empty search).
 */
export function escapeRegex(text: unknown): string {
  if (typeof text !== 'string' || !text) return '';
  return text.slice(0, 200).replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');
}
