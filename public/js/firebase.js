// Connects to Firebase, but only when someone needs an account. Searching never
// waits for it.
import { firebaseConfig } from './firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/13.5.1';

export const accountsOn = Boolean(firebaseConfig);

let loading = null;
// The first call loads Firebase. Later calls get the same one back.
export function loadFirebase() {
  loading ??= connect().catch((error) => { loading = null; throw error; });
  return loading;
}

async function connect() {
  const [{ initializeApp }, auth, store] = await Promise.all([
    import(`${SDK}/firebase-app.js`),
    import(`${SDK}/firebase-auth.js`),
    // "Lite" has no live updates or offline copy. It is a quarter of the size,
    // and it fails at once when offline, so the page can say "not saved".
    import(`${SDK}/firebase-firestore-lite.js`),
  ]);
  const { emulators, ...config } = firebaseConfig;
  const app = initializeApp(config);
  const session = auth.getAuth(app);
  const db = store.getFirestore(app);
  if (emulators && !session.emulatorConfig) {
    auth.connectAuthEmulator(session, emulators.auth, { disableWarnings: true });
    store.connectFirestoreEmulator(db, ...emulators.firestore);
  }
  session.useDeviceLanguage(); // for the emails it sends
  await session.authStateReady();
  return { auth, store, session, db };
}
