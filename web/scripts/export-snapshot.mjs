// Saves every report the dashboard can show as a JSON file, for the static demo.
//
// It uses the dashboard's own API client and period rules against a running
// `python -m retailiq serve`, so a saved file is exactly what the server would have sent.
// Files that already exist are skipped, so an interrupted export can be started again.
//
//   node scripts/export-snapshot.mjs [output-dir] [api-url]
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { argv } from 'node:process';

import { createReportApi } from '../src/api/api-client.ts';
import { snapshotPath } from '../src/api/snapshot.ts';
import { FIXED_PRESETS, presetRange } from '../src/lib/report-periods.ts';

const outputDir = argv[2] ?? 'snapshot-data';
const apiUrl = argv[3] ?? 'http://127.0.0.1:8000';
// One at a time: the client gives up after 30 s, and heavy reports are slow when shared.
const WORKERS = 1;
const ATTEMPTS = 5;
const PAUSE_MS = 5000;
const GRAINS = ['day', 'month', 'year'];
const COMPARISONS = ['previous_year', 'previous_period'];

const fileFor = (url) => join(outputDir, snapshotPath(url));

async function save(url, text) {
  const file = fileFor(url);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, text);
}

/** The client's own requests, sent to the live server, with every answer saved. */
async function recordingFetch(path, init) {
  const response = await fetch(apiUrl + path, init);
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  const text = await response.text();
  await save(path, text);
  return new Response(text, { headers: { 'content-type': 'application/json' } });
}

const api = createReportApi(recordingFetch);

const urlFor = (name, query) => {
  const choices = Object.entries(query).filter(([, value]) => value);
  return `/api/${name}?${new URLSearchParams(choices)}`;
};

async function retry(task) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      if (attempt === ATTEMPTS) throw error;
      console.warn(`Retrying after: ${error.message}`);
      await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    }
  }
}

/** A report with no grain asked for is charted by the server's default, which is also a grain. */
async function saveSalesWithGrains(query) {
  const urls = [null, ...GRAINS].map((grain) => urlFor('sales', { ...query, grain }));
  if (urls.every((url) => existsSync(fileFor(url)))) return;
  const report = await retry(() => api.getSales({ ...query, grain: null }));
  const defaultUrl = urlFor('sales', { ...query, grain: report.granularity });
  await save(defaultUrl, JSON.stringify(report));
  for (const grain of GRAINS.filter((choice) => choice !== report.granularity)) {
    await retry(() => api.getSales({ ...query, grain }));
  }
}

async function saveOnce(name, query, load) {
  if (!existsSync(fileFor(urlFor(name, query)))) await retry(load);
}

const dataset = await retry(() => api.getDataset());
if (!dataset.first_date || !dataset.last_date) throw new Error('The warehouse has no data.');
const available = { start: dataset.first_date, end: dataset.last_date };

const tasks = [];
for (const { value: preset } of FIXED_PRESETS) {
  for (const region of [null, ...dataset.regions]) {
    for (const compare of COMPARISONS) {
      const query = { ...presetRange(preset, available), region, compare };
      tasks.push(
        () => saveOnce('overview', query, () => api.getOverview(query)),
        () => saveOnce('customers', query, () => api.getCustomers(query)),
        () => saveOnce('stores', query, () => api.getStores(query)),
        () => saveOnce('finance', query, () => api.getFinance(query)),
      );
      for (const category of [null, ...dataset.categories]) {
        const withCategory = { ...query, category };
        tasks.push(
          () => saveOnce('inventory', withCategory, () => api.getInventory(withCategory)),
          () => saveSalesWithGrains(withCategory),
        );
      }
    }
  }
}

console.log(`${tasks.length} report groups to check, ${WORKERS} at a time.`);
let done = 0;
async function work() {
  for (let task = tasks.shift(); task; task = tasks.shift()) {
    await task();
    done += 1;
    if (done % 50 === 0) console.log(`${done} done, ${tasks.length} left`);
  }
}
await Promise.all(Array.from({ length: WORKERS }, work));

// The page that lists the filters reads the dataset, so it is saved last and only when all else is.
await save('/api/dataset', JSON.stringify(dataset));
console.log(`Saved to ${outputDir}.`);
