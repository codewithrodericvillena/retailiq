// Completes `vite build --mode demo`: adds the saved reports, and a 404 page that is the app
// itself, because GitHub Pages has no rewrite rules and a reload of /retailiq/sales needs it.
import { copyFileSync, cpSync, existsSync } from 'node:fs';

const built = 'dist-demo';
const reports = 'snapshot-data/snapshot';

if (!existsSync(reports)) {
  throw new Error(`${reports} not found. Run scripts/export-snapshot.mjs first.`);
}
cpSync(reports, `${built}/snapshot`, { recursive: true });
copyFileSync(`${built}/index.html`, `${built}/404.html`);
