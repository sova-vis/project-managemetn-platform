import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from './lib/store.js';
import { Language } from './lib/language.js';
import { createApp } from './lib/app.js';
import { clearOnce } from './lib/clear.js';

const env = process.env, railway = !!env.RAILWAY_PROJECT_ID;      // Railway sets this by itself
// Without a volume Railway starts every deploy with an empty disk, and all chats and accounts would be gone. Better not to start.
if (railway && !env.RAILWAY_VOLUME_MOUNT_PATH) { console.error('\n  STOPPED: this service has no volume, so everything would be lost at the next deploy.\n  In Railway: right-click the empty canvas, add a volume, choose this service, mount path /data. Then deploy again.\n'); process.exit(1); }

const store = new Store(env.DATA_DIR || env.RAILWAY_VOLUME_MOUNT_PATH || join(dirname(fileURLToPath(import.meta.url)), 'data'));
if (railway) clearOnce(store, env.RAILWAY_PUBLIC_DOMAIN);
const app = createApp({ store, makeLanguage: keys => new Language({ keys }), ...(railway && { ipHeader: 'x-real-ip' }) });
const port = Number(env.PORT) || 4300, host = env.HOST || (railway ? '0.0.0.0' : '127.0.0.1');     // only this computer, unless it is hosted
app.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is in use. The chat may already be running.` : e); process.exit(1); });
app.listen(port, host, () => {
  console.log(railway ? `The chat is running on port ${port}. Data is kept in ${store.dir}.` : `\n  The chat is running.\n  Open:  http://localhost:${port}/\n`);
  if (host !== '127.0.0.1' && !env.TEAM_PASSWORD && !store.q('SELECT 1 FROM team WHERE pass IS NOT NULL').get()) console.log('Nobody owns this app yet. Set TEAM_PASSWORD, so you can say it is yours after signing in.');
});
// A new deploy asks the old one to stop: finish what is being saved, then close the data properly.
for (const s of ['SIGTERM', 'SIGINT']) process.once(s, async () => { await app.finish(8000); store.close(); process.exit(0); });
