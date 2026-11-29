import words from './profanity-words.json' with { type: 'json' };

/**
 * Nickname profanity filter. The database runs the same rules (see
 * scripts/gen-profanity-sql.mjs), so blocked names are also rejected if
 * someone calls the API directly. This file has no other imports so that
 * script can load it with plain Node.
 *
 * How a name is checked, for each reading of it:
 * 1. Lowercase it and undo leetspeak (0→o, 3→e, 4→a, 5→s, 7→t, 8→b, 9→g, @→a, $→s, !→i).
 *    "1" is tried both as i and as l.
 * 2. Split it into words at spaces/punctuation/other digits, and glue runs of single letters
 *    back together ("f.u.c.k" or "big d i c k" → "fuck", "big dick"). Words are checked one at a
 *    time, so two innocent words can't combine into a bad one ("Hakim Akmal").
 * 3. Drop allow-listed words, then look for an "anywhere" word inside any word ("fuckface"),
 *    or a "whole" word standing on its own, optionally with a plural s ("dicks").
 * Repeated letters are allowed in every match ("fuuuck", "asss").
 */

export const ANYWHERE: readonly string[] = words.anywhere;
export const WHOLE: readonly string[] = words.whole;
export const ALLOW: readonly string[] = words.allow;

/** Leetspeak characters and the letters they stand for. "1" is handled separately (i or l). */
export const LEET_FROM = '0345789@$!';
export const LEET_TO = 'oeastbgasi';

/** "fuck" → "f+u+c+k+", so stretched spellings still match. */
export function stretch(word: string): string {
  return [...word].map((c) => `${c}+`).join('');
}

/** Regex sources shared with the database. Plain ASCII, valid in both JavaScript and Postgres. */
export const ANYWHERE_SOURCE = `(?:${ANYWHERE.map(stretch).join('|')})`;
export const WHOLE_SOURCE = ` (?:${WHOLE.map(stretch).join('|')})s? `;
export const ALLOW_SOURCE = `(?:${ALLOW.join('|')})`;

const anywhereRe = new RegExp(ANYWHERE_SOURCE);
const wholeRe = new RegExp(WHOLE_SOURCE);
const allowRe = new RegExp(ALLOW_SOURCE, 'g');

function translate(text: string, from: string, to: string): string {
  return [...text].map((c) => (from.includes(c) ? to[from.indexOf(c)] : c)).join('');
}

/** The readings of a name that get checked (one with 1 as i, one with 1 as l). */
export function readings(name: string): string[] {
  const base = translate(name.toLowerCase(), LEET_FROM, LEET_TO);
  return [translate(base, '1', 'i'), translate(base, '1', 'l')];
}

export function isCleanNickname(name: string): boolean {
  for (const reading of readings(name)) {
    const text = reading
      .replace(/[^a-z]+/g, ' ')
      .trim()
      // Glue single letters back together: "d i c k" → "dick".
      .replace(/\b([a-z]) (?=[a-z]\b)/g, '$1')
      .replace(allowRe, '');
    if (anywhereRe.test(text) || wholeRe.test(` ${text} `)) return false;
  }
  return true;
}
