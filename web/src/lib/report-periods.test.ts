import { describe, expect, it } from 'vitest';

import { presetRange, rangeProblem } from './report-periods';

const available = { start: '2024-12-01', end: '2026-11-30' };

describe('presetRange', () => {
  it.each([
    ['last-30-days', '2026-11-01'],
    ['last-90-days', '2026-09-02'],
    ['last-12-months', '2025-12-01'],
    ['year-to-date', '2026-01-01'],
    ['all', '2024-12-01'],
  ] as const)('counts %s back from the newest data', (preset, start) => {
    expect(presetRange(preset, available)).toEqual({ start, end: '2026-11-30' });
  });

  it('never starts before the data does', () => {
    const short = { start: '2026-11-10', end: '2026-11-30' };

    expect(presetRange('last-12-months', short)).toEqual(short);
  });

  it('handles a range that ends on 29 February', () => {
    const leap = { start: '2020-01-01', end: '2028-02-29' };

    expect(presetRange('last-12-months', leap).start).toBe('2027-03-01');
  });
});

describe('rangeProblem', () => {
  it('accepts the whole data range', () => {
    expect(rangeProblem(available, available)).toBeNull();
  });

  it.each([
    [{ start: '', end: '2026-01-01' }, /both/],
    [{ start: '2026-02-01', end: '2026-01-01' }, /before the start/],
    [{ start: '2020-01-01', end: '2026-01-01' }, /inside the data/],
    [{ start: '2026-01-01', end: '2030-01-01' }, /inside the data/],
  ])('explains why %o cannot be used', (range, message) => {
    expect(rangeProblem(range, available)).toMatch(message);
  });
});
