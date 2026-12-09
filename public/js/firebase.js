// Firebase in the browser: Auth (Google + demo sign-in) and Firestore.
// This web config is public by design: it only identifies the Firebase project. Access to data is
// controlled by Firestore security rules (firestore.rules), not by hiding this config.
const VERSION = '13.4.0';
export const firebaseConfig = {
  apiKey: 'AIzaSyAMe4LVxkZ04eGWMKjXUg5Xybo_tPEug10',
  authDomain: 'tomogptchi-hashiras.firebaseapp.com',
  projectId: 'tomogptchi-hashiras',
  storageBucket: 'tomogptchi-hashiras.firebasestorage.app',
  messagingSenderId: '1050591784538',
  appId: '1:1050591784538:web:16ce341b3b268ba505b263',
  measurementId: 'G-XTQDWCMKNB',
};

// Optional App Check (reCAPTCHA v3). If App Check is enforced for Firebase AI Logic in the console, put the
// reCAPTCHA v3 *site* key here (it is public by design; the secret key stays in the Firebase console).
// Leave empty when App Check is not enforced.
export const APP_CHECK_SITE_KEY = '';

let ready;
function load() {
  ready ??= (async () => {
    const [{ initializeApp }, A, F] = await Promise.all([
      import(`https://www.gstatic.com/firebasejs/${VERSION}/firebase-app.js`),
      import(`https://www.gstatic.com/firebasejs/${VERSION}/firebase-auth.js`),
      import(`https://www.gstatic.com/firebasejs/${VERSION}/firebase-firestore.js`),
    ]);
    const app = initializeApp(firebaseConfig);
    if (APP_CHECK_SITE_KEY) {
      try {
        const AC = await import(`https://www.gstatic.com/firebasejs/${VERSION}/firebase-app-check.js`);
        AC.initializeAppCheck(app, { provider: new AC.ReCaptchaV3Provider(APP_CHECK_SITE_KEY), isTokenAutoRefreshEnabled: true });
      } catch (err) { console.warn('[app-check] not started', err); }
    }
    const auth = A.getAuth(app);
    const db = F.getFirestore(app);
    // Resolves once Firebase has restored any saved sign-in from a previous visit.
    const authReady = new Promise((resolve) => { const off = A.onAuthStateChanged(auth, () => { off(); resolve(); }); });
    return { A, F, app, auth, db, authReady };
  })();
  return ready;
}

export const fb = load;

// Opens the Google popup and signs in; returns the Firebase ID token (used by a server, if one is added later).
export async function googleIdToken() {
  const { A, auth } = await load();
  const provider = new A.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await A.signInWithPopup(auth, provider);
  return cred.user.getIdToken();
}

// Demo keeper: an anonymous Firebase account that lives in this browser.
export async function signInDemo() {
  const { A, auth } = await load();
  await A.signInAnonymously(auth);
}

export async function firebaseSignOut() {
  try { const { A, auth } = await load(); await A.signOut(auth); } catch { /* not loaded */ }
}

export function friendlyAuthError(err) {
  const code = err?.code || '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return 'Sign-in was cancelled.';
  if (code === 'auth/popup-blocked') return 'Your browser blocked the Google popup. Allow popups for this site and try again.';
  if (code === 'auth/unauthorized-domain') return 'This website address is not yet allowed in Firebase (Authentication → Settings → Authorized domains).';
  if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') return 'This sign-in method is not enabled in Firebase yet (Authentication → Sign-in method).';
  if (code === 'auth/network-request-failed') return 'Network error. Check your connection and try again.';
  return err?.message || 'Google sign-in failed.';
}
