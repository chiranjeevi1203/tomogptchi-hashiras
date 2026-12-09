// One Firebase Admin app for the whole server: verifies Google sign-in tokens and talks to Firestore.
// Credentials are read on the server only, never sent to the browser:
//   FIREBASE_SERVICE_ACCOUNT_JSON  the service-account JSON itself (handy on hosting platforms), or
//   FIREBASE_SERVICE_ACCOUNT       path to the JSON file (default: secrets/firebase-admin.json), or
//   Google Cloud default credentials when running on Google Cloud.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp, cert, applicationDefault, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'tomogptchi-hashiras';

function credential() {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) return { cred: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)), source: 'env JSON' };
  const file = path.resolve(root, process.env.FIREBASE_SERVICE_ACCOUNT || 'secrets/firebase-admin.json');
  if (fs.existsSync(file)) return { cred: cert(JSON.parse(fs.readFileSync(file, 'utf8'))), source: path.relative(root, file) };
  return { cred: applicationDefault(), source: 'Google default credentials' };
}

const { cred, source } = credential();
export const credentialSource = source;
export const firebaseApp = getApps()[0] || initializeApp({ credential: cred, projectId: FIREBASE_PROJECT_ID });
export const firestore = getFirestore(firebaseApp);
firestore.settings({ ignoreUndefinedProperties: true });

// FIRESTORE_PREFIX lets tests use separate collections (e.g. "test_") in the same database.
const PREFIX = process.env.FIRESTORE_PREFIX || '';
export const col = (name) => firestore.collection(PREFIX + name);
