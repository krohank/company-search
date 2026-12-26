// The windows for signing in, creating an account, resetting a password, and
// looking after the account.
import { $, toast } from './dom.js';
import {
  account, connectAccount, useUser, myDocument, sayWhy, isWrongPassword,
} from './account.js';

const MIN_PASSWORD = 10;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// One window does three jobs.
const MODES = {
  signIn: { title: 'Sign in', button: 'Sign in', busy: 'Signing in…', ask: 'New here?', other: 'create', otherText: 'Create an account' },
  create: { title: 'Create an account', button: 'Create account', busy: 'Creating account…', ask: 'Already have an account?', other: 'signIn', otherText: 'Sign in' },
  reset: { title: 'Reset your password', button: 'Send reset link', busy: 'Sending…', ask: 'Remembered it?', other: 'signIn', otherText: 'Sign in' },
};
let mode = 'signIn';
let afterSignIn = null;

export function openSignIn(reason = '', then = null) {
  afterSignIn = then;
  $('sign-in-reason').textContent = reason;
  $('sign-in-reason').hidden = !reason;
  setMode('signIn');
  $('sign-in').showModal();
  $('email').focus();
  // Load Firebase while they type. The Google window also has to open straight
  // from the click, or browsers block it, so that button waits for it.
  $('google').disabled = true;
  connectAccount().then(() => { $('google').disabled = false; }, (error) => showErrors($('sign-in-form'), { '': sayWhy(error) }));
}

function setMode(next) {
  mode = next;
  const { title, button, ask, otherText } = MODES[mode];
  $('sign-in-title').textContent = title;
  $('sign-in-submit').textContent = button;
  $('switch-text').textContent = ask;
  $('switch-mode').textContent = otherText;
  $('with-google').hidden = mode === 'reset';
  $('password-field').hidden = mode === 'reset';
  $('password-hint').hidden = mode !== 'create';
  $('forgot').hidden = mode !== 'signIn';
  $('reset-sent').hidden = true;
  $('password').autocomplete = mode === 'create' ? 'new-password' : 'current-password';
  showErrors($('sign-in-form'), {});
}

async function signedIn(user, message) {
  await useUser(user);
  const next = afterSignIn;
  $('sign-in').close();
  if (next) await next();
  else toast(message);
}

// -------------------------------------------------------------------- forms

// Puts each message under its own field, and moves to the first one.
function showErrors(form, errors) {
  let first = null;
  for (const slot of form.querySelectorAll('[data-error]')) {
    const field = slot.dataset.error && form.elements[slot.dataset.error];
    const message = errors[slot.dataset.error] || '';
    slot.textContent = message;
    slot.hidden = !message;
    if (field) field.setAttribute('aria-invalid', String(Boolean(message)));
    if (message && field && !first) first = field;
  }
  first?.focus();
}

// Runs a form: checks it, shows it is busy, then says what went wrong, if anything.
function wireForm(form, busyText, check, run) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('[type=submit]');
    if (button.disabled) return;
    const errors = Object.fromEntries(Object.entries(check(form.elements)).filter(([, message]) => message));
    showErrors(form, errors);
    if (Object.keys(errors).length) return;
    const label = button.textContent;
    button.disabled = true;
    button.textContent = busyText();
    try { await run(form.elements, await connectAccount()); } catch (error) {
      showErrors(form, { '': sayWhy(error) });
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  });
}

function hidePasswords(form) {
  for (const button of form.querySelectorAll('.show-password')) {
    form.elements[button.dataset.for].type = 'password';
    button.textContent = 'Show';
  }
}

function checkNew(password) {
  if (!password) return 'Choose a password.';
  const missing = MIN_PASSWORD - [...password].length;
  return missing > 0 ? `Add ${missing} more character${missing === 1 ? '' : 's'}. It needs at least ${MIN_PASSWORD}.` : '';
}

const usesPassword = (user) => user.providerData.some(({ providerId }) => providerId === 'password');

// Changing a password or deleting an account needs proof that it is still them.
function proveItIsYou({ auth, session }, password) {
  const user = session.currentUser;
  return usesPassword(user)
    ? auth.reauthenticateWithCredential(user, auth.EmailAuthProvider.credential(user.email, password))
    : auth.reauthenticateWithPopup(user, new auth.GoogleAuthProvider());
}
const wrongPassword = (message) => (error) => {
  throw isWrongPassword(error) ? new Error(message) : error;
};

// ------------------------------------------------------------------- wiring

// A message inside the account window. (The one at the bottom of the page would
// be behind it.)
function say(text) {
  $('account-said').textContent = text;
  $('account-said').hidden = !text;
}

async function openAccount() {
  $('account-email').textContent = account.email;
  $('account').showModal();
  try {
    const { session } = await connectAccount();
    const user = session.currentUser;
    if (!user) { $('account').close(); openSignIn(); return; }
    $('confirm-email').hidden = user.emailVerified;
    $('change-password').hidden = !usesPassword(user);
    $('delete-password').hidden = !usesPassword(user);
  } catch (error) { say(sayWhy(error)); }
}

export function wireDialogs() {
  $('account-button').addEventListener('click', () => (account.state === 'out' ? openSignIn() : openAccount()));
  $('switch-mode').addEventListener('click', () => { setMode(MODES[mode].other); $('email').focus(); });
  $('forgot').addEventListener('click', () => { setMode('reset'); $('email').focus(); });

  $('google').addEventListener('click', async () => {
    showErrors($('sign-in-form'), {});
    try {
      const { auth, session } = await connectAccount();
      const { user } = await auth.signInWithPopup(session, new auth.GoogleAuthProvider());
      await signedIn(user, 'Signed in');
    } catch (error) { showErrors($('sign-in-form'), { '': sayWhy(error) }); }
  });

  wireForm($('sign-in-form'), () => MODES[mode].busy,
    ({ email, password }) => ({
      email: EMAIL.test(email.value.trim()) ? '' : 'Enter an email address, like name@example.com.',
      password: (mode === 'create' && checkNew(password.value)) || (mode === 'signIn' && !password.value && 'Enter your password.'),
    }),
    async ({ email, password }, { auth, session }) => {
      const address = email.value.trim();
      if (mode === 'reset') {
        await auth.sendPasswordResetEmail(session, address).catch((error) => { if (!isWrongPassword(error)) throw error; });
        $('reset-sent').textContent = `If there is an account for ${address}, a link to choose a new password is on its way. Look in spam too.`;
        $('reset-sent').hidden = false;
      } else if (mode === 'create') {
        const { user } = await auth.createUserWithEmailAndPassword(session, address, password.value);
        // If this email fails to send, the account window offers it again.
        auth.sendEmailVerification(user).catch(() => {});
        await signedIn(user, 'Account created. Open the email we sent you to confirm it.');
      } else {
        const { user } = await auth.signInWithEmailAndPassword(session, address, password.value);
        await signedIn(user, 'Signed in');
      }
    });

  $('send-again').addEventListener('click', async () => {
    try {
      const { auth, session } = await connectAccount();
      await session.currentUser.reload(); // they may have confirmed it already
      $('confirm-email').hidden = session.currentUser.emailVerified;
      if (session.currentUser.emailVerified) { say('Your email is confirmed.'); return; }
      await auth.sendEmailVerification(session.currentUser);
      say('Email sent. Look in spam too.');
    } catch (error) { say(sayWhy(error)); }
  });

  $('sign-out').addEventListener('click', async () => {
    try {
      const { auth, session } = await connectAccount();
      await auth.signOut(session);
      await useUser(null);
      $('account').close();
      toast('Signed out');
    } catch (error) { say(sayWhy(error)); }
  });

  wireForm($('password-form'), () => 'Changing password…',
    ({ current, replacement }) => ({
      current: !current.value && 'Enter the password you use now.',
      replacement: checkNew(replacement.value),
    }),
    async ({ current, replacement }, firebase) => {
      await proveItIsYou(firebase, current.value).catch(wrongPassword('That isn’t your current password.'));
      await firebase.auth.updatePassword(firebase.session.currentUser, replacement.value);
      $('account').close();
      toast('Password changed');
    });

  wireForm($('delete-form'), () => 'Deleting account…',
    ({ confirm }) => ({ confirm: !$('delete-password').hidden && !confirm.value && 'Enter your password to delete the account.' }),
    async ({ confirm }, firebase) => {
      const { auth, store, session } = firebase;
      await proveItIsYou(firebase, confirm.value).catch(wrongPassword('That isn’t your password.'));
      // The list goes first: without the account, nobody is allowed to delete it.
      await store.deleteDoc(await myDocument());
      await auth.deleteUser(session.currentUser);
      await useUser(null);
      $('account').close();
      toast('Account deleted');
    });

  for (const button of document.querySelectorAll('.show-password')) {
    button.addEventListener('click', () => {
      const field = $(button.dataset.for);
      const hidden = field.type === 'password';
      field.type = hidden ? 'text' : 'password';
      button.textContent = hidden ? 'Hide' : 'Show';
    });
  }

  for (const dialog of [$('sign-in'), $('account')]) {
    dialog.querySelector('.close').addEventListener('click', () => dialog.close());
    // A click on the dark area around the window closes it.
    dialog.addEventListener('mousedown', (event) => { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener('close', () => {
      afterSignIn = null;
      say('');
      dialog.querySelectorAll('form').forEach((form) => {
        form.reset();
        hidePasswords(form);
        showErrors(form, {});
      });
      dialog.querySelectorAll('details').forEach((part) => { part.open = false; });
    });
  }
}
