import test from 'node:test';
import assert from 'node:assert/strict';
import { companies, engine } from './load.js';
import { checkLine, splitLines } from '../public/js/check.js';
import { toWords } from '../public/js/search.js';
import { toCsv, parseCsv, COLUMNS, toCells, toCompanies } from '../public/js/data.js';

const check = (line) => checkLine(line, engine);

test('a pasted list is split and tidied', () => {
  assert.deepEqual(splitLines('1. Manthan Logistics\r\n\r\n2)  Quillon Agro \n• Vasundhra Steels\n4\tEverline Foods\tDelhi\n100685'),
    ['Manthan Logistics', 'Quillon Agro', 'Vasundhra Steels', 'Everline Foods Delhi', '100685']);
});

test('each kind of answer', () => {
  const cases = {
    'U16488TG1997PTC100685': ['found', 1],
    'Manthan Logistics Limited': ['found', 1],
    'Manthan Logistics Pvt Ltd, Telangana, 1997': ['found', 1],
    'MANTHAN LOGISTICS INDIA PVT. LTD.': ['found', 1],
    'Manthan Logistics Pvt Ltd': ['choose', 5],
    'manthn logistics limited': ['look', 1],
    'Everline Foods Pvt Ltd': ['look', 1],
    'U16488TG1997PTC1OO685': ['look', 1],
    'Manthan Logistics Limited, Kochi': ['look', 1],
    'Manthan': ['many'],
    'Private Limited': ['many'],
    'Tata Steel': ['none', 0],
    'Company name': ['none', 0],
  };
  for (const [line, [answer, count]] of Object.entries(cases)) {
    const got = check(line);
    assert.equal(got.answer, answer, `${line}: ${JSON.stringify([got.answer, got.why, got.companies.length])}`);
    if (count !== undefined) assert.equal(got.companies.length, count, line);
    assert.equal(Boolean(got.why), answer === 'look', line);
  }
});

test('every company in the list is found, or offered, from its own details', () => {
  for (const company of companies) {
    assert.deepEqual(check(company.number).companies, [company]);
    const byName = check(company.name);
    assert.ok(byName.companies.includes(company), company.name);
    // Everyone offered has that name now, or had it before.
    const same = (name) => toWords(name).join() === toWords(company.name).join();
    assert.ok(byName.companies.every((c) => same(c.name) || same(c.oldName)), company.name);
    const having = companies.filter((c) => same(c.name) || same(c.oldName)).length;
    assert.equal(byName.companies.length, having, company.name);
    assert.equal(byName.answer, having === 1 ? 'found' : 'choose', company.name);
    // With its state, year and status as well, only it is left.
    const exact = check(`${company.name}, ${company.state}, ${company.year}, ${company.status}`);
    assert.deepEqual([exact.answer, exact.companies], ['found', [company]], company.name);
  }
});

test('a download opens as the same data', () => {
  const again = toCompanies(parseCsv(toCsv([COLUMNS, ...companies.map(toCells)]).slice(1)));
  assert.deepEqual(again, companies);
});

test('a download cannot run a formula in Excel, and keeps commas, quotes and Hindi', () => {
  const csv = toCsv([['=HYPERLINK("http://bad")', '+1', '-1', '@x', 'a, "b"\nc', 'मंथन', 0, null]]);
  assert.equal(csv, '\uFEFF"\'=HYPERLINK(""http://bad"")",\'+1,\'-1,\'@x,"a, ""b""\nc",मंथन,0,');
});
