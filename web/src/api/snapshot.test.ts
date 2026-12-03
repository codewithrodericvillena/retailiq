import { afterEach, describe, expect, it, vi } from 'vitest';

import { createSnapshotFetch, snapshotPath } from './snapshot';

describe('snapshotPath', () => {
  it('names a file after the report and its choices, in a fixed order', () => {
    expect(snapshotPath('/api/sales?start=2025-12-01&end=2026-11-30&compare=previous_period'))
      .toBe('snapshot/sales/compare-previous_period_end-2026-11-30_start-2025-12-01.json');
    expect(snapshotPath('/api/sales?end=2026-11-30&compare=previous_period&start=2025-12-01'))
      .toBe(snapshotPath('/api/sales?start=2025-12-01&end=2026-11-30&compare=previous_period'));
  });

  it('keeps categories with punctuation apart and safe to use as a file name', () => {
    const path = snapshotPath('/api/inventory?category=Health%20%26%20Beauty&start=a&end=b');
    expect(path).toBe('snapshot/inventory/category-Health-Beauty_end-b_start-a.json');
  });

  it('ignores empty choices, as the API client does', () => {
    expect(snapshotPath('/api/overview?start=a&region=')).toBe(snapshotPath('/api/overview?start=a'));
  });

  it('has a name for a report with no choices', () => {
    expect(snapshotPath('/api/dataset')).toBe('snapshot/dataset/default.json');
  });
});

describe('createSnapshotFetch', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reads the saved file under the site address', async () => {
    const saved = new Response('{}', { headers: { 'content-type': 'application/json' } });
    const get = vi.fn().mockResolvedValue(saved);
    vi.stubGlobal('fetch', get);
    await createSnapshotFetch('/retailiq/')('/api/dataset');
    expect(get.mock.calls[0]?.[0]).toBe('/retailiq/snapshot/dataset/default.json');
  });

  it.each([
    ['a missing file', new Response('missing', { status: 404 })],
    ['a page standing in for it', new Response('<html>', { headers: { 'content-type': 'text/html' } })],
  ])('answers %s with the usual error shape', async (_name, response) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
    const answer = await createSnapshotFetch('/')('/api/sales?start=a');
    expect(answer.status).toBe(404);
    expect(await answer.json()).toMatchObject({ error: { code: 'not_in_snapshot' } });
  });
});
