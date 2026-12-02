import { keepPreviousData, skipToken, useQuery } from '@tanstack/react-query';

import type { ReportApi } from './api-client';

export function useDataset(api: ReportApi) {
  return useQuery({ queryKey: ['dataset'], queryFn: ({ signal }) => api.getDataset(signal) });
}

/**
 * Load one report. The key must name everything the loader depends on. Pass a null loader
 * while the filters are unusable. The previous report stays visible while a new one loads.
 */
export function useReport<Report>(
  queryKey: readonly unknown[],
  load: ((signal: AbortSignal) => Promise<Report>) | null,
) {
  return useQuery({
    queryKey,
    queryFn: load ? ({ signal }) => load(signal) : skipToken,
    placeholderData: keepPreviousData,
  });
}
