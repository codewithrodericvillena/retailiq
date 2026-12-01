import { describe, expect, it } from 'vitest';

import { formatDate, formatMoney, formatPercent, relativeChange } from './format-values';

describe('relativeChange', () => {
  it('returns the fractional change from a positive base', () => {
    expect(relativeChange(110, 100)).toBeCloseTo(0.1);
    expect(relativeChange(50, 100)).toBeCloseTo(-0.5);
  });

  it.each([null, 0, -20])('has no answer against a base of %s', (previous) => {
    expect(relativeChange(100, previous)).toBeNull();
  });
});

describe('formatting', () => {
  it('shows a dash for an undefined ratio', () => {
    expect(formatPercent(null)).toBe('—');
  });

  it('formats money and calendar dates without time zone drift', () => {
    expect(formatMoney(14182335.72)).toBe('$14,182,336');
    expect(formatDate('2026-01-01')).toBe('Jan 1, 2026');
  });
});
