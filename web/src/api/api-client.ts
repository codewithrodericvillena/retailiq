import type { Dataset, Overview, OverviewQuery } from './api-types';

export type ReportApi = {
  getDataset: (signal?: AbortSignal) => Promise<Dataset>;
  getOverview: (query: OverviewQuery, signal?: AbortSignal) => Promise<Overview>;
};

/** An error whose message is safe and useful to show to the reader. */
export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function createReportApi(fetchResource: typeof fetch = (...args) => fetch(...args)) {
  async function getJson<Body>(path: string, signal?: AbortSignal): Promise<Body> {
    let response: Response;
    try {
      response = await fetchResource(path, { signal, headers: { Accept: 'application/json' } });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new ApiError('Cannot reach the RetailIQ server. Check that it is running.', 0);
    }
    if (!response.ok) throw new ApiError(await errorMessage(response), response.status);
    // The API validates this shape on the server before sending it.
    return (await response.json()) as Body;
  }

  return {
    getDataset: (signal) => getJson<Dataset>('/api/dataset', signal),
    getOverview: ({ start, end, compare, region }, signal) => {
      const parameters = new URLSearchParams({ start, end, compare });
      if (region) parameters.set('region', region);
      return getJson<Overview>(`/api/overview?${parameters}`, signal);
    },
  } satisfies ReportApi;
}

async function errorMessage(response: Response): Promise<string> {
  const fallback = `The server could not complete the request (error ${response.status}).`;
  try {
    const body: unknown = await response.json();
    const hasMessage =
      typeof body === 'object' && body !== null && 'detail' in body &&
      typeof body.detail === 'string';
    return hasMessage ? (body.detail as string) : fallback;
  } catch {
    // A proxy or crash can answer without JSON; the status still tells the reader something.
    return fallback;
  }
}
