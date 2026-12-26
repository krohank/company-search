// The left side of the page: the companies that match, or what to try when none do.
import { applyFilters, groupByName } from './search.js';
import {
  $, el, icon, countCompanies, quoted, statusTag, nameParts, numberParts,
} from './dom.js';
import { whyNothing } from './messages.js';
import { account, loadSaved } from './account.js';
import { openSignIn } from './account-dialogs.js';

const NAMES_PER_PAGE = 25;

export function renderHits(hits, page) {
  const groups = groupByName(hits);
  const shown = groups.slice(0, page.state.pages * NAMES_PER_PAGE);
  const left = hits.length - shown.flat().length;
  return [
    el('ul', { class: 'entries' }, shown.map((group) => renderEntry(group, page))),
    left > 0 && renderMore('Show more companies', left, page),
  ].filter(Boolean);
}

export const renderMore = (label, left, page) => el('div', { class: 'more' },
  el('button', { class: 'button', type: 'button', onclick: () => showMore(page) }, label),
  el('span', {}, `${left} not shown yet`));

// Draws the next part of the list and moves to its first entry.
function showMore(page) {
  const entries = () => document.querySelectorAll('.results:not([hidden]) .entry');
  const already = entries().length;
  page.state.pages++;
  page.redraw();
  entries()[already]?.querySelector('button').focus({ preventScroll: true });
}

// The name is said once. Under it, one line for each company that has it, so
// companies with the same name can be compared by reading straight down.
function renderEntry(group, page) {
  const [first] = group;
  const total = page.engine.sameNameCount(first.company);
  const byName = group.find((hit) => hit.matchedOn === 'name');
  return el('li', { class: group.length > 1 ? 'entry entry--many' : 'entry' },
    el('h3', {}, nameParts(first.company.name, byName?.words)),
    total > 1 && el('p', { class: 'entry__count' },
      group.length === total ? `${total} with this name` : `${group.length} of the ${total} companies with this name`),
    group.map((hit) => renderPick(hit, page)));
}

// One line for one company. `pressed` also runs when it is clicked.
export function renderPick({ company, matchedOn, words, range }, page, { showName = false, chosen = false, pressed } = {}) {
  const note = page.state.view === 'saved' && account.saved.get(company.number)?.note;
  return el('button', {
    class: matchedOn === 'number' ? 'pick pick--number' : 'pick',
    type: 'button',
    'data-number': company.number,
    onclick: () => { pressed?.(); page.open(company); },
  },
  showName
    ? el('span', { class: 'pick__name' }, nameParts(company.name))
    : el('span', { class: 'visually-hidden' }, `${company.name}, `),
  el('span', { class: 'pick__state' }, chosen && el('span', { class: 'pick__chosen' }, icon('check'), el('span', { class: 'visually-hidden' }, 'chosen, ')), company.state,
    account.saved.has(company.number) && [icon('bookmark-filled'), el('span', { class: 'visually-hidden' }, 'saved')]),
  el('span', { class: 'pick__year' }, company.year),
  statusTag(company.status),
  el('span', { class: 'pick__number' }, numberParts(company.number, range)),
  company.oldName && el('span', { class: 'pick__more' }, 'Formerly ', nameParts(company.oldName, matchedOn === 'old' ? words : null)),
  note && el('span', { class: 'pick__more' }, `Note: ${note}`));
}

// ------------------------------------------------------------ nothing to list

export function renderNothing(result, page) {
  if (result.hits.length) return renderFilteredOut(result, page);
  if (result.kind === 'saved') return renderNoneSaved(page);

  const { reason, tips } = whyNothing(result, page.state.query);
  const ideas = result.nextSteps ?? [];
  return el('div', { class: 'nothing' },
    el('p', {}, reason),
    ideas.length > 0 && [
      el('h3', {}, 'Search for this instead'),
      el('ul', { class: 'choices' }, ideas.map(({ query, count }) => choice(query, count, () => page.search(query)))),
    ],
    el('h3', {}, ideas.length ? 'Or try this' : 'What to try next'),
    el('ul', { class: 'tips' }, tips.map((tip) => el('li', {}, tip))),
    seeAll(page));
}

const choice = (label, count, run) => el('li', {},
  el('button', { type: 'button', onclick: run }, el('b', {}, label), el('span', {}, countCompanies(count))));

const seeAll = (page) => el('button', { class: 'button', type: 'button', onclick: () => page.search('') }, 'See all companies');

function renderNoneSaved(page) {
  const [text, button] = {
    out: ['Sign in to see the companies you saved, on any device. You can search without an account.',
      ['Sign in', () => openSignIn()]],
    loading: ['Getting your saved companies.'],
    failed: ['Your saved companies didn’t load. Check your internet connection, then try again.',
      ['Try again', loadSaved]],
    in: ['You haven’t saved a company yet. Open one and choose “Save company” to keep it here with a note.'],
  }[account.state];
  return el('div', { class: 'nothing' },
    el('p', {}, text),
    el('div', { class: 'nothing__buttons' },
      button && el('button', { class: 'button button--main', type: 'button', onclick: button[1] }, button[0]),
      seeAll(page)));
}

// The search found companies, but the filters hid all of them.
function renderFilteredOut(result, page) {
  const { state } = page;
  const total = result.hits.length;
  const either = (set) => [...state[set]].join(' or ');
  const wanted = [either('statuses'), state.states.size && `in ${either('states')}`].filter(Boolean).join(' ');
  const without = (set) => applyFilters(result.hits, { ...state, [set]: new Set() }).length;
  const both = state.states.size && state.statuses.size;
  const remove = (...sets) => () => {
    sets.forEach((set) => state[set].clear());
    state.pages = 1;
    page.redraw();
    $('results').focus({ preventScroll: true });
  };

  let reason = `No company is ${wanted}.`;
  if (state.view === 'saved') reason = `None of the companies you saved is ${wanted}.`;
  else if (state.query.trim()) reason = `${countCompanies(total)} ${total === 1 ? 'matches' : 'match'} ${quoted(state.query)}, but ${total === 1 ? 'it isn’t' : 'none is'} ${wanted}.`;

  return el('div', { class: 'nothing' },
    el('p', {}, reason),
    el('ul', { class: 'choices' },
      both && without('states') > 0 && choice('Any state', without('states'), remove('states')),
      both && without('statuses') > 0 && choice('Any status', without('statuses'), remove('statuses')),
      choice('Remove the filters', total, remove('states', 'statuses'))));
}
