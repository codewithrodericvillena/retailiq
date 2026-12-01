import type { Comparison, DateRange } from '../api/api-types';
import { PERIOD_PRESETS, type PeriodPreset } from '../lib/report-periods';
import { DateField, SelectField } from '../ui';
import styles from './FilterBar.module.css';

const ALL_REGIONS = '';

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
};

export function FilterBar({
  preset, range, available, region, regions, compare,
  onPresetChange, onRangeChange, onRegionChange, onCompareChange,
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
        options={PERIOD_PRESETS}
        // The options are exactly PERIOD_PRESETS, so the value is always a preset.
        onValueChange={(value) => onPresetChange(value as PeriodPreset)}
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
      <SelectField
        label="Region"
        value={region ?? ALL_REGIONS}
        options={[
          { value: ALL_REGIONS, label: 'All regions' },
          ...regions.map((name) => ({ value: name, label: name })),
        ]}
        onValueChange={(value) => onRegionChange(value === ALL_REGIONS ? null : value)}
      />
      <SelectField
        label="Compare with"
        value={compare}
        options={COMPARISONS}
        onValueChange={(value) =>
          onCompareChange(value === 'previous_period' ? value : 'previous_year')
        }
      />
    </form>
  );
}
