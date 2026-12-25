import crypto from 'crypto';

/**
 * Human-readable record reference such as `OFF-261224-048213977`: a date stamp plus nine random
 * digits from a CSPRNG. The previous 3–4 digit random suffixes collided with the unique indexes on
 * these fields after a few dozen records.
 */
export function uniqueRef(prefix: string, now: Date = new Date()): string {
  const stamp = now.toISOString().slice(2, 10).replace(/-/g, '');
  const rand = crypto.randomInt(0, 1_000_000_000).toString().padStart(9, '0');
  return `${prefix}-${stamp}-${rand}`;
}
