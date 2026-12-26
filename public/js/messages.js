// What the page says about a search: what it changed, and what to do when
// nothing matches.
import { el, plural, quoted, shorten } from './dom.js';
import { toWords, changedLetters } from './search.js';

// Says out loud whatever the search changed or guessed.
export function explain(result, query) {
  if (result.kind === 'number') {
    if (result.exact) return result.pasted ? ['Found a company number in your text and searched for that.'] : [];
    return [`No company has the number ${shorten(result.typed)}. ${plural(result.hits.length, 'number is', 'numbers are')} close to it.`];
  }
  const said = [];
  if (result.readAs) {
    said.push('Showing results for ', el('b', {},
      changedLetters(toWords(query.slice(0, 200)).join(' '), result.readAs.slice(0, 200)).map(({ letter, changed }) => (changed ? el('mark', {}, letter) : letter))), '. ');
  }
  if (result.ignored?.length > 3) said.push('Some words are not in any company name, so they were left out.');
  else if (result.ignored?.length) {
    said.push(`No company has ${result.ignored.map(quoted).join(' or ')} in its name, so ${result.ignored.length === 1 ? 'it was' : 'they were'} left out.`);
  }
  return said;
}

const TIPS = {
  short: 'Use one or two words from the name, without “Private Limited”.',
  old: 'Try the name it had before, if it has changed.',
  number: 'Search by company number. It has 21 characters and starts with U or L. It is printed on the company’s letterhead.',
};

export function whyNothing(result, typed) {
  const tips = [TIPS.short, TIPS.old, TIPS.number];
  const query = quoted(typed);
  const title = `No company matches ${query}`;

  if (result.kind === 'number') {
    const { length } = result.typed;
    const reason = length === 21 || length < 12
      ? 'No company number is close to this one. Check it against the letterhead or certificate.'
      : `No company number is close to this one. A full number has 21 characters and this has ${length}.`;
    return { title, reason, tips: ['Type only the last six digits.', 'Search by the company’s name instead.'] };
  }
  if (result.kind === 'other-id') {
    return {
      title: `${query} looks like ${result.other === 'LLPIN' ? 'an LLPIN' : `a ${result.other}`}`,
      reason: `This list doesn’t include ${result.other}s, so it can’t be looked up that way.`,
      tips: ['Search by the company’s name.', TIPS.number],
    };
  }
  if (result.kind === 'other-script') {
    return { title, reason: 'Names in this list are written in English letters.', tips: ['Type the name in English letters, the way it sounds.', TIPS.number] };
  }
  if (result.kind === 'symbols') {
    return { title, reason: 'There are no letters or numbers in that search.', tips: [TIPS.short, TIPS.number] };
  }
  if (typed.length > 60) {
    return { title, reason: 'That is more text than a company name. Search for the name on its own.', tips };
  }
  if (result.unknown.length > 3) {
    return { title, reason: 'None of these words are in a company name here, now or before.', tips };
  }
  if (result.unknown.length) {
    return { title, reason: `No company here has ${result.unknown.map(quoted).join(' or ')} in its name, now or before.`, tips };
  }
  return { title, reason: 'Every word is in the list, but no single company has all of them.', tips };
}
