// The search engine. No page code in here, so the tests can load it in Node.
//
// How a search works, in three steps:
//   1. Fix the words.  Each typed word is compared with every word that appears
//      in the list ("vasundra" -> "vasundhra"). The list only uses 59
//      different words, so this is instant.
//   2. Keep the companies that contain all of those words in one of their names,
//      current or old. A state, status, year or registration number may be typed too.
//   3. Rank them. Rare words count for more than common ones.
//
// Company numbers take a separate path: see searchByNumber.

// Words that never decide a match alone. They only nudge the order, so
// "Manthan Logistics Ltd" still finds "Manthan Logistics Private Limited".
export const WEAK = new Set(['private', 'limited', 'india', 'company', 'and', 'llp']);
const LEGAL = new Set(['private', 'limited']);

// A Map, not an object: an object also answers to words like "constructor".
const ALIASES = new Map([
  ['pvt', 'private'], ['pte', 'private'], ['prv', 'private'],
  ['ltd', 'limited'], ['lmt', 'limited'], ['ltda', 'limited'],
  ['co', 'company'], ['struck', 'strike'],
]);
// "Formerly known as" is printed on letterheads after a name change.
const NOISE = new Set(['the', 'messrs', 'cin', 'of', 'and',
  'formerly', 'previously', 'earlier', 'erstwhile', 'known', 'as', 'now']);

// Limits that keep a pasted page of text from freezing the browser. No name in
// the list has a word over 11 letters, and no company number is over 21.
const MAX_WORDS = 24;
const MAX_WORD_LENGTH = 40;
const MAX_NUMBER_LENGTH = 30;

// ---------------------------------------------------------------- text helpers

export function toWords(text) {
  const words = text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')          // drop accents
    .replace(/\bm\/s\b\.?/g, ' ')    // "M/s Manthan Logistics"
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((word) => ALIASES.get(word) ?? word);
  // "(P) Ltd" is short for Private Limited.
  return words.map((word, i) => (word === 'p' && words[i + 1] === 'limited' ? 'private' : word));
}

// Rewrites a word by how it sounds, because Indian names have many accepted
// spellings: Wasundara / Vasundhra, Lakshmee / Laxmi.
export function soundOf(word) {
  return word
    .replace(/ph/g, 'f')
    .replace(/([bcdgjkpst])h/g, '$1')
    .replace(/x/g, 'ks')
    .replace(/w/g, 'v')
    .replace(/z/g, 'j')
    .replace(/[cq]/g, 'k')
    .replace(/ee|ea|ie|y/g, 'i')
    .replace(/oo|ou/g, 'u')
    .replace(/(.)\1+/g, '$1');
}

// How many single-letter slips separate a from b. A slip is one letter missing,
// added, changed, or swapped with its neighbour.
//   mode 'whole'  compares all of a with all of b
//   mode 'start'  compares a with the best-fitting start of b (still typing)
//   mode 'inside' compares a with the best-fitting piece of b (part of a number)
// It gives up early, returning Infinity, once the count must pass `limit`.
export function slips(a, b, mode = 'whole', limit = Infinity) {
  let beforeLast = [];
  let last = Array.from({ length: b.length + 1 }, (_, j) => (mode === 'inside' ? 0 : j));
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + same);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        row[j] = Math.min(row[j], beforeLast[j - 2] + 1);
      }
    }
    if (Math.min(...row, ...last) > limit) return Infinity;
    beforeLast = last;
    last = row;
  }
  return mode === 'whole' ? last[b.length] : Math.min(...last);
}

const slipsAllowed = (length) => (length < 3 ? 0 : length < 6 ? 1 : length < 9 ? 2 : 3);

// 0 = different words, 1 = the same word.
function likeness(typed, typedSound, word, wordSound) {
  if (typed === word) return { score: 1, how: 'exact' };
  if (word.startsWith(typed)) {
    return { score: 0.9 + 0.09 * (typed.length / word.length), how: 'start' };
  }
  const allowed = slipsAllowed(typed.length);
  if (!allowed) return { score: 0, how: 'none' };

  if (typedSound === wordSound) return { score: 0.88, how: 'close' };

  const longest = Math.max(typed.length, word.length);
  const whole = Math.min(slips(typed, word), slips(typedSound, wordSound) + 0.5);
  if (whole <= allowed) return { score: 0.86 * (1 - whole / longest), how: 'close' };

  // Someone halfway through typing a misspelt word: "vasundr" + "...a".
  if (typed.length >= 5 && typed.length < word.length) {
    const partial = slips(typed, word, 'start');
    if (partial <= allowed - (typed.length >= 7 ? 1 : 0)) {
      return { score: 0.8 * (1 - partial / typed.length), how: 'close' };
    }
  }
  return { score: 0, how: 'none' };
}

// ---------------------------------------------------------------------- engine

export function createSearch(companies) {
  const records = companies.map((company) => ({
    company,
    name: toWords(company.name),
    old: company.oldName ? toWords(company.oldName) : null,
    facts: new Set([...toWords(company.state), ...toWords(company.status), company.year, company.number.slice(15)]),
  }));

  // How many companies use each word. Rare words are worth more in the ranking.
  const uses = new Map();
  for (const { name, old, facts } of records) {
    for (const word of new Set([...name, ...(old ?? []), ...facts])) {
      uses.set(word, (uses.get(word) ?? 0) + 1);
    }
  }
  const nameWords = new Set(records.flatMap(({ name, old }) => [...name, ...(old ?? [])]));
  const vocabulary = [...uses.keys()]
    .filter((word) => !/^\d+$/.test(word))
    .map((word) => ({ word, sound: soundOf(word), inNames: nameWords.has(word) }));
  const worth = (word) => Math.log(1 + records.length / (uses.get(word) ?? 1));

  // Step 1: which real words could this typed word be? Answers are remembered,
  // because most of a query stays the same from one key press to the next.
  const remembered = new Map();
  function readWord(typed, isLast = true) {
    const key = `${typed} ${isLast}`;
    if (!remembered.has(key)) {
      if (remembered.size > 2000) remembered.clear();
      remembered.set(key, compareWithList(typed, isLast));
    }
    return remembered.get(key);
  }

  function compareWithList(typed, isLast) {
    if (typed.length > MAX_WORD_LENGTH) return [];
    if (uses.has(typed) && /^\d+$/.test(typed)) {
      return [{ word: typed, score: 1, how: 'exact' }];
    }
    const found = [];
    const typedSound = soundOf(typed);
    for (const { word, sound, inNames } of vocabulary) {
      const { score, how } = likeness(typed, typedSound, word, sound);
      // A one or two letter start only counts for the word still being typed,
      // and never for a state or status, or "m" would list all of Maharashtra.
      if (how === 'start' && typed.length < 3 && (!isLast || !inNames)) continue;
      if (score > 0.5) found.push({ word, score, how });
    }
    found.sort((a, b) => b.score - a.score);
    // An exact word or the start of a word is never mixed with guesses.
    const sure = found.filter((f) => f.how !== 'close');
    if (sure.length) return sure;
    return found.filter((f) => f.score >= found[0].score - 0.1);
  }

  // Reads the whole query, repairing spaces in the wrong place:
  // "blue peak" -> "bluepeak", "manthanlogistics" -> "manthan logistics".
  function readQuery(text) {
    let words = toWords(text);
    const meaningful = words.filter((word) => !NOISE.has(word));
    if (meaningful.length) words = meaningful;
    words = words.slice(0, MAX_WORDS);

    const terms = [];
    for (let i = 0; i < words.length; i++) {
      const isLast = i === words.length - 1;
      const typed = words[i];
      const options = readWord(typed, isLast);
      const next = words[i + 1];

      // Only join two pieces when they don't already make sense on their own.
      const nextOptions = next ? readWord(next, i + 1 === words.length - 1) : [];
      const nextIsWord = nextOptions[0]?.score === 1;
      const typedIsWord = options[0]?.score === 1;
      if (next && !nextIsWord && (!typedIsWord || !nextOptions.length)) {
        const joined = readWord(typed + next);
        if (joined[0]?.score >= 0.8) {
          terms.push({ typed: `${typed} ${next}`, options: joined });
          i++;
          continue;
        }
      }
      if (!options.length && typed.length >= 8 && typed.length <= MAX_WORD_LENGTH) {
        const halves = splitWord(typed);
        if (halves) { terms.push(...halves); continue; }
      }
      terms.push({ typed, options });
    }

    for (const term of terms) {
      term.weak = term.options.length > 0 && term.options.every((o) => WEAK.has(o.word));
    }
    // If someone types only "India" or "Private Limited", search for just that.
    if (terms.length && terms.every((t) => t.weak)) terms.forEach((t) => { t.weak = false; });
    return terms;
  }

  function splitWord(typed) {
    let best = null;
    for (let at = 3; at <= typed.length - 3; at++) {
      const [left] = readWord(typed.slice(0, at), false);
      const [right] = readWord(typed.slice(at));
      if (!left || !right || left.score < 0.8 || right.score < 0.8) continue;
      // The first half must be a whole word. Without this, "mahindra" was read
      // as "mah(arashtra) indra(yani)".
      if (left.how === 'start') continue;
      const total = left.score + right.score;
      if (!best || total > best.total) best = { at, total };
    }
    if (!best) return null;
    return [typed.slice(0, best.at), typed.slice(best.at)]
      .map((half) => ({ typed: half, options: readWord(half) }));
  }

  // Steps 2 and 3 for one name of one company. Returns null if it doesn't match.
  function scoreName(words, facts, terms, legalTyped) {
    const matched = new Map(); // word -> how many letters to highlight
    let earned = 0;
    let possible = 0;
    let nudge = 0;

    for (const term of terms) {
      if (term.weak) {
        const hit = term.options.find((o) => words.includes(o.word));
        if (hit) { nudge += 0.03; matched.set(hit.word, hit.word.length); }
        continue;
      }
      let best = null;
      for (const option of term.options) {
        const inName = words.includes(option.word);
        if (!inName && !facts.has(option.word)) continue;
        const value = option.score * worth(option.word);
        if (!best || value > best.value) best = { ...option, value, inName };
      }
      if (!best) return null;
      earned += best.value;
      possible += Math.max(...term.options.map((o) => worth(o.word)));
      if (best.inName) {
        const letters = best.how === 'start' ? term.typed.length : best.word.length;
        // "West" in "Westbrooke, West Bengal" must not undo the longer match.
        matched.set(best.word, Math.max(letters, matched.get(best.word) ?? 0));
      }
    }
    if (!matched.size && !possible) return null;

    // Words in the company's name that nobody typed push it down a little, so
    // "Manthan Logistics" beats "Manthan Logistics India".
    for (const word of words) {
      if (matched.has(word)) continue;
      if (LEGAL.has(word)) nudge -= legalTyped ? 0.01 : 0;
      else nudge -= word === 'india' ? 0.02 : 0.04;
    }
    if (matched.has(words[0])) nudge += 0.03;
    return { score: (possible ? earned / possible : 0) + nudge, matched };
  }

  // `bothNames` also accepts a line that mixes the two: "Quillon Agro (formerly
  // Everline Foods)".
  function matchTerms(terms, typedBracket = false, bothNames = false) {
    const legalTyped = terms.some((t) => t.options.some((o) => LEGAL.has(o.word) && o.score > 0.8));
    const hits = [];
    for (const { company, name, old, facts } of records) {
      const byName = scoreName(bothNames && old ? [...name, ...old] : name, facts, terms, legalTyped);
      const byOld = old && scoreName(old, facts, terms, legalTyped);
      if (!byName && !byOld) continue;
      // Some twins differ only by brackets: "India" and "(India)".
      if (byName && company.name.includes('(') === typedBracket) byName.score += 0.005;
      // An old name has to be clearly the better match to win.
      const useOld = byOld && (!byName || byOld.score - 0.04 > byName.score);
      hits.push({
        company,
        score: useOld ? byOld.score - 0.04 : byName.score,
        matchedOn: useOld ? 'old' : 'name',
        words: useOld ? byOld.matched : byName.matched,
      });
    }
    return hits.sort(byRank);
  }

  function searchByName(text) {
    const terms = readQuery(text);
    const known = terms.filter((t) => t.options.length);
    // "Co" next to a real name isn't worth a message.
    const unknown = terms.filter((t) => !t.options.length && !(known.length && t.typed === 'company')).map((t) => t.typed);
    const strong = known.filter((t) => !t.weak);

    // With two or more words understood, leftovers such as a city are ignored,
    // and the page says so. With fewer, guessing would be misleading.
    const usable = strong.length > 0 && (!unknown.length || strong.length >= 2);
    let hits = usable ? matchTerms(known, text.includes('(')) : [];
    if (usable && !hits.length) hits = matchTerms(known, false, true);
    const corrected = known.some((t) => t.options[0].how === 'close');

    return {
      kind: 'name',
      hits,
      ignored: hits.length ? unknown : [],
      readAs: corrected && hits.length ? readAs(known) : null,
      nextSteps: hits.length ? [] : suggest(terms, known, unknown),
      unknown,
    };
  }

  const readAs = (terms) => terms.filter((t) => !t.weak).map((t) => (
    t.options[0].how === 'start' ? t.typed : t.options[0].word)).join(' ');

  // Nothing matched: what is worth trying instead? Every suggestion is run
  // first, so the page never offers one that also finds nothing.
  function suggest(terms, known, unknown) {
    const ideas = [];
    const add = (words) => {
      const query = words.join(' ');
      if (!query || ideas.some((idea) => idea.query === query)) return;
      const count = matchTerms(readQuery(query)).length;
      if (count) ideas.push({ query, count });
    };
    const best = (t) => (t.options[0].how === 'start' ? t.typed : t.options[0].word);

    if (unknown.length && unknown.length <= 3) {
      const guess = terms.map((t) => (t.options.length ? best(t) : nearestWord(t.typed)));
      if (guess.every(Boolean)) add(guess);
    }
    const strong = known.filter((t) => !t.weak);
    add(strong.map(best));
    if (strong.length <= 4) {
      // Drop one word at a time, then try each word alone.
      for (let i = strong.length - 1; i >= 0; i--) add(strong.filter((_, j) => j !== i).map(best));
      strong.forEach((t) => add([best(t)]));
    }
    return ideas.slice(0, 3);
  }

  // A looser guess than readWord, used only for "did you mean".
  function nearestWord(typed) {
    if (typed.length < 5 || typed.length > MAX_WORD_LENGTH) return null;
    let nearest = null;
    for (const { word, sound } of vocabulary) {
      if (WEAK.has(word)) continue;
      const share = slips(soundOf(typed), sound) / Math.max(typed.length, word.length);
      if (share <= 0.34 && (!nearest || share < nearest.share)) nearest = { word, share };
    }
    return nearest?.word ?? null;
  }

  // ------------------------------------------------------------ company numbers

  function searchByNumber(typed) {
    const hits = [];
    for (const { company } of records) {
      const at = company.number.indexOf(typed);
      if (at < 0) continue;
      // Matching a whole part of the number (the year, the registration number)
      // beats matching digits that happen to run across two parts.
      const wholePart = [0, 1, 6, 8, 12, 15].includes(at) ? 0.5 : 0;
      hits.push({
        company, score: 1 + wholePart, matchedOn: 'number', range: [at, at + typed.length],
      });
    }
    if (hits.length) return { kind: 'number', typed, hits: hits.sort(byRank), exact: true };

    // No company has it. Look for the closest: a wrong digit, or O typed for 0.
    const plain = (text) => text.replace(/O/g, '0').replace(/[IL]/g, '1');
    const allowed = typed.length < 6 ? 0 : typed.length < 10 ? 1 : typed.length < 16 ? 2 : 3;
    const mode = typed.length >= 19 ? 'whole' : 'inside';
    let closest = allowed;
    let near = [];
    const worthTrying = allowed > 0 && typed.length <= MAX_NUMBER_LENGTH;
    for (const { company } of worthTrying ? records : []) {
      const distance = slips(plain(typed), plain(company.number), mode, closest);
      if (distance > closest) continue;
      if (distance < closest) { closest = distance; near = []; }
      near.push({ company, score: 1, matchedOn: 'number' });
    }
    return { kind: 'number', typed, hits: near.sort(byRank), exact: false, nextSteps: [] };
  }

  // ----------------------------------------------------------------- entry point

  function search(text) {
    const query = text.trim();
    if (!query) {
      const hits = records.map(({ company }) => ({ company, score: 0, matchedOn: 'none' }));
      return { kind: 'all', hits: hits.sort(byRank) };
    }

    // A full company number anywhere in the text wins, so a pasted letterhead
    // or invoice line works.
    const inside = query.toUpperCase()
      .match(/\b[LU][\s-]?\d{5}[\s-]?[A-Z]{2}[\s-]?\d{4}[\s-]?[A-Z]{3}[\s-]?\d{6}\b/);
    if (inside) {
      const number = compact(inside[0]);
      return { ...searchByNumber(number), pasted: compact(query) !== number };
    }
    const other = otherId(query);
    if (other || looksLikeNumber(query)) {
      const result = searchByNumber(compact(query));
      return other && !result.exact ? { kind: 'other-id', hits: [], other, nextSteps: [] } : result;
    }

    const result = searchByName(query);
    if (!toWords(query).length) {
      result.kind = /\p{L}/u.test(query) ? 'other-script' : 'symbols';
    }
    return result;
  }

  // Companies that are easy to mistake for this one: the same name once
  // "India", "Private" and "Limited" are set aside.
  const coreOf = (name) => toWords(name).filter((w) => !WEAK.has(w)).join(' ');
  const families = new Map();
  for (const company of companies) {
    const core = coreOf(company.name);
    if (!families.has(core)) families.set(core, []);
    families.get(core).push(company);
  }
  const lookalikes = (company) => families.get(coreOf(company.name))
    .filter((other) => other !== company)
    .sort((a, b) => (b.name === company.name) - (a.name === company.name)
      || compareCompanies(a, b));

  const sameNameCount = (company) => families.get(coreOf(company.name))
    .filter((other) => other.name === company.name).length;

  return { search, lookalikes, sameNameCount };
}

// --------------------------------------------------------------------- helpers

const compact = (text) => text.toUpperCase().replace(/[^A-Z0-9]/g, '');

function looksLikeNumber(query) {
  const text = compact(query);
  const digits = text.replace(/\D/g, '').length;
  if (!digits) return false;
  if (digits === text.length) return true;
  if (text.length > 24) return false;
  // Company numbers never have more than three letters together, but someone
  // may type l for 1 or O for 0, so mostly-digits is enough.
  return digits >= 2 && (!/[A-Z]{4,}/.test(text) || digits >= text.length * 0.55);
}

// Numbers people have to hand that this list can't look up.
function otherId(query) {
  const text = compact(query);
  if (/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]{3}$/.test(text)) return 'GSTIN';
  if (/^[A-Z]{5}\d{4}[A-Z]$/.test(text)) return 'PAN';
  if (/^[A-Z]{3}\d{4}$/.test(text)) return 'LLPIN';
  return null;
}

// Best match first. Ties go A to Z, then active companies, then the oldest.
const compareCompanies = (a, b) => a.name.localeCompare(b.name)
  || (b.status === 'Active') - (a.status === 'Active')
  || a.date.localeCompare(b.date);
const byRank = (a, b) => (Math.abs(b.score - a.score) > 1e-9 ? b.score - a.score : 0)
  || compareCompanies(a.company, b.company);

// Puts companies with exactly the same name next to each other.
export function groupByName(hits) {
  const groups = new Map();
  for (const hit of hits) {
    if (!groups.has(hit.company.name)) groups.set(hit.company.name, []);
    groups.get(hit.company.name).push(hit);
  }
  return [...groups.values()];
}

export function applyFilters(hits, { states, statuses }) {
  return hits.filter(({ company }) => (!states.size || states.has(company.state))
    && (!statuses.size || statuses.has(company.status)));
}

// Which letters of a corrected search are not what was typed: "vasundra" was
// read as "vasund[h]ra", so the page can mark the h.
// It finds the longest run of letters the two have in common, in order, and
// marks everything else.
export function changedLetters(typed, fixed) {
  const shared = Array.from({ length: typed.length + 1 }, () => new Array(fixed.length + 1).fill(0));
  for (let i = typed.length - 1; i >= 0; i--) {
    for (let j = fixed.length - 1; j >= 0; j--) {
      shared[i][j] = typed[i] === fixed[j]
        ? shared[i + 1][j + 1] + 1
        : Math.max(shared[i + 1][j], shared[i][j + 1]);
    }
  }
  const parts = [];
  let i = 0;
  for (let j = 0; j < fixed.length; j++) {
    while (i < typed.length && typed[i] !== fixed[j] && shared[i + 1][j] >= shared[i][j + 1]) i++;
    const changed = typed[i] !== fixed[j];
    parts.push({ letter: fixed[j], changed });
    if (!changed) i++;
  }
  return parts;
}
