// The cases a person would actually try, written out by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { companies, engine, names } from './load.js';
import { applyFilters, groupByName, changedLetters } from '../public/js/search.js';

const top = (query) => names(query)[0];
// "X Limited" and "X Private Limited" are equally good answers when neither
// was typed, so these cases compare the name without its ending.
const topCore = (query) => top(query)?.replace(/( Private)? Limited$/, '');
const allContain = (query, word) => {
  const { hits } = engine.search(query);
  assert.ok(hits.length, `"${query}" found nothing`);
  hits.forEach(({ company }) => assert.ok(
    [company.name, company.oldName].some((name) => new RegExp(word, 'i').test(name)),
    `"${query}" also found ${company.name}`,
  ));
};

test('the list loads in full', () => {
  assert.equal(companies.length, 600);
  assert.equal(new Set(companies.map((c) => c.number)).size, 600);
});

test('misspelt names find the right company', () => {
  const cases = {
    'vasundra steels': 'Vasundhra Steels',
    'wasundara stils': 'Vasundhra Steels',
    'manthn logistcs': 'Manthan Logistics',
    'zefirus electricals': 'Zephyrus Electricals',
    'sahyadria foods': 'Sahyadriya Foods',
    'chandhika textile': 'Chandika Textiles',
    'yashodip chemical': 'Yashodeep Chemicals',
    'kaveria trading': 'Kaveriya Trading',
    'orkidale software': 'Orchidale Software',
    'quilon agro': 'Quillon Agro',
  };
  for (const [query, expected] of Object.entries(cases)) assert.equal(topCore(query), expected, query);
});

test('spaces in the wrong place are repaired', () => {
  assert.equal(topCore('blue peak trading'), 'Bluepeak Trading');
  assert.equal(topCore('west brooke steels'), 'Westbrooke Steels');
  assert.equal(topCore('manthanlogistics'), 'Manthan Logistics');
  assert.equal(topCore('man than logistics'), 'Manthan Logistics');
});

test('short forms and punctuation do not matter', () => {
  const expected = names('manthan logistics private limited').slice(0, 5);
  for (const query of ['MANTHAN LOGISTICS PVT LTD', 'M/s Manthan Logistics (P) Ltd.', '  manthan   logistics, pvt. ltd. ']) {
    assert.deepEqual(names(query).slice(0, 5), expected, query);
  }
});

test('results appear while a word is still being typed', () => {
  for (const query of ['m', 'ma', 'manth', 'manthan l', 'manthan logi']) allContain(query, '^m');
  assert.equal(topCore('manthan logi'), 'Manthan Logistics');
});

test('every old name finds its company, and says the match was an old name', () => {
  for (const company of companies.filter((c) => c.oldName)) {
    const hit = engine.search(company.oldName).hits.find((h) => h.company === company);
    assert.ok(hit, company.oldName);
    if (!hit.company.name.includes(company.oldName.split(' ').slice(0, 2).join(' '))) {
      assert.equal(hit.matchedOn, 'old', company.oldName);
    }
  }
});

test('a name used by one company now and another before finds both, current first', () => {
  const { hits } = engine.search('Harbourly Electricals Private Limited');
  assert.equal(hits[0].matchedOn, 'name');
  assert.equal(hits[0].company.name, 'Harbourly Electricals Private Limited');
  assert.ok(hits.some((h) => h.matchedOn === 'old' && h.company.number === 'U16488TG1997PTC100685'));
});

test('companies with exactly the same name are all found and kept together', () => {
  const [first] = groupByName(engine.search('Manthan Logistics Private Limited').hits);
  assert.equal(first.length, 5);
  assert.equal(new Set(first.map((h) => h.company.name)).size, 1);
});

test('near-twins: what was typed decides the order', () => {
  assert.equal(top('chandika textiles'), 'Chandika Textiles Private Limited');
  assert.equal(top('chandika textiles india'), 'Chandika Textiles India Private Limited');
  assert.equal(top('tarangini chemicals limited'), 'Tarangini Chemicals Limited');
  assert.equal(top('tarangini chemicals (india) pvt ltd'), 'Tarangini Chemicals (India) Private Limited');
});

test('a state or a year narrows a name', () => {
  engine.search('manthan logistics telangana').hits
    .forEach((h) => assert.equal(h.company.state, 'Telangana'));
  engine.search('manthan logistics 1997').hits.forEach((h) => assert.equal(h.company.year, '1997'));
  assert.equal(engine.search('manthan logistics 1997').hits.length > 0, true);
  engine.search('gujrat').hits.forEach((h) => assert.equal(h.company.state, 'Gujarat'));
});

test('company numbers: whole, partial, lower case and spaced out', () => {
  const number = 'U16488TG1997PTC100685';
  for (const query of [number, number.toLowerCase(), 'U16488 TG 1997 PTC 100685', '100685', 'tg1997ptc100685']) {
    const { hits } = engine.search(query);
    assert.equal(hits[0].company.number, number, query);
  }
  assert.equal(engine.search(number).hits.length, 1);
});

test('a mistyped company number offers the closest and admits it is not exact', () => {
  for (const query of ['U16488TG1997PTC100686', 'U16488TG1997PTCl00685', 'U16488TG1997PTC1OO685', 'U16488TG197PTC100685']) {
    const result = engine.search(query);
    assert.equal(result.exact, false, query);
    assert.ok(result.hits.some((h) => h.company.number === 'U16488TG1997PTC100685'), query);
  }
});

test('a company number is picked out of pasted text', () => {
  const result = engine.search('Invoice from Manthan Logistics Pvt Ltd, CIN: U16488TG1997PTC100685, Hyderabad 500001');
  assert.equal(result.pasted, true);
  assert.deepEqual(result.hits.map((h) => h.company.number), ['U16488TG1997PTC100685']);
});

test('an unknown extra word is ignored, and reported', () => {
  const result = engine.search('manthan logistics hyderabad');
  assert.equal(topCore('manthan logistics hyderabad'), 'Manthan Logistics');
  assert.deepEqual(result.ignored, ['hyderabad']);
});

test('real companies that are not in the list are not faked', () => {
  const missing = ['reliance industries', 'tata', 'tata steel', 'infosys', 'wipro', 'hdfc bank', 'adani', 'mahindra',
    'bajaj auto', 'birla', 'godrej', 'larsen toubro', 'maruti suzuki', 'airtel', 'titan', 'dabur', 'cipla', 'lupin',
    'zomato', 'flipkart', 'ola', 'paytm', 'vedanta', 'hindustan unilever', 'nestle', 'itc', 'amul', 'britannia',
    'marico', 'havells', 'voltas', 'biocon', 'jindal', 'essar', 'sharma traders', 'gupta', 'patel', 'filesure'];
  const faked = missing.filter((query) => names(query).length);
  assert.deepEqual(faked, []);
});

test('nonsense finds nothing and does not crash', () => {
  for (const query of ['asdfgh', 'zzzzzz', '!!!', '....', '😀', '<script>alert(1)</script>', "'; drop table", '\\', '(', '%']) {
    assert.equal(names(query).length, 0, query);
  }
  assert.equal(engine.search('रिलायंस').kind, 'other-script');
  assert.equal(engine.search('!!!').kind, 'symbols');
});

test('identifiers this list does not hold are recognised', () => {
  assert.equal(engine.search('27AAPFU0939F1ZV').other, 'GSTIN');
  assert.equal(engine.search('AAPFU0939F').other, 'PAN');
  assert.equal(engine.search('AAB-1234').other, 'LLPIN');
});

test('every suggestion after a failed search really finds something', () => {
  for (const query of ['sharma logistics', 'manthan xyzabc', 'udayan bakery', 'manthan healthcare infra']) {
    const result = engine.search(query);
    assert.equal(result.hits.length, 0, query);
    assert.ok(result.nextSteps.length, query);
    result.nextSteps.forEach((s) => assert.equal(names(s.query).length, s.count, s.query));
  }
});

test('empty and blank searches show the whole list', () => {
  assert.equal(engine.search('').hits.length, 600);
  assert.equal(engine.search('   ').hits.length, 600);
});

test('very long input stays fast', () => {
  // One endless word used to lock up the word splitter, so each shape is timed.
  const shapes = {
    'a name, then a page of text': `manthan logistics ${'lorem ipsum dolor sit amet '.repeat(400)}`,
    'one endless word': 'a'.repeat(10000),
    'one endless number': '1'.repeat(10000),
    'letters and digits': 'U16488'.repeat(2000),
    'only symbols': '!?'.repeat(5000),
  };
  for (const [shape, query] of Object.entries(shapes)) {
    const start = performance.now();
    const { hits } = engine.search(query);
    const took = performance.now() - start;
    assert.ok(took < 100, `${shape} took ${took.toFixed(0)} ms`);
    if (query.startsWith('manthan')) assert.match(hits[0].company.name, /^Manthan Logistics/);
    else assert.equal(hits.length, 0, shape);
  }
});

test('filters combine: any of the states, and any of the statuses', () => {
  const { hits } = engine.search('');
  const kept = applyFilters(hits, { states: new Set(['Kerala', 'Delhi']), statuses: new Set(['Active']) });
  const expected = companies.filter((c) => ['Kerala', 'Delhi'].includes(c.state) && c.status === 'Active');
  assert.equal(kept.length, expected.length);
});

test('the letters marked in a correction are the ones that changed', () => {
  const marked = (typed, fixed) => changedLetters(typed, fixed)
    .map(({ letter, changed }) => (changed ? `[${letter}]` : letter)).join('');
  assert.equal(marked('vasundra steels', 'vasundhra steels'), 'vasund[h]ra steels');
  assert.equal(marked('manthn', 'manthan'), 'manth[a]n');
  assert.equal(marked('manthan', 'manthan'), 'manthan');
  assert.equal(marked('manthaan', 'manthan'), 'manthan');
  assert.equal(marked('', 'agro'), '[a][g][r][o]');
});

test('words that mean something to JavaScript are only words', () => {
  for (const word of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf limited', 'constructor manthan']) {
    assert.doesNotThrow(() => engine.search(word), word);
  }
});

test('a status can be typed', () => {
  const statuses = (query) => new Set(engine.search(query).hits.map((hit) => hit.company.status));
  assert.deepEqual(statuses('strike off'), new Set(['Strike Off']));
  assert.deepEqual(statuses('struck off delhi'), new Set(['Strike Off']));
  assert.deepEqual(statuses('manthan logistics active'), new Set(['Active']));
  assert.deepEqual(statuses('under liquidation'), new Set(['Under Liquidation']));
});

test('a letterhead with both names finds the company', () => {
  for (const line of ['Quillon Agro India Private Limited (formerly known as Everline Foods Pvt Ltd)',
    'Everline Foods Pvt Ltd now Quillon Agro India', 'M/s Quillon Agro India, erstwhile Everline Foods']) {
    assert.equal(engine.search(line).hits[0]?.company.oldName, 'Everline Foods Pvt Ltd', line);
  }
});

test('small joining words are left out without a message', () => {
  assert.deepEqual(engine.search('manthan & logistics').ignored, []);
  assert.deepEqual(engine.search('the manthan logistics co').ignored, []);
});

test('a state that starts like the name does not shrink the match', () => {
  const [hit] = engine.search('Westbrooke Trading Limited, West Bengal').hits;
  assert.equal(hit.words.get('westbrooke'), 'westbrooke'.length);
});
