/** The plotted line chart. Loaded on demand because the chart library is most of the bundle. */
import {
  CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';

import styles from './TrendSection.module.css';

export type ChartPoint = {
  date: string;
  value: number;
  /** The same measure for the comparison period; null where there is none. */
  comparison: number | null;
  /** A partial period is drawn as a hollow point. */
  isPartial: boolean;
};

type TrendChartProps = {
  points: ChartPoint[];
  title: string;
  /** For example "Previous year"; null when the chart has no comparison line. */
  comparisonLabel: string | null;
  formatAxis: (isoDate: string) => string;
  formatLabel: (isoDate: string) => string;
  /** Short form for the value axis, and the exact form for the tooltip. */
  formatTick: (value: number) => string;
  formatValue: (value: number) => string;
};

export default function TrendChart({
  points, title, comparisonLabel, formatAxis, formatLabel, formatTick, formatValue,
}: TrendChartProps) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart
        data={points}
        margin={{ top: 8, right: 16, bottom: 0, left: 0 }}
        title={`${title}. Use the table view for exact values.`}
      >
        <CartesianGrid vertical={false} stroke="var(--color-chart-grid)" />
        <XAxis
          dataKey="date"
          tickFormatter={formatAxis}
          tickLine={false}
          stroke="var(--color-border-strong)"
          minTickGap={24}
          // Keeps the first and last date labels clear of the value axis and the edge.
          padding={{ left: 28, right: 20 }}
        />
        <YAxis
          // Round steps such as 10M and 20M rather than equal slices of the maximum.
          niceTicks="snap125"
          tickFormatter={formatTick}
          tickLine={false}
          axisLine={false}
          width={64}
        />
        <Tooltip
          isAnimationActive={false}
          content={({ active, payload }) => {
            // Recharts types the row loosely; it is the ChartPoint passed as data.
            const point = payload?.[0]?.payload as ChartPoint | undefined;
            return active && point ? (
              <TrendTooltip
                point={point}
                label={formatLabel(point.date)}
                comparisonLabel={comparisonLabel}
                formatValue={formatValue}
              />
            ) : null;
          }}
        />
        {/* Drawn first so the selected period sits on top of it. */}
        <Line
          dataKey="comparison"
          stroke="var(--color-chart-comparison)"
          strokeWidth={2}
          dot={points.length === 1}
          isAnimationActive={false}
        />
        <Line
          dataKey="value"
          stroke="var(--color-chart-current)"
          strokeWidth={2}
          dot={({ cx, cy, index, payload }) =>
            (payload as ChartPoint).isPartial || points.length === 1 ? (
              <circle key={index} cx={cx} cy={cy} r={4} className={styles.partialDot} />
            ) : (
              <g key={index} />
            )
          }
          activeDot={{ r: 5 }}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

type TrendTooltipProps = {
  point: ChartPoint;
  label: string;
  comparisonLabel: string | null;
  formatValue: (value: number) => string;
};

function TrendTooltip({ point, label, comparisonLabel, formatValue }: TrendTooltipProps) {
  return (
    <div className={styles.tooltip}>
      <p className={styles.tooltipLabel}>
        {label}
        {point.isPartial && ' (partial)'}
      </p>
      <p className={styles.current}>
        <strong>{formatValue(point.value)}</strong>
        {comparisonLabel && ' selected'}
      </p>
      {comparisonLabel && point.comparison !== null && (
        <p className={styles.comparison}>
          <strong>{formatValue(point.comparison)}</strong> {comparisonLabel.toLowerCase()}
        </p>
      )}
    </div>
  );
}
