// The right side of the page: one company in full, or the guide when no company
// is picked.
import { splitNumber, formatDate, formatCapital, formatRupees } from './data.js';
import { el, icon, nameParts, statusTag, announce, toast, countCompanies } from './dom.js';
import { accountsOn } from './firebase.js';
import { account, saveCompanies, saveNote, putBack, removeCompanies } from './account.js';

const STATUS_MEANS = {
  Active: 'On the register and able to do business.',
  'Under Liquidation': 'Being wound up. Its assets are being sold to pay what it owes.',
  Amalgamated: 'Merged into another company, so it no longer exists on its own.',
  'Strike Off': 'Removed from the register of companies.',
};

// `page` is what app.js lends us: the search engine, the companies, and ways to
// open one, search, check a list, or redraw.
export function renderRecord(company, page) {
  const family = page.engine.lookalikes(company);
  const twins = family.filter((other) => other.name === company.name);
  const similar = family.filter((other) => other.name !== company.name);

  return el('article', { class: 'record' },
    el('h2', { id: 'record-name', tabindex: '-1' }, nameParts(company.name)),
    company.oldName && el('p', { class: 'record__old' }, `Formerly ${company.oldName}`),
    el('p', { class: 'record__status' }, statusTag(company.status), ' ', STATUS_MEANS[company.status]),
    el('div', { class: 'record__actions' },
      accountsOn && renderSave(company),
      copyButton('link', 'Copy link', 'Link copied', () => `${location.origin}${location.pathname}?company=${company.number}`)),
    account.saved.has(company.number) && renderNote(company, page),
    el('dl', { class: 'facts' },
      fact('State', company.state),
      fact('Registered on', formatDate(company.date)),
      fact('Paid-up capital', formatCapital(company.capital), formatRupees(company.capital))),
    twins.length > 0 && renderOthers(
      `${twins.length + 1} companies have this exact name`, [company, ...twins], company, page),
    renderNumber(company),
    similar.length > 0 && renderOthers('Similar names', similar, company, page));
}

const fact = (label, value, exact) => el('div', {},
  el('dt', {}, label), el('dd', { title: exact }, value));

// Companies that are easy to mix up, each placed on a line of years. The line
// runs from the first registration in the list to the last.
function renderOthers(title, others, current, page) {
  const years = page.companies.map((company) => Number(company.year));
  const [first, last] = [Math.min(...years), Math.max(...years)];
  const inOrder = [...others].sort((a, b) => a.name.localeCompare(b.name) || a.date.localeCompare(b.date));

  const rows = inOrder.map((other, i) => {
    // Say a name once, above the first company that has it.
    const newName = other.name !== (inOrder[i - 1] ?? current).name;
    const along = (Number(other.year) - first) / (last - first);
    const point = el('span', { class: along > 0.7 ? 'point point--end' : 'point' }, other.year);
    point.style.setProperty('--along', along);
    return el('li', {}, el('button', {
      class: 'other', type: 'button', 'aria-current': other === current && 'true', onclick: () => page.open(other),
    },
    newName && el('span', { class: 'other__name' }, nameParts(other.name)),
    el('span', { class: 'other__state' }, other.state),
    el('span', { class: 'line' }, point),
    statusTag(other.status)));
  });
  return el('section', { class: 'others' }, el('h3', {}, title), el('ul', {}, rows));
}

// The number, with each part pointing at what it means. The last part is
// explained first so the lines never cross.
function renderNumber(company) {
  const parts = splitNumber(company);
  return el('section', { class: 'number' },
    el('div', { class: 'number__head' }, el('h3', {}, 'Company number'),
      copyButton('copy', 'Copy number', 'Number copied', () => company.number, 'button--small')),
    el('dl', { class: 'parts' }, parts.map(({ part, means }) => (
      el('div', {}, el('dt', {}, part), el('dd', {}, means))))));
}

// A button that copies something and says so for a moment.
function copyButton(mark, label, done, text, size = '') {
  const said = el('span', {}, label);
  const button = el('button', { class: `button ${size}`, type: 'button' }, icon(mark), said);
  const show = (name, words) => {
    button.querySelector('use').setAttribute('href', `assets/icons.svg#${name}`);
    said.textContent = words;
  };
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(text());
      show('check', done);
      announce(done);
    } catch {
      show('x', 'Couldn’t copy');
      announce('Your browser didn’t allow copying.');
    }
    setTimeout(show, 1800, mark, label);
  });
  return button;
}

// ---------------------------------------------------------------------- saving

function renderSave(company) {
  const saved = account.saved.has(company.number);
  const button = el('button', { class: saved ? 'button' : 'button button--main', type: 'button', id: 'save' },
    icon(saved ? 'bookmark-filled' : 'bookmark'), el('span', {}, saved ? 'Remove from saved' : 'Save company'));

  // The button only changes once the database has confirmed it.
  button.addEventListener('click', async () => {
    const before = account.saved.get(company.number);
    button.disabled = true;
    const done = saved ? await removeCompanies([company]) : await saveCompanies([company]);
    button.disabled = false;
    if (!done) return;
    document.getElementById('save')?.focus({ preventScroll: true });
    if (saved) toast('Removed from saved', () => putBack({ [company.number]: before }));
    else announce('Company saved');
  });
  return button;
}

// Notes save when you leave the box or press the button, whichever is first.
function renderNote(company, page) {
  const box = el('textarea', { id: 'note', name: 'note', rows: '2', maxlength: '500' });
  box.value = account.saved.get(company.number).note;
  const said = el('span', { class: 'note__said', role: 'status' });
  let sent = box.value;
  const save = async () => {
    const note = box.value.trim();
    if (note === sent) return;
    sent = note;
    said.textContent = 'Saving…';
    const done = await saveNote(company, note);
    if (!done) sent = null; // so pressing the button tries again
    said.textContent = done ? 'Note saved' : 'Not saved';
    if (done && page.state.view === 'saved') page.redraw({ listOnly: true }); // the list shows notes
  };
  box.addEventListener('change', save);
  box.addEventListener('input', () => { said.textContent = ''; });
  return el('form', { class: 'note', onsubmit: (event) => { event.preventDefault(); save(); } },
    el('label', { for: 'note' }, 'Your note, only you can see it'),
    box,
    el('div', { class: 'note__foot' }, el('button', { class: 'button button--small', type: 'submit' }, 'Save note'), said));
}

// ------------------------------------------------------------ before a search

let guide;
export const renderGuide = (page) => (guide ??= buildGuide(page)); // it never changes

// Every result shown here comes from running the search, not from typed-in text.
function buildGuide(page) {
  const find = (query) => page.engine.search(query).hits[0].company;
  const ways = [
    ['vasundra steels', (c) => `A misspelt name. It finds ${c.name}.`],
    ['Everline Foods', (c) => `An old name. It finds ${c.name}, which used to be called this.`],
    ['100685', (c) => `Part of a company number. It finds ${c.name} in ${c.state}.`],
  ];
  const sharing = page.companies.filter((c) => page.engine.sameNameCount(c) > 1);
  const most = sharing.reduce((a, b) => (page.engine.sameNameCount(b) > page.engine.sameNameCount(a) ? b : a));

  return el('div', { class: 'guide' },
    el('h2', {}, 'Ways to search'),
    el('ul', {}, ways.map(([query, says]) => el('li', {},
      el('button', { class: 'way', type: 'button', onclick: () => page.search(query) },
        el('span', { class: 'way__query' }, el('span', {}, 'Find '), query),
        el('span', { class: 'way__says' }, says(find(query))))))),
    el('h2', {}, 'Many companies share a name'),
    el('p', {}, `${sharing.length} of these ${countCompanies(page.companies.length)} have exactly the same name as another one. Check the state, year and status before you choose.`),
    el('button', { class: 'button', type: 'button', onclick: () => page.search(most.name) },
      `Compare ${page.engine.sameNameCount(most)} companies with one name`),
    el('h2', {}, 'A whole list to check?'),
    el('p', {}, 'Paste names or numbers from Excel or an email and find the right company for each line.'),
    el('button', { class: 'button', type: 'button', onclick: page.checkList }, 'Check a list'));
}
