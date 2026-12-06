import { buildApp } from './app.js';
import { Store } from './db.js';
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '0.0.0.0';
const store = new Store();
const app = buildApp(store);
let shuttingDown = false;

async function shutdown(signal: NodeJS.Signals) {
  if (shuttingDown) return;
  shuttingDown = true;
  const forceExit = setTimeout(() => {
    app.log.error({ signal }, 'graceful shutdown timed out');
    process.exit(1);
  }, 10_000);
  forceExit.unref();
  try {
    await app.close();
    store.db.close();
    clearTimeout(forceExit);
    process.exit(0);
  } catch (error) {
    app.log.error({ err: error, signal }, 'graceful shutdown failed');
    process.exit(1);
  }
}

process.once('SIGINT', () => { void shutdown('SIGINT'); });
process.once('SIGTERM', () => { void shutdown('SIGTERM'); });
app.listen({ port, host }).catch(error => { app.log.error(error); store.db.close(); process.exit(1); });
