// Which Firebase project holds the accounts and saved companies. These come from
// the Firebase console: Project settings > General > Your apps > Config.
//
// They are safe to publish. They only say which project to talk to. What people
// may read or change is decided by firestore.rules.
//
// Set this to null and the page hides everything to do with accounts. The search
// works as usual.
export const firebaseConfig = {
  apiKey: 'AIzaSyCarjAW0rt58yzt1Hzd-iEryiSRbehHaws',
  authDomain: 'company-57aad.firebaseapp.com',
  projectId: 'company-57aad',
  appId: '1:452046039927:web:7818ee808523a7ceef8f72',
};
