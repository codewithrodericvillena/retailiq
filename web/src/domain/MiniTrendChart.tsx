/** A small line chart with no axes, for comparing many series on one scale. Loaded on demand. */
import { Line, LineChart, ResponsiveContainer, Tooltip, YAxis } from 'recharts';

import type { ChartPoint } from './TrendChart';
import styles from './TrendSection.module.css';

type MiniTrendChartProps = {
  points: ChartPoint[];
  title: string;
  /** Every panel uses the same top of scale, so heights compare across panels. */
  ceiling: number;
  comparisonLabel: string | null;
  formatLabel: (isoDate: string) => string;
  formatValue: (value: number) => string;
};

export default function MiniTrendChart({
  points, title, ceiling, comparisonLabel, formatLabel, formatValue,
}: MiniTrendChartProps) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart
        data={points}
        margin={{ top: 4, right: 4, bottom: 4, left: 4 }}
        title={`${title}. Use the table view for exact values.`}
      >
        <YAxis hide domain={[0, ceiling]} />
        <Tooltip
          isAnimationActive={false}
          content={({ active, payload }) => {
            // Recharts types the row loosely; it is the ChartPoint passed as data.
            const point = payload?.[0]?.payload as ChartPoint | undefined;
            return active && point ? (
              <div className={styles.tooltip}>
                <p className={styles.tooltipLabel}>
                  {title}, {formatLabel(point.date)}
                  {point.isPartial && ' (partial)'}
                </p>
                <p className={styles.current}>
                  <strong>{formatValue(point.value)}</strong>
                </p>
                {comparisonLabel && point.comparison !== null && (
                  <p className={styles.comparison}>
                    <strong>{formatValue(point.comparison)}</strong>{' '}
                    {comparisonLabel.toLowerCase()}
                  </p>
                )}
              </div>
            ) : null;
          }}
        />
        <Line
          dataKey="comparison"
          stroke="var(--color-chart-comparison)"
          strokeWidth={1.5}
          dot={false}
          isAnimationActive={false}
        />
        <Line
          dataKey="value"
          stroke="var(--color-chart-current)"
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 4 }}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
