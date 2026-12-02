import { describe, expect, it } from 'vitest';

import {
  formatCompactMoney, formatDate, formatMoney, formatPercent, formatWhole, formatYear,
  pointChange, relativeChange,
} from './format-values';

describe('relativeChange', () => {
  it('returns the fractional change from a positive base', () => {
    expect(relativeChange(110, 100)).toBeCloseTo(0.1);
    expect(relativeChange(50, 100)).toBeCloseTo(-0.5);
  });

  it.each([null, 0, -20])('has no answer against a base of %s', (previous) => {
    expect(relativeChange(100, previous)).toBeNull();
  });
});

describe('pointChange', () => {
  it('subtracts two ratios', () => {
    expect(pointChange(0.35, 0.3)).toBeCloseTo(0.05);
  });

  it('has no answer when either ratio is undefined', () => {
    expect(pointChange(null, 0.3)).toBeNull();
    expect(pointChange(0.3, null)).toBeNull();
  });
});

describe('formatting', () => {
  it('shows money in pesos', () => {
    expect(formatMoney(14182335.72)).toBe('₱14,182,336');
    expect(formatCompactMoney(850_000)).toBe('₱850K');
    expect(formatWhole(14182335.72)).toBe('14,182,336');
  });

  it('says when a ratio is undefined', () => {
    expect(formatPercent(null)).toBe('n/a');
  });

  it('formats calendar dates without time zone drift', () => {
    expect(formatDate('2026-01-01')).toBe('Jan 1, 2026');
    expect(formatYear('2026-01-01')).toBe('2026');
  });
});
