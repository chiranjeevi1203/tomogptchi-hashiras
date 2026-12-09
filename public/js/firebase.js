// Firebase Auth (Google sign-in) for the browser.
// This web config is public by design: it only identifies the Firebase project.
// Secrets (the Claude API key, Firebase service account) live only on the server.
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

let ready;
function load() {
  ready ??= (async () => {
    const [{ initializeApp }, A] = await Promise.all([
      import(`https://www.gstatic.com/firebasejs/${VERSION}/firebase-app.js`),
      import(`https://www.gstatic.com/firebasejs/${VERSION}/firebase-auth.js`),
    ]);
    const app = initializeApp(firebaseConfig);
    const auth = A.getAuth(app);
    return { A, auth };
  })();
  return ready;
}

// Opens the Google popup and returns a Firebase ID token for the server to verify.
export async function googleIdToken() {
  const { A, auth } = await load();
  const provider = new A.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await A.signInWithPopup(auth, provider);
  return cred.user.getIdToken();
}

export async function firebaseSignOut() {
  try { const { A, auth } = await load(); await A.signOut(auth); } catch { /* not loaded */ }
}

export function friendlyAuthError(err) {
  const code = err?.code || '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return 'Sign-in was cancelled.';
  if (code === 'auth/popup-blocked') return 'Your browser blocked the Google popup. Allow popups for this site and try again.';
  if (code === 'auth/unauthorized-domain') return 'This website address is not yet allowed in Firebase (Authentication → Settings → Authorized domains).';
  if (code === 'auth/operation-not-allowed') return 'Google sign-in is not enabled in Firebase yet (Authentication → Sign-in method → Google).';
  if (code === 'auth/network-request-failed') return 'Network error. Check your connection and try again.';
  return err?.message || 'Google sign-in failed.';
}
