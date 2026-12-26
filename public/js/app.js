// The page: keeps track of the search, the filters and the picked company, and
// decides what to draw. The parts are drawn by:
//   list.js       the companies that match
//   record.js     one company in full
//   check-view.js a pasted list
//   filters.js    status and state
import {
  parseCsv, toCompanies, toCsv, toCells, COLUMNS,
} from './data.js';
import { createSearch, applyFilters } from './search.js';
import { $, el, icon, plural, countCompanies, shorten, announce, download } from './dom.js';
import { explain, whyNothing } from './messages.js';
import { renderHits, renderNothing } from './list.js';
import { renderRecord, renderGuide } from './record.js';
import { renderCheck, renderCheckGuide, firstChecked, wireCheck } from './check-view.js';
import { buildFilters, renderFilters, valuesOf } from './filters.js';
import { accountsOn } from './firebase.js';
import { account, startAccount } from './account.js';
import { wireDialogs } from './account-dialogs.js';

const input = $('query');
// Wide screens show the list and the company side by side. Small ones show one
// at a time.
const wide = matchMedia('(min-width: 960px)');

const state = {
  view: 'search', // or 'saved', or 'check'
  query: '',
  states: new Set(),
  statuses: new Set(),
  picked: null, // the company someone clicked
  pages: 1,
};
// What the drawing files need from this one.
const page = { state, companies: [], engine: null, open, search: runSearch, checkList: () => switchView('check'), redraw: render };

// ------------------------------------------------------------------- drawing

let shown = []; // the companies in the list now, for downloading

// Everything on the page is redrawn from `state`. Change state, call render().
function render({ listOnly = false } = {}) {
  const focused = document.activeElement?.closest?.('.pick');
  const at = picks().indexOf(focused);
  const best = renderList();
  renderPicked(best, listOnly);
  // The buttons in the list are new now, so put the keyboard back where it was.
  if (focused && document.activeElement === document.body) focusPick(focused.dataset.number, at);
}

const picks = () => [...document.querySelectorAll('.results:not([hidden]) .pick')];

// `at` matters in a checked list, where one company can be in two lines.
function focusPick(number, at = -1) {
  const same = picks().filter((pick, i) => pick.dataset.number === number && (at < 0 || i <= at));
  (same.at(-1) ?? picks().find((pick) => pick.dataset.number === number))?.focus({ preventScroll: true });
}

// Draws the left side, and returns the company to show beside it.
function renderList() {
  const checking = state.view === 'check';
  $('clear-query').hidden = !input.value;
  $('saved-button').setAttribute('aria-pressed', String(state.view === 'saved'));
  $('check-button').setAttribute('aria-pressed', String(checking));
  $('results').hidden = checking;
  $('check').hidden = !checking;
  if (checking) {
    $('filters').hidden = true;
    renderCheck(page);
    return firstChecked(page);
  }

  const result = state.view === 'saved' ? savedCompanies() : page.engine.search(state.query);
  const hits = applyFilters(result.hits, state);
  shown = hits.map(({ company }) => company);
  const reading = hits.length ? explain(result, state.query) : [];
  $('reading').hidden = !reading.length;
  $('reading').replaceChildren(...reading);
  renderFilters(result.hits, state);
  $('results-title').textContent = titleFor(result, hits);
  $('download').hidden = !hits.length;
  $('list').replaceChildren(...(hits.length ? renderHits(hits, page) : [renderNothing(result, page)]));
  $('results').setAttribute('aria-busy', 'false');
  announce($('results-title').textContent);
  // The best match opens by itself, so there is always something to compare with.
  const searched = state.query.trim() || state.view === 'saved';
  return searched && hits.length ? hits[0].company : null;
}

// Newest first.
function savedCompanies() {
  const { hits } = page.engine.search('');
  const when = ({ company }) => account.saved.get(company.number).savedAt ?? '';
  return { kind: 'saved', hits: hits.filter(({ company }) => account.saved.has(company.number)).sort((a, b) => when(b).localeCompare(when(a))) };
}

function titleFor(result, hits) {
  if (!hits.length && result.hits.length) return 'Your filters are hiding every match';
  if (result.kind === 'saved') return hits.length ? plural(hits.length, 'saved company', 'saved companies') : 'Saved companies';
  if (!hits.length) return whyNothing(result, state.query).title;
  if (result.kind === 'all') {
    const all = countCompanies(page.companies.length);
    return hits.length < page.companies.length ? `${hits.length} of ${all}` : `All ${all}`;
  }
  return `${countCompanies(hits.length)} ${hits.length === 1 ? 'matches' : 'match'}`;
}

// Draws the company beside the list. `best` is shown until someone picks one,
// but only where there is room for both.
function renderPicked(best = null, keepRecord = false) {
  const company = state.picked ?? (wide.matches ? best : null);
  const guide = state.view === 'check' ? renderCheckGuide : renderGuide;
  if (!keepRecord) {
    const next = company ? renderRecord(company, page) : guide(page);
    if ($('record').firstChild !== next) $('record').replaceChildren(next);
  }
  document.body.classList.toggle('one-company', Boolean(state.picked));
  document.body.classList.toggle('searched', Boolean(state.query.trim() || state.view === 'saved'
    || (state.view === 'check' && $('pasted').value)));
  for (const pick of document.querySelectorAll('.pick')) {
    if (pick.dataset.number === company?.number) pick.setAttribute('aria-current', 'true');
    else pick.removeAttribute('aria-current');
  }
  saveToAddress(company);
}

// ------------------------------------------------------- the picked company

let listScroll = 0;

function open(company, { focus = true } = {}) {
  // On a small screen this is a new screen, so the Back button must close it.
  if (!wide.matches && !state.picked) {
    listScroll = window.scrollY;
    history.pushState({ fromList: true }, '');
  }
  const inRecord = $('record').contains(document.activeElement);
  state.picked = company;
  renderPicked();
  document.querySelector('.side__inner').scrollTop = 0;
  if (!wide.matches) window.scrollTo({ top: 0, behavior: 'instant' });
  if (focus && (!wide.matches || inRecord)) $('record-name').focus({ preventScroll: true });
}

function backToList() {
  if (history.state?.fromList) history.back();
  else { state.picked = null; render(); }
}

function returnToList(number) {
  window.scrollTo({ top: listScroll, behavior: 'instant' });
  focusPick(number);
}

// -------------------------------------------------------- searching and history

// For clicks on a suggestion. Typing goes through the input event instead.
function runSearch(query) {
  history.pushState(null, ''); // so Back returns to this search
  clearFilters();
  setQuery(query);
  render();
  scrollToTop();
  // On a phone, focusing the box would bring the keyboard up over the results.
  if (matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true });
}

function switchView(view) {
  history.pushState(null, '');
  clearFilters();
  setQuery('');
  state.view = view;
  render();
  window.scrollTo({ top: 0, behavior: 'instant' });
  $(view === 'check' ? 'check' : 'results').focus({ preventScroll: true });
}

function setQuery(query) {
  if (input.value !== query) input.value = query;
  state.query = query;
  state.view = 'search';
  state.picked = null;
  state.pages = 1;
}

function clearFilters() {
  state.states.clear();
  state.statuses.clear();
}

// Keeps the search box where it is and brings the first result up under it.
function scrollToTop() {
  const top = $('search-form').offsetTop;
  if (window.scrollY > top) window.scrollTo({ top, behavior: 'instant' });
}

// The address holds the search, so it can be bookmarked or sent to a colleague.
function saveToAddress(company) {
  const params = new URLSearchParams();
  const query = state.query.trim().slice(0, 200);
  if (query) params.set('q', query);
  if (state.view !== 'search') params.set('show', state.view);
  for (const value of state.statuses) params.append('status', value);
  for (const value of state.states) params.append('state', value);
  if (state.picked) params.set('company', state.picked.number);
  const search = params.toString();
  history.replaceState(history.state, '', search ? `?${search}` : location.pathname);
  const topic = company?.name ?? query;
  document.title = topic ? `${shorten(topic, 50)} | FileSure company search` : 'Company search | FileSure';
}

function readFromAddress() {
  const params = new URLSearchParams(location.search);
  const known = valuesOf(page.companies);
  clearFilters();
  setQuery(params.get('q') ?? '');
  const view = params.get('show');
  if (view === 'check' || (view === 'saved' && accountsOn)) state.view = view;
  params.getAll('status').filter((s) => known.statuses.includes(s)).forEach((s) => state.statuses.add(s));
  params.getAll('state').filter((s) => known.states.includes(s)).forEach((s) => state.states.add(s));
  state.picked = page.companies.find((c) => c.number === params.get('company')) ?? null;
}

// --------------------------------------------------------------- page wiring

let typing;

function wirePage() {
  input.addEventListener('input', () => {
    if (state.view !== 'search') history.pushState(null, ''); // so Back returns to the checked list
    setQuery(input.value);
    // The letter shows first and the results right after it, so typing never
    // feels stuck on a slow phone. Fast typing skips the results in between.
    clearTimeout(typing);
    typing = setTimeout(() => { render(); scrollToTop(); }, 20);
  });
  $('search-form').addEventListener('submit', (event) => {
    event.preventDefault();
    if (matchMedia('(pointer: coarse)').matches) input.blur(); // hides the phone keyboard
  });
  $('clear-query').addEventListener('click', () => { runSearch(''); input.focus({ preventScroll: true }); });
  $('back').addEventListener('click', backToList);
  $('saved-button').addEventListener('click', () => switchView(state.view === 'saved' ? 'search' : 'saved'));
  $('check-button').addEventListener('click', () => switchView(state.view === 'check' ? 'search' : 'check'));
  $('download').addEventListener('click', downloadList);
  window.addEventListener('popstate', () => {
    const { picked: was, pages } = state;
    readFromAddress();
    const closed = was && !state.picked;
    if (closed) state.pages = pages; // the list is as long as they left it
    render();
    if (closed && !wide.matches) returnToList(was.number);
  });
  wide.addEventListener('change', () => render());
  document.addEventListener('keydown', handleKeys);
}

function downloadList() {
  const saved = state.view === 'saved';
  const row = (company) => [...toCells(company), ...(saved ? [account.saved.get(company.number)?.note] : [])];
  download(saved ? 'saved-companies.csv' : 'companies.csv', toCsv([[...COLUMNS, ...(saved ? ['note'] : [])], ...shown.map(row)]));
}

function handleKeys(event) {
  if (event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open]')) return;
  const { activeElement } = document;
  const typing = activeElement.matches('input:not([type=checkbox]), textarea');
  if (event.key === '/' && !typing) { event.preventDefault(); input.focus(); input.select(); return; }
  if (event.key === 'Escape' && activeElement === input && input.value) { event.preventDefault(); runSearch(''); return; }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;

  // Arrow keys walk from the search box down the list. On a wide screen the
  // company beside the list follows along.
  const stops = [input, ...picks()];
  const at = stops.indexOf(activeElement);
  const next = stops[at + (event.key === 'ArrowDown' ? 1 : -1)];
  if (at < 0 || !next) return;
  event.preventDefault();
  next.focus();
  if (wide.matches && next !== input) {
    open(page.companies.find((c) => c.number === next.dataset.number), { focus: false });
  }
}

async function start() {
  // Show the right screen for this address before the list arrives, so nothing jumps.
  const params = new URLSearchParams(location.search);
  document.body.classList.toggle('one-company', params.has('company'));
  $('check').hidden = params.get('show') !== 'check';
  $('results').hidden = !$('check').hidden;
  $('filters').hidden = !$('check').hidden;

  try {
    const response = await fetch('data/companies.csv');
    if (!response.ok) throw new Error(`The list came back with error ${response.status}.`);
    page.companies = toCompanies(parseCsv(await response.text()));
    page.engine = createSearch(page.companies);
  } catch {
    document.body.classList.remove('one-company');
    $('check').hidden = true;
    $('results').hidden = false;
    $('results-title').textContent = 'The company list didn’t load';
    $('results').setAttribute('aria-busy', 'false');
    for (const part of [$('search-form'), $('filters'), document.querySelector('.side'), document.querySelector('nav')]) part.hidden = true;
    $('list').replaceChildren(el('div', { class: 'nothing' },
      el('p', {}, 'Check your internet connection, then load it again.'),
      el('button', { class: 'button button--main', type: 'button', onclick: () => location.reload() }, icon('refresh'), 'Load again')));
    return;
  }
  const typedWhileLoading = input.value;
  readFromAddress();
  if (typedWhileLoading) setQuery(typedWhileLoading);
  buildFilters(page, () => { state.pages = 1; state.picked = null; render(); });
  wirePage();
  wireCheck(page);
  wireDialogs();
  startAccount(render);
  render();
  if (matchMedia('(pointer: fine)').matches && !state.picked && state.view === 'search') input.focus({ preventScroll: true });
}

start();
