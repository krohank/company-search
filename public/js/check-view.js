// "Check a list": paste many companies, see which one each line is, and take the
// answers away. The checking itself is in check.js.
import { $, el, icon, plural, countCompanies, shorten, download, toast, announce } from './dom.js';
import { COLUMNS, toCells, toCsv } from './data.js';
import { MAX_LINES, checkLine, splitLines } from './check.js';
import { renderPick, renderMore } from './list.js';
import { accountsOn } from './firebase.js';
import { account, saveCompanies } from './account.js';

const LINES_PER_PAGE = 100;
const KEEP = 'company-search:list'; // so a reload doesn't lose the list
const EXAMPLE = [
  'Manthan Logistics Limited', 'Vasundra Steels Pvt Ltd', 'Everline Foods Pvt Ltd',
  'U16488TG1997PTC100685', 'Quillon Agro India, West Bengal', 'Sunrise Traders'].join('\n');

const answers = new Map(); // line -> its answer, so only new lines are searched
const chosen = new Map(); // line -> the company someone picked for it
let only = null; // the lines to show, when someone asked for just the ones to look at

const isDone = (row) => row.answer === 'found' || chosen.has(row.line);
const companyOf = (row) => chosen.get(row.line) ?? (['found', 'look'].includes(row.answer) ? row.companies[0] : null);

function readRows(page) {
  const lines = splitLines($('pasted').value);
  const rows = lines.slice(0, MAX_LINES).map((line) => {
    if (!answers.has(line)) answers.set(line, checkLine(line, page.engine));
    return answers.get(line);
  });
  return { rows, extra: lines.length - rows.length };
}

// The first company in the list, to open beside it.
export const firstChecked = (page) => readRows(page).rows.map(companyOf).find(Boolean) ?? null;

export function renderCheck(page) {
  const { rows, extra } = readRows(page);
  const open = rows.filter((row) => !isDone(row));
  const found = [...new Set(rows.map(companyOf).filter(Boolean))];
  const unsaved = found.filter(({ number }) => !account.saved.has(number));
  const wanted = rows.filter((row) => !only || only.has(row.line));
  const shown = wanted.slice(0, page.state.pages * LINES_PER_PAGE);

  $('clear-pasted').hidden = !$('pasted').value;
  $('try-example').hidden = Boolean($('pasted').value);
  if (!rows.length) { $('check-list').replaceChildren(); return; }
  announce(summary(rows));
  $('check-list').replaceChildren(
    el('h3', { class: 'check__summary' }, summary(rows)),
    extra > 0 ? el('p', {}, `Only the first ${MAX_LINES} lines were checked. ${plural(extra, 'line was', 'lines were')} left out.`) : '',
    el('div', { class: 'check__actions' },
      el('button', { class: 'button button--small', type: 'button', onclick: () => downloadRows(rows) }, icon('download'), 'Download'),
      accountsOn && unsaved.length > 0 && el('button', {
        class: 'button button--small', type: 'button', onclick: async () => { if (await saveCompanies(unsaved)) toast(`${countCompanies(unsaved.length)} saved`); },
      }, icon('bookmark'), `Save ${countCompanies(unsaved.length)}`),
      (only || (open.length > 0 && open.length < rows.length)) && el('label', {},
        el('input', { type: 'checkbox', id: 'only', checked: Boolean(only), onchange: () => {
          only = only ? null : new Set(open.map((row) => row.line));
          page.state.pages = 1;
          page.redraw();
          $('only')?.focus({ preventScroll: true });
        } }), 'Only the lines to look at')),
    el('ol', { class: 'entries' }, shown.map((row) => renderRow(row, page))),
    shown.length < wanted.length ? renderMore('Show more lines', wanted.length - shown.length, page) : '');
}

function summary(rows) {
  const count = (test) => rows.filter(test).length;
  const parts = [
    [count(isDone), 'found'],
    [count((row) => !isDone(row) && row.answer !== 'none'), 'to look at'],
    [count((row) => !isDone(row) && row.answer === 'none'), 'not found'],
  ].filter(([n]) => n).map(([n, text]) => `${n} ${text}`);
  return `${plural(rows.length, 'line', 'lines')}: ${parts.join(', ')}`;
}

function renderRow(row, page) {
  const choice = chosen.get(row.line);
  const says = {
    found: 'Found',
    look: choice ? 'You looked at this one' : row.why,
    choose: choice ? 'You chose one' : `${row.companies.length} companies fit. Choose one`,
    many: `${countCompanies(row.companies.length)} could fit. Add more of the name`,
    none: 'Not found',
  }[row.answer];
  // Opening a company that needs a look also marks it as the answer.
  const pressed = (company) => () => {
    if (row.answer === 'found') return;
    chosen.set(row.line, company);
    page.redraw(); // the clicked button is replaced, and the page puts the keyboard back on it
  };

  return el('li', { class: 'entry entry--many answer' },
    el('h4', {}, shorten(row.line, 90)),
    el('p', { class: isDone(row) ? 'answer__says' : 'answer__says answer__says--open' }, isDone(row) && icon('check'), says),
    row.answer === 'many' ? null : row.companies.map((company, i) => renderPick({ company }, page, {
      showName: company.name !== row.companies[i - 1]?.name, chosen: company === choice && row.companies.length > 1, pressed: pressed(company),
    })),
    ['many', 'none'].includes(row.answer) && el('button', {
      class: 'text-button', type: 'button', onclick: () => page.search(row.line),
    }, 'Search for this line'));
}

function downloadRows(rows) {
  const ANSWER = { found: 'Found', look: 'Check this one', choose: 'Several companies fit', many: 'Not enough of the name', none: 'Not found' };
  const body = rows.map((row) => {
    const company = companyOf(row);
    return [row.line, chosen.has(row.line) ? 'Confirmed by you' : ANSWER[row.answer], row.why, ...(company ? toCells(company) : COLUMNS.map(() => ''))];
  });
  download('checked-companies.csv', toCsv([['your_line', 'answer', 'why', ...COLUMNS], ...body]));
}

export function wireCheck(page) {
  let timer;
  const changed = () => {
    sessionStorage.setItem(KEEP, $('pasted').value.slice(0, 200_000));
    page.state.picked = null;
    page.state.pages = 1;
    only = null;
    page.redraw();
  };
  $('pasted').value = sessionStorage.getItem(KEEP) ?? '';
  $('pasted').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(changed, 200); });
  $('try-example').addEventListener('click', () => { $('pasted').value = EXAMPLE; changed(); });
  $('clear-pasted').addEventListener('click', () => {
    $('pasted').value = '';
    chosen.clear();
    changed();
    $('pasted').focus();
  });
}

export const renderCheckGuide = () => el('div', { class: 'guide' },
  el('h2', {}, 'What you can paste'),
  el('ul', { class: 'tips' }, [
    'A column copied from Excel, or names from an email.',
    'Company numbers, or lines with a number somewhere in them.',
    'Old names and names with spelling mistakes.',
    'A state or year after the name, which helps when several companies share it.',
  ].map((text) => el('li', {}, text))),
  el('p', {}, 'Your list stays in this browser. Only companies you save go to your account.'));
