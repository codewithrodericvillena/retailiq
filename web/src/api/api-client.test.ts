import { describe, expect, it, vi } from 'vitest';

import { createReportApi } from './api-client';

const query = { start: '2026-01-01', end: '2026-01-31', compare: 'previous_year' } as const;

const answer = (status: number, body: string) =>
  vi.fn<typeof fetch>(async () => new Response(body, { status }));

describe('report API client', () => {
  it('sends only the filters that are set', async () => {
    const fetchResource = answer(200, '{}');

    await createReportApi(fetchResource).getSales({
      ...query, region: null, category: 'Home & Kitchen', grain: null,
    });

    expect(fetchResource.mock.calls[0]?.[0]).toBe(
      '/api/sales?start=2026-01-01&end=2026-01-31&compare=previous_year'
        + '&category=Home+%26+Kitchen',
    );
  });

  it("shows the server's message", async () => {
    const body = JSON.stringify({ error: { code: 'x', message: 'Unknown region.' } });
    const api = createReportApi(answer(422, body));

    await expect(api.getDataset()).rejects.toMatchObject({
      message: 'Unknown region.', status: 422,
    });
  });

  it('names the status when the answer is not JSON', async () => {
    const api = createReportApi(answer(502, '<html>'));

    await expect(api.getDataset()).rejects.toThrow('error 502');
  });

  it('explains an unreachable server', async () => {
    const api = createReportApi(async () => {
      throw new TypeError('fetch failed');
    });

    await expect(api.getDataset()).rejects.toThrow('Cannot reach the RetailIQ server');
  });
});
