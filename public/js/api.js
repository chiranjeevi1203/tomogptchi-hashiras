// api('/path') is how the page talks to the game. On the free Firebase plan the "backend" runs in the
// browser on top of Firestore (backend.js). The Express server in server/ answers the same paths,
// so switching back to it later (e.g. for the AI chat) only means changing this file.
import { handle } from './backend.js';

export async function api(path, { method = 'GET', body } = {}) {
  return handle(path, method.toUpperCase(), body || {});
}
