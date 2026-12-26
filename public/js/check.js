// Checks a pasted list of companies, one line at a time. No page code in here,
// so the tests can load it in Node.
import { toWords, WEAK } from './search.js';

export const MAX_LINES = 500;
const MOST_TO_CHOOSE_FROM = 10;

// One line per company. Drops the numbering and empty cells that come along when
// a list is copied from Excel or an email.
export const splitLines = (text) => text.split(/\r?\n/)
  .map((line) => line.replace(/^\s*(\d{1,3}[.)\t]|[-•*])\s*/, '').replace(/\s+/g, ' ').trim())
  .filter(Boolean);

// The answer for one line is one of:
//   found    exactly one company, and the line says its name or number
//   look     one company, but something had to be guessed. `why` says what
//   choose   several companies fit, usually because they share a name
//   many     too little of the name to tell
//   none     nothing fits
export function checkLine(line, engine) {
  const result = engine.search(line);
  const { hits } = result;
  const is = (answer, found = [], why = '') => ({ line, answer, companies: found.map((hit) => hit.company), why });
  if (!hits.length) return is('none');

  if (result.kind === 'number') {
    if (hits.length > MOST_TO_CHOOSE_FROM) return is('many', hits);
    if (hits.length > 1) return is('choose', hits);
    return result.exact ? is('found', hits) : is('look', hits, 'The number is slightly different');
  }

  const fits = narrow(hits.filter(saysWholeName));
  if (!fits.length) return hits.length === 1 ? is('look', hits, 'Only part of the name matches') : is('many', hits);
  if (fits.length > MOST_TO_CHOOSE_FROM) return is('many', fits);
  if (fits.length > 1) return is('choose', fits);

  if (result.readAs) return is('look', fits, `Read as “${result.readAs}”`);
  if (fits[0].matchedOn === 'old') return is('look', fits, 'This is its old name');
  if (result.ignored.length) return is('look', fits, `“${result.ignored.join(' ')}” was left out`);
  return is('found', fits);
}

const nameWords = ({ company, matchedOn }) => toWords(matchedOn === 'old' ? company.oldName : company.name);

// "Manthan" is not enough to pick Manthan Logistics. "Manthan logistic" is.
const saysWholeName = (hit) => nameWords(hit)
  .filter((word) => !WEAK.has(word))
  .every((word) => (hit.words.get(word) ?? 0) >= word.length * 0.7);

// Uses "India", "Private" and "Limited" to choose between names that are
// otherwise the same, if the line has them.
function narrow(hits) {
  const said = new Set(hits.flatMap((hit) => [...hit.words.keys()].filter((word) => WEAK.has(word))));
  if (!said.size) return hits;
  const legal = said.has('private') || said.has('limited');
  const same = hits.filter((hit) => {
    const small = new Set(nameWords(hit).filter((word) => WEAK.has(word)));
    const saidAll = [...said].every((word) => small.has(word));
    // With "Private Limited" typed, the line is a full name, so a word that is
    // missing from it counts too.
    return saidAll && (!legal || [...small].every((word) => said.has(word)));
  });
  return same.length ? same : hits;
}
