// Breaks every company name in the list on purpose, thousands of times, and
// counts how often the right company still comes out in the first group.
// Each kind of damage has its own test file, so Node runs them side by side.
import { companies, engine } from './load.js';
import { groupByName } from '../public/js/search.js';

// Fixed seed, so a failure can be repeated.
let seed = Number(process.env.SEED ?? 20261226);
const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
export const pick = (n) => Math.floor(random() * n);

export function breakWord(word) {
  const at = 1 + pick(word.length - 2);
  const letter = String.fromCharCode(97 + pick(26));
  return [
    () => word.slice(0, at) + word.slice(at + 1),
    () => word.slice(0, at) + letter + word.slice(at),
    () => word.slice(0, at) + letter + word.slice(at + 1),
    () => word.slice(0, at) + word[at + 1] + word[at] + word.slice(at + 2),
  ][pick(4)]();
}

export function recall(name, makeQuery) {
  let found = 0;
  const missed = [];
  for (const company of companies) {
    const query = makeQuery(company);
    const [first] = groupByName(engine.search(query).hits);
    if (first?.some((h) => h.company === company)) found++;
    else missed.push(`${query} -> ${first?.[0].company.name ?? 'nothing'} (wanted ${company.name})`);
  }
  const share = found / companies.length;
  console.log(`${name}: ${(share * 100).toFixed(1)}%${missed.length ? `\n  ${missed.slice(0, 6).join('\n  ')}` : ''}`);
  return share;
}

export const words = (c) => c.name.split(' ');

