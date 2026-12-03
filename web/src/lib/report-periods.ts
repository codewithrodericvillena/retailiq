import type { DateRange } from '../api/api-types';

export const PERIOD_PRESETS = [
  { value: 'last-30-days', label: 'Last 30 days' },
  { value: 'last-90-days', label: 'Last 90 days' },
  { value: 'last-12-months', label: 'Last 12 months' },
  { value: 'year-to-date', label: 'Year to date' },
  { value: 'all', label: 'All data' },
  { value: 'custom', label: 'Custom dates' },
] as const;

export type PeriodPreset = (typeof PERIOD_PRESETS)[number]['value'];

/** Presets whose dates are known in advance. A static demo cannot hold custom dates. */
export const FIXED_PRESETS = PERIOD_PRESETS.filter(
  (preset): preset is Exclude<(typeof PERIOD_PRESETS)[number], { value: 'custom' }> =>
    preset.value !== 'custom',
);

/**
 * Presets count back from the newest data, not from today, so they never come out empty
 * just because the last load is old. The result is clipped to the available data.
 */
export function presetRange(
  preset: Exclude<PeriodPreset, 'custom'>,
  available: DateRange,
): DateRange {
  const { start: first, end: last } = available;
  const starts = {
    'last-30-days': () => addDays(last, -29),
    'last-90-days': () => addDays(last, -89),
    'last-12-months': () => addDays(yearBefore(last), 1),
    'year-to-date': () => `${last.slice(0, 4)}-01-01`,
    all: () => first,
  };
  const start = starts[preset]();
  return { start: start < first ? first : start, end: last };
}

/** A message explaining why a custom range cannot be used, or null when it can. */
export function rangeProblem({ start, end }: DateRange, available: DateRange): string | null {
  if (!start || !end) return 'Choose both a start and an end date.';
  if (end < start) return 'The end date is before the start date.';
  if (start < available.start || end > available.end) return 'Choose dates inside the data range.';
  return null;
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(isoDate);
  date.setUTCDate(date.getUTCDate() + days);
  return toIsoDate(date);
}

function yearBefore(isoDate: string): string {
  const date = new Date(isoDate);
  const month = date.getUTCMonth();
  date.setUTCFullYear(date.getUTCFullYear() - 1);
  // 29 February rolls into March; step back to the last day of February instead.
  if (date.getUTCMonth() !== month) date.setUTCDate(0);
  return toIsoDate(date);
}

const toIsoDate = (date: Date) => date.toISOString().slice(0, 10);
