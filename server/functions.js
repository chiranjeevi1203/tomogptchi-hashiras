// Firebase Cloud Functions entry point (package.json "main").
//   api   - the Express API; Firebase Hosting rewrites /api/** to it.
//   tick  - every 5 minutes advances every pet, so stats decay while everyone is logged out.
// The Claude API key is a Secret Manager secret, only available to the api function at runtime.
import { onRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { defineSecret } from 'firebase-functions/params';
import { setGlobalOptions } from 'firebase-functions/v2';

const ANTHROPIC_API_KEY = defineSecret('ANTHROPIC_API_KEY');
setGlobalOptions({ region: 'asia-south1', maxInstances: 5 });

// Load the app lazily so deploy-time code analysis doesn't need credentials.
let appPromise;
const getApp = () => (appPromise ??= import('./app.js').then((m) => m.app));

export const api = onRequest(
  { secrets: [ANTHROPIC_API_KEY], timeoutSeconds: 120, memory: '512MiB', concurrency: 40 },
  async (req, res) => (await getApp())(req, res),
);

export const tick = onSchedule({ schedule: 'every 5 minutes', timeoutSeconds: 120 }, async () => {
  const { advanceAllPets } = await import('./game.js');
  const n = await advanceAllPets();
  console.log(`[tick] advanced ${n} pets`);
});
