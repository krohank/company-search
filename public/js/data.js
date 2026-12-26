// Turns companies.csv into the records the rest of the page uses.
// No page code in here, so the tests can load it in Node.

// Small CSV reader. Handles quoted cells, in case a name ever contains a comma.
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }

  const [header, ...body] = rows;
  if (!header || !header.includes('company_number')) {
    throw new Error('The company list is not in the expected format.');
  }
  return body
    .filter((cells) => cells.length === header.length)
    .map((cells) => Object.fromEntries(header.map((key, i) => [key.trim(), cells[i].trim()])));
}

export function toCompanies(rows) {
  return rows.map((row) => ({
    number: row.company_number,
    name: row.name,
    oldName: row.old_name,
    state: row.state,
    date: row.incorporated,
    year: row.incorporated.slice(0, 4),
    status: row.status,
    capital: Number(row.paid_up_capital_inr),
    // PTC and PLC are the company-type letters inside every company number.
    type: row.company_number.slice(12, 15) === 'PTC' ? 'Private' : 'Public',
  }));
}

// A company number is six facts written back to back:
// U 16488 TG 1997 PTC 100685
export function splitNumber(company) {
  const n = company.number;
  return [
    { part: n.slice(0, 1), means: n[0] === 'L' ? 'Listed' : 'Unlisted' },
    { part: n.slice(1, 6), means: 'Industry code' },
    { part: n.slice(6, 8), means: company.state },
    { part: n.slice(8, 12), means: 'Year registered' },
    { part: n.slice(12, 15), means: `${company.type} company` },
    { part: n.slice(15), means: 'Registration no.' },
  ];
}

// Written out by hand because browsers disagree on "Sep" and "Sept".
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function formatDate(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

const rupees = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 0,
});
export const formatRupees = (amount) => rupees.format(amount);

// Lakh and crore are how the people using this page read money.
export function formatCapital(amount) {
  const short = (n) => String(Number(n.toFixed(2)));
  if (amount >= 1e7) return `₹${short(amount / 1e7)} crore`;
  if (amount >= 1e5) return `₹${short(amount / 1e5)} lakh`;
  return formatRupees(amount);
}

// ------------------------------------------------------------------- downloads

export const COLUMNS = ['company_number', 'name', 'old_name', 'state', 'incorporated', 'status', 'paid_up_capital_inr'];
export const toCells = (c) => [c.number, c.name, c.oldName, c.state, c.date, c.status, c.capital];

// Rows of cells to a file Excel can open.
export function toCsv(rows) {
  const cell = (value) => {
    let text = String(value ?? '');
    // Excel runs a cell that starts like this as a formula. The quote stops it.
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  // The first character tells Excel the file is UTF-8, so Hindi survives.
  return `\uFEFF${rows.map((row) => row.map(cell).join(',')).join('\r\n')}`;
}
