import type { Grain } from '../api/api-types';
import {
  formatDate, formatMonth, formatShortDate, formatYear,
} from '../lib/format-values';

/** How a trend is worded and its dates written, for each way of grouping time. */
export const GRAINS: Record<
  Grain,
  { by: string; unit: string; axis: (date: string) => string; label: (date: string) => string }
> = {
  day: { by: 'day', unit: 'days', axis: formatShortDate, label: formatDate },
  month: { by: 'month', unit: 'months', axis: formatMonth, label: formatMonth },
  year: { by: 'year', unit: 'years', axis: formatYear, label: formatYear },
};
