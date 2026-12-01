import { keepPreviousData, skipToken, useQuery } from '@tanstack/react-query';

import type { ReportApi } from './api-client';
import type { OverviewQuery } from './api-types';

export function useDataset(api: ReportApi) {
  return useQuery({ queryKey: ['dataset'], queryFn: ({ signal }) => api.getDataset(signal) });
}

/** Pass null while the filters are unusable. The previous report stays visible on refetch. */
export function useOverview(api: ReportApi, query: OverviewQuery | null) {
  return useQuery({
    queryKey: ['overview', query],
    queryFn: query ? ({ signal }) => api.getOverview(query, signal) : skipToken,
    placeholderData: keepPreviousData,
  });
}
