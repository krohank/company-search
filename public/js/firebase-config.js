// Which Firebase project holds the accounts and saved companies. These come from
// the Firebase console: Project settings > General > Your apps > Config.
//
// They are safe to publish. They only say which project to talk to. What people
// may read or change is decided by firestore.rules.
//
// Set this to null and the page hides everything to do with accounts. The search
// works as usual.
export const firebaseConfig = {
  apiKey: 'AIzaSyA6ymGuwaQ1uOKV_hRQIXrLaZDjRbC5q7g',
  authDomain: 'billing-eab18.firebaseapp.com',
  projectId: 'billing-eab18',
  appId: '1:943425312785:web:df617fd722720e5a8639b0',
};
