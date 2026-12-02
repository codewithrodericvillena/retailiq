/** Filters and view choices live in the URL, so a view survives a reload and can be shared. */
import { useSearchParams } from 'react-router';

import type { Comparison } from '../api/api-types';
import { PERIOD_PRESETS, type PeriodPreset } from '../lib/report-periods';
import type { Sort } from '../ui';

export type ReportFilters = {
  preset: PeriodPreset;
  customStart: string;
  customEnd: string;
  region: string | null;
  compare: Comparison;
  /** Used by the sales and inventory pages. */
  category: string | null;
};

const DEFAULT_PRESET: PeriodPreset = 'last-12-months';

/** Filters that follow the reader from page to page. */
const SHARED_KEYS = ['period', 'start', 'end', 'region', 'compare'];

export function useReportFilters() {
  const [parameters, setParameters] = useSearchParams();
  const filters = readFilters(parameters);

  function updateFilters(changes: Partial<ReportFilters>) {
    setParameters(writeFilters(parameters, { ...filters, ...changes }), { replace: true });
  }

  function resetFilters() {
    updateFilters(readFilters(new URLSearchParams()));
  }

  const isFiltered =
    filters.preset !== DEFAULT_PRESET || filters.compare !== 'previous_year'
    || filters.region !== null || filters.category !== null;

  return { filters, updateFilters, resetFilters, isFiltered };
}

/** One view choice, such as how a table is sorted. Unknown values fall back to the default. */
export function useUrlOption<Value extends string>(
  key: string,
  allowed: readonly Value[],
  fallback: Value,
) {
  const [parameters, setParameters] = useSearchParams();
  const value = allowed.find((option) => option === parameters.get(key)) ?? fallback;

  function setValue(next: Value) {
    const updated = new URLSearchParams(parameters);
    if (next === fallback) updated.delete(key);
    else updated.set(key, next);
    setParameters(updated, { replace: true });
  }

  return [value, setValue] as const;
}

/** A table's sort column and direction, changed together in one address update. */
export function useUrlSort<Key extends string>(
  allowed: readonly Key[],
  fallback: Key,
  /** Address parameters, when a page has more than one sortable table. */
  { column = 'sort', direction = 'order' } = {},
) {
  const [parameters, setParameters] = useSearchParams();
  const sort: Sort = {
    key: allowed.find((key) => key === parameters.get(column)) ?? fallback,
    direction: parameters.get(direction) === 'ascending' ? 'ascending' : 'descending',
  };

  function setSort(next: Sort) {
    const updated = new URLSearchParams(parameters);
    if (next.key === fallback) updated.delete(column);
    else updated.set(column, next.key);
    if (next.direction === 'descending') updated.delete(direction);
    else updated.set(direction, next.direction);
    setParameters(updated, { replace: true });
  }

  return [sort, setSort] as const;
}

export function readFilters(parameters: URLSearchParams): ReportFilters {
  const preset = PERIOD_PRESETS.find((p) => p.value === parameters.get('period'))?.value;
  return {
    preset: preset ?? DEFAULT_PRESET,
    customStart: parameters.get('start') ?? '',
    customEnd: parameters.get('end') ?? '',
    region: parameters.get('region'),
    compare:
      parameters.get('compare') === 'previous_period' ? 'previous_period' : 'previous_year',
    category: parameters.get('category'),
  };
}

/** Rewrite the filter parameters, leaving view choices in place. */
export function writeFilters(current: URLSearchParams, filters: ReportFilters): URLSearchParams {
  const next = new URLSearchParams(current);
  const isCustom = filters.preset === 'custom';
  const values: Record<string, string | null> = {
    period: filters.preset === DEFAULT_PRESET ? null : filters.preset,
    start: isCustom ? filters.customStart : null,
    end: isCustom ? filters.customEnd : null,
    region: filters.region,
    compare: filters.compare === 'previous_year' ? null : filters.compare,
    category: filters.category,
  };
  for (const [key, value] of Object.entries(values)) {
    if (value === null) next.delete(key);
    else next.set(key, value);
  }
  return next;
}

/** The part of the address that another page should keep. */
export function sharedSearch(parameters: URLSearchParams): string {
  const kept = new URLSearchParams(
    [...parameters].filter(([key]) => SHARED_KEYS.includes(key)),
  ).toString();
  return kept ? `?${kept}` : '';
}
