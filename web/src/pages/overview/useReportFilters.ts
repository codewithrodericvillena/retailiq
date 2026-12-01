import { useState } from 'react';

import type { Comparison } from '../../api/api-types';
import { PERIOD_PRESETS, type PeriodPreset } from '../../lib/report-periods';

export type ReportFilters = {
  preset: PeriodPreset;
  customStart: string;
  customEnd: string;
  region: string | null;
  compare: Comparison;
};

export const DEFAULT_FILTERS: ReportFilters = {
  preset: 'last-12-months',
  customStart: '',
  customEnd: '',
  region: null,
  compare: 'previous_year',
};

/** Filters live in the URL, so a view survives a reload and can be shared. */
export function useReportFilters() {
  const [filters, setFilters] = useState(() => readFilters(window.location.search));

  function updateFilters(changes: Partial<ReportFilters>) {
    const next = { ...filters, ...changes };
    setFilters(next);
    window.history.replaceState(null, '', `${window.location.pathname}${toSearch(next)}`);
  }

  return [filters, updateFilters] as const;
}

export function readFilters(search: string): ReportFilters {
  const parameters = new URLSearchParams(search);
  const preset = PERIOD_PRESETS.find((p) => p.value === parameters.get('period'))?.value;
  return {
    preset: preset ?? DEFAULT_FILTERS.preset,
    customStart: parameters.get('start') ?? '',
    customEnd: parameters.get('end') ?? '',
    region: parameters.get('region'),
    compare:
      parameters.get('compare') === 'previous_period' ? 'previous_period' : 'previous_year',
  };
}

export function toSearch(filters: ReportFilters): string {
  const parameters = new URLSearchParams();
  if (filters.preset !== DEFAULT_FILTERS.preset) parameters.set('period', filters.preset);
  if (filters.preset === 'custom') {
    parameters.set('start', filters.customStart);
    parameters.set('end', filters.customEnd);
  }
  if (filters.region) parameters.set('region', filters.region);
  if (filters.compare !== DEFAULT_FILTERS.compare) parameters.set('compare', filters.compare);
  const search = parameters.toString();
  return search ? `?${search}` : '';
}
