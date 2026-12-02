import type {
  Customers, Dataset, Finance, Inventory, InventoryQuery, Overview, ReportQuery, Sales, SalesQuery, Stores,
} from './api-types';

export type ReportApi = {
  getDataset: (signal?: AbortSignal) => Promise<Dataset>;
  getOverview: (query: ReportQuery, signal?: AbortSignal) => Promise<Overview>;
  getSales: (query: SalesQuery, signal?: AbortSignal) => Promise<Sales>;
  getInventory: (query: InventoryQuery, signal?: AbortSignal) => Promise<Inventory>;
  getCustomers: (query: ReportQuery, signal?: AbortSignal) => Promise<Customers>;
  getStores: (query: ReportQuery, signal?: AbortSignal) => Promise<Stores>;
  getFinance: (query: ReportQuery, signal?: AbortSignal) => Promise<Finance>;
};

const TIMEOUT_MS = 30_000;

/** An error whose message is safe and useful to show to the reader. */
export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function createReportApi(
  fetchResource: typeof fetch = (...args) => fetch(...args),
): ReportApi {
  async function getJson<Body>(path: string, signal?: AbortSignal): Promise<Body> {
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetchResource(path, {
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        headers: { Accept: 'application/json' },
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new ApiError(
        timeout.aborted
          ? 'The server took too long to answer. Try again.'
          : 'Cannot reach the RetailIQ server. Check that it is running.',
        0,
      );
    }
    if (!response.ok) throw new ApiError(await errorMessage(response), response.status);
    // The API validates this shape on the server before sending it.
    return (await response.json()) as Body;
  }

  function reportPath(name: string, query: Record<string, string | null>) {
    const parameters = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value) parameters.set(key, value);
    }
    return `/api/${name}?${parameters}`;
  }

  return {
    getDataset: (signal) => getJson<Dataset>('/api/dataset', signal),
    getOverview: (query, signal) => getJson<Overview>(reportPath('overview', query), signal),
    getSales: (query, signal) => getJson<Sales>(reportPath('sales', query), signal),
    getInventory: (query, signal) =>
      getJson<Inventory>(reportPath('inventory', query), signal),
    getCustomers: (query, signal) =>
      getJson<Customers>(reportPath('customers', query), signal),
    getStores: (query, signal) => getJson<Stores>(reportPath('stores', query), signal),
    getFinance: (query, signal) => getJson<Finance>(reportPath('finance', query), signal),
  };
}

async function errorMessage(response: Response): Promise<string> {
  const fallback = `The server could not complete the request (error ${response.status}).`;
  try {
    const body = (await response.json()) as { error?: { message?: unknown } } | null;
    const message = body?.error?.message;
    return typeof message === 'string' ? message : fallback;
  } catch {
    // A proxy or crash can answer without JSON; the status still tells the reader something.
    return fallback;
  }
}
