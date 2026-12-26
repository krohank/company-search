// The status and state filters.
import { $, el } from './dom.js';
import { applyFilters } from './search.js';

const STATUSES = ['Active', 'Under Liquidation', 'Amalgamated', 'Strike Off'];
const FIELD = { statuses: 'status', states: 'state' };

export const valuesOf = (companies) => ({
  statuses: STATUSES, states: [...new Set(companies.map((c) => c.state))].sort(),
});

// `changed` runs after someone picks something.
export function buildFilters({ state, companies }, changed) {
  const option = (set) => (value) => el('label', { class: 'option', 'data-set': set, 'data-value': value },
    el('input', { type: 'checkbox', name: set, value }), el('span', {}, value), el('span', { class: 'option__count' }));
  const values = valuesOf(companies);
  $('status-options').replaceChildren(...values.statuses.map(option('statuses')));
  $('state-options').replaceChildren(...values.states.map(option('states')));

  $('filters').addEventListener('change', ({ target }) => {
    state[target.name][target.checked ? 'add' : 'delete'](target.value);
    changed();
  });
  $('clear-filters').addEventListener('click', () => {
    state.states.clear();
    state.statuses.clear();
    changed();
    $('results').focus({ preventScroll: true });
  });
  wireMenus();
}

// Each count answers "how many would I see if I ticked this too?"
export function renderFilters(hits, state) {
  const pool = {
    statuses: applyFilters(hits, { states: state.states, statuses: new Set() }),
    states: applyFilters(hits, { states: new Set(), statuses: state.statuses }),
  };
  for (const label of $('filters').querySelectorAll('.option')) {
    const { set, value } = label.dataset;
    const count = pool[set].filter(({ company }) => company[FIELD[set]] === value).length;
    const box = label.querySelector('input');
    box.checked = state[set].has(value);
    box.disabled = !count && !box.checked;
    label.querySelector('.option__count').textContent = count;
  }
  const chosen = (set, none, many) => (state[set].size > 1 ? `${state[set].size} ${many}` : [...state[set]][0] ?? none);
  $('status-label').textContent = chosen('statuses', 'Any status', 'statuses');
  $('state-label').textContent = chosen('states', 'Any state', 'states');
  $('status-menu').classList.toggle('menu--on', state.statuses.size > 0);
  $('state-menu').classList.toggle('menu--on', state.states.size > 0);
  const filtering = state.states.size + state.statuses.size > 0;
  $('clear-filters').hidden = !filtering;
  $('filters').hidden = !hits.length && !filtering; // nothing to filter
}

function wireMenus() {
  const menus = [$('status-menu'), $('state-menu')];
  const show = (menu, open) => {
    menu.classList.toggle('menu--open', open);
    menu.querySelector('.menu__button').setAttribute('aria-expanded', String(open));
  };
  for (const menu of menus) {
    menu.querySelector('.menu__button').addEventListener('click', () => {
      const opening = !menu.classList.contains('menu--open');
      menus.forEach((other) => show(other, other === menu && opening));
    });
    menu.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !menu.classList.contains('menu--open')) return;
      show(menu, false);
      menu.querySelector('.menu__button').focus();
    });
    menu.addEventListener('focusout', ({ relatedTarget }) => {
      if (relatedTarget && !menu.contains(relatedTarget)) show(menu, false);
    });
  }
  document.addEventListener('click', ({ target }) => {
    menus.filter((menu) => !menu.contains(target)).forEach((menu) => show(menu, false));
  });
}
