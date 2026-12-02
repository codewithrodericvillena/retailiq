/** Display formatting. The sources carry one currency: the Philippine peso. */
const CURRENCY = 'PHP';
const LOCALE = 'en-PH';
export const CURRENCY_SYMBOL = '₱';

const wholeMoney = new Intl.NumberFormat(LOCALE, {
  style: 'currency', currency: CURRENCY, maximumFractionDigits: 0,
});
const exactMoney = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: CURRENCY });
const compactMoney = new Intl.NumberFormat(LOCALE, {
  // Stated, not left to each browser's default: some show "₱850.0K" and others "₱850K".
  style: 'currency', currency: CURRENCY, notation: 'compact',
  minimumFractionDigits: 0, maximumFractionDigits: 1,
});
const whole = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });
const oneDecimal = new Intl.NumberFormat(LOCALE, {
  minimumFractionDigits: 1, maximumFractionDigits: 1,
});
const percent = new Intl.NumberFormat(LOCALE, {
  style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1,
});
const day = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium', timeZone: 'UTC' });
const shortDay = new Intl.DateTimeFormat(LOCALE, {
  month: 'short', day: 'numeric', timeZone: 'UTC',
});
const month = new Intl.DateTimeFormat(LOCALE, {
  month: 'short', year: 'numeric', timeZone: 'UTC',
});
const moment = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium', timeStyle: 'short' });

export const MISSING = 'n/a';

export const formatMoney = (value: number) => wholeMoney.format(value);
export const formatCompactMoney = (value: number) => compactMoney.format(value);
export const formatExactMoney = (value: number | null) =>
  value === null ? MISSING : exactMoney.format(value);
/** A whole number without a currency symbol, for table columns that name the unit once. */
export const formatWhole = (value: number) => whole.format(value);
/** A figure such as weeks of cover or orders per customer: one decimal place. */
export const formatDecimal = (value: number | null) =>
  value === null ? MISSING : oneDecimal.format(value);
export const formatPercent = (value: number | null) =>
  value === null ? MISSING : percent.format(value);

export const formatDate = (isoDate: string) => day.format(new Date(isoDate));
export const formatShortDate = (isoDate: string) => shortDay.format(new Date(isoDate));
export const formatMonth = (isoDate: string) => month.format(new Date(isoDate));
export const formatYear = (isoDate: string) => isoDate.slice(0, 4);
export const formatDateRange = (start: string, end: string) =>
  `${formatDate(start)} – ${formatDate(end)}`;
export const formatTimestamp = (isoTimestamp: string) => moment.format(new Date(isoTimestamp));

/** Fractional change, or null when there is no positive base to compare against. */
export function relativeChange(current: number, previous: number | null): number | null {
  if (previous === null || previous <= 0) return null;
  return (current - previous) / previous;
}

/** Difference between two ratios, or null when either is undefined. */
export function pointChange(current: number | null, previous: number | null): number | null {
  return current === null || previous === null ? null : current - previous;
}
