// Who is signed in, and the companies they saved. The windows for signing in are
// in account-dialogs.js.
import { $, toast } from './dom.js';
import { accountsOn, loadFirebase } from './firebase.js';
import { openSignIn } from './account-dialogs.js';

const MAX_SAVED = 500; // firestore.rules has the same limit
const REMEMBER = 'company-search:email';

// state is 'out', 'loading', 'in', or 'failed' (signed in, but the list didn't
// load). saved holds number -> { name, note, savedAt }, as in the database.
export const account = { state: 'out', uid: null, email: null, saved: new Map() };

let redraw = () => {};
let asked; // whose list was asked for last
let answer; // the promise of that list

export async function startAccount(onChange) {
  redraw = onChange;
  if (!accountsOn) return;
  $('saved-button').hidden = false;
  $('account-button').hidden = false;
  // Someone who was signed in last time: load Firebase now. Everyone else only
  // loads it when they press "Sign in".
  const email = localStorage.getItem(REMEMBER);
  if (!email) return;
  Object.assign(account, { state: 'loading', email });
  showAccount();
  try { await connectAccount(); } catch {
    account.state = 'failed';
    showAccount();
  }
}

export async function connectAccount() {
  const firebase = await loadFirebase();
  if (!connectAccount.done) {
    connectAccount.done = true;
    // Also runs when they sign out in another tab.
    firebase.auth.onAuthStateChanged(firebase.session, useUser);
    document.addEventListener('visibilitychange', refreshSaved);
  }
  await useUser(firebase.session.currentUser);
  return firebase;
}

// Makes the page show this person. Asking twice for the same person waits for
// the first answer.
export function useUser(user) {
  const uid = user?.uid ?? null;
  if (uid !== asked) { asked = uid; answer = readUser(user); }
  return answer;
}

async function readUser(user) {
  Object.assign(account, {
    state: user ? 'loading' : 'out', uid: user?.uid ?? null, email: user?.email ?? null, saved: new Map(),
  });
  if (user) localStorage.setItem(REMEMBER, user.email);
  else localStorage.removeItem(REMEMBER);
  showAccount();
  if (user) await loadSaved();
}

export async function loadSaved() {
  try {
    if (!account.uid) await connectAccount();
    else {
      account.saved = await readSaved();
      account.state = 'in';
    }
  } catch { account.state = 'failed'; }
  showAccount();
}

async function readSaved() {
  const { store } = await loadFirebase();
  const saved = (await store.getDoc(await myDocument())).data()?.saved ?? {};
  return new Map(Object.entries(saved));
}

// Coming back to this tab picks up what was saved on another device.
let lastRefresh = Date.now();
async function refreshSaved() {
  if (document.hidden || account.state !== 'in' || Date.now() - lastRefresh < 30_000) return;
  if (document.activeElement?.id === 'note') return; // don't disturb a note being typed
  lastRefresh = Date.now();
  try {
    const { uid } = account;
    const saved = await readSaved();
    if (uid !== account.uid || JSON.stringify([...saved]) === JSON.stringify([...account.saved])) return;
    account.saved = saved;
    showAccount();
  } catch { /* the list on screen is still right as far as we know */ }
}

function showAccount() {
  $('account-label').textContent = account.email ?? 'Sign in';
  $('account-button').title = account.email ?? '';
  $('saved-count').textContent = account.state === 'in' ? account.saved.size : '';
  redraw();
}

// ---------------------------------------------------------- saving and removing

// Everything a person saved is one document, so opening the page costs one read
// however many companies are in it, and saving a whole list is one write.
export async function myDocument() {
  const { store, db } = await loadFirebase();
  return store.doc(db, 'companySearch', account.uid);
}

// The page only needs the number. The name and a plain date are there so that
// anyone looking at the database can read it.
const entryFor = ({ number, name }, note = '') => ({
  name, note, savedAt: account.saved.get(number)?.savedAt ?? new Date().toISOString(),
});

// Saves companies that aren't saved yet. Signed out? Sign in first, then save.
export async function saveCompanies(companies) {
  if (account.state === 'out') {
    const what = companies.length === 1 ? companies[0].name : `${companies.length} companies`;
    openSignIn(`Sign in to save ${what}.`, async () => {
      if (await saveCompanies(companies)) {
        toast(companies.length === 1 ? 'Company saved' : `${companies.length} companies saved`);
        $('save')?.focus({ preventScroll: true });
      }
    });
    return false;
  }
  return attempt(async (firebase) => {
    const fresh = companies.filter(({ number }) => !account.saved.has(number));
    if (account.saved.size + fresh.length > MAX_SAVED) {
      throw new Error(`You can save up to ${MAX_SAVED} companies. Remove some first.`);
    }
    if (fresh.length) await write(firebase, Object.fromEntries(fresh.map((company) => [company.number, entryFor(company)])));
  });
}

export const saveNote = (company, note) => attempt((firebase) => write(firebase, {
  [company.number]: entryFor(company, note),
}), () => {}); // no redraw, or the box would lose the cursor

// Puts back what was removed, notes included.
export const putBack = (entries) => attempt((firebase) => write(firebase, entries));

async function write({ store }, entries) {
  await store.setDoc(await myDocument(), { saved: entries }, { merge: true });
  Object.entries(entries).forEach(([number, entry]) => account.saved.set(number, entry));
}

export async function removeCompanies(companies) {
  return attempt(async ({ store }) => {
    const gone = companies.map(({ number }) => [`saved.${number}`, store.deleteField()]);
    await store.updateDoc(await myDocument(), Object.fromEntries(gone));
    companies.forEach(({ number }) => account.saved.delete(number));
  });
}

// Runs one change. It waits until the list has loaded, so a change is never made
// on top of a list we haven't seen, and nothing on the page moves until Firebase
// has confirmed it.
async function attempt(change, after = showAccount) {
  try {
    if (account.state === 'failed') await loadSaved();
    await answer;
    if (account.state !== 'in') throw new Error('Your saved companies didn’t load. Check your connection and try again.');
    await change(await loadFirebase());
    after();
    return true;
  } catch (error) {
    toast(sayWhy(error));
    return false;
  }
}

// ---------------------------------------------------------------- what went wrong

const NO_MATCH = 'That email and password don’t match an account.';
const SAY = {
  // Firebase uses the first one. It uses the other two if "email enumeration
  // protection" is switched off in the project. Either way we say the same, so
  // nobody can use this to find out who has an account.
  'auth/invalid-credential': NO_MATCH,
  'auth/user-not-found': NO_MATCH,
  'auth/wrong-password': NO_MATCH,
  'auth/user-disabled': 'This account has been switched off.',
  'auth/email-already-in-use': 'There is already an account with this email. Sign in instead.',
  'auth/invalid-email': 'Enter an email address, like name@example.com.',
  'auth/weak-password': 'Choose a longer password.',
  'auth/password-does-not-meet-requirements': 'Choose a stronger password.',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes, or reset your password.',
  'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this page and try again.',
  'auth/popup-closed-by-user': '',
  'auth/cancelled-popup-request': '',
  'auth/user-mismatch': 'That is a different Google account. Choose the one you are signed in with.',
  'auth/unauthorized-domain': 'Signing in with Google isn’t set up for this web address yet. Use your email instead.',
  'auth/configuration-not-found': 'Accounts aren’t switched on yet. Searching still works.',
  'auth/operation-not-allowed': 'This way of signing in isn’t switched on yet.',
  'auth/network-request-failed': 'You seem to be offline. Check your connection and try again.',
  'permission-denied': 'That wasn’t allowed. Sign out, sign in again and retry.',
  'resource-exhausted': 'Accounts have reached today’s limit. Searching still works.',
  unavailable: 'You seem to be offline. Check your connection and try again.',
};

export const isWrongPassword = (error) => SAY[error.code] === NO_MATCH;

export function sayWhy(error) {
  if (error.code in SAY) return SAY[error.code];
  if (!navigator.onLine || /import|fetch/i.test(error.message)) return SAY.unavailable;
  if (error.code) {
    console.error(error);
    return 'Accounts aren’t working right now. Searching still works.';
  }
  return error.message;
}
