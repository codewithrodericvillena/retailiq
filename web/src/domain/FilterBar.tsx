import type { ReactNode } from 'react';

import type { Comparison, DateRange } from '../api/api-types';
import { IS_DEMO } from '../lib/build-mode';
import { FIXED_PRESETS, PERIOD_PRESETS, type PeriodPreset } from '../lib/report-periods';
import { Button, DateField, SelectField } from '../ui';
import styles from './FilterBar.module.css';

const ANY = '';

const COMPARISONS = [
  { value: 'previous_year', label: 'Previous year' },
  { value: 'previous_period', label: 'Previous period' },
] as const;

type FilterBarProps = {
  preset: PeriodPreset;
  range: DateRange;
  available: DateRange;
  region: string | null;
  regions: string[];
  compare: Comparison;
  onPresetChange: (preset: PeriodPreset) => void;
  onRangeChange: (range: DateRange) => void;
  onRegionChange: (region: string | null) => void;
  onCompareChange: (compare: Comparison) => void;
  /** Given only when some filter differs from its default. */
  onReset?: () => void;
  /** Filters that apply to one page only. */
  children?: ReactNode;
};

export function FilterBar({
  preset, range, available, region, regions, compare, children,
  onPresetChange, onRangeChange, onRegionChange, onCompareChange, onReset,
}: FilterBarProps) {
  return (
    <form
      className={styles.bar}
      aria-label="Report filters"
      onSubmit={(event) => event.preventDefault()}
    >
      <SelectField
        label="Period"
        value={preset}
        options={IS_DEMO ? FIXED_PRESETS : PERIOD_PRESETS}
        onValueChange={(value) => {
          const chosen = PERIOD_PRESETS.find((option) => option.value === value);
          if (chosen) onPresetChange(chosen.value);
        }}
      />
      {preset === 'custom' && (
        <>
          <DateField
            label="From"
            value={range.start}
            min={available.start}
            max={available.end}
            onValueChange={(start) => onRangeChange({ ...range, start })}
          />
          <DateField
            label="To"
            value={range.end}
            min={available.start}
            max={available.end}
            onValueChange={(end) => onRangeChange({ ...range, end })}
          />
        </>
      )}
      <OptionalFilter
        label="Region"
        anyLabel="All regions"
        value={region}
        options={regions}
        onChange={onRegionChange}
      />
      {children}
      <SelectField
        label="Compare with"
        value={compare}
        options={COMPARISONS}
        onValueChange={(value) =>
          onCompareChange(value === 'previous_period' ? value : 'previous_year')
        }
      />
      {onReset && (
        <div className={styles.reset}>
          <Button onClick={onReset}>Reset filters</Button>
        </div>
      )}
    </form>
  );
}

type OptionalFilterProps = {
  label: string;
  anyLabel: string;
  value: string | null;
  options: string[];
  onChange: (value: string | null) => void;
};

/** A choice that can also be left open. */
export function OptionalFilter({ label, anyLabel, value, options, onChange }: OptionalFilterProps) {
  return (
    <SelectField
      label={label}
      value={value ?? ANY}
      options={[
        { value: ANY, label: anyLabel },
        ...options.map((name) => ({ value: name, label: name })),
      ]}
      onValueChange={(next) => onChange(next === ANY ? null : next)}
    />
  );
}
