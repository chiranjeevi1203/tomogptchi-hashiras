// Local server: `npm start` → http://localhost:3000
import { app } from './app.js';
import { startScheduler, TIME_SCALE } from './game.js';
import { aiStatus } from './ai.js';
import { credentialSource } from './firebase.js';

const PORT = Number(process.env.PORT || 3000);
startScheduler();
app.listen(PORT, () => {
  const ai = aiStatus();
  console.log(`TomoGPTchi running at http://localhost:${PORT}  (AI: ${ai.enabled ? ai.model : 'offline replies'}, time scale x${TIME_SCALE}, Firestore via ${credentialSource}${process.env.FIRESTORE_PREFIX ? `, prefix ${process.env.FIRESTORE_PREFIX}` : ''})`);
});
