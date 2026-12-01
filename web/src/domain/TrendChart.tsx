/** The plotted line chart. Loaded on demand because the chart library is most of the bundle. */
import {
  CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';

import type { TrendPoint } from '../api/api-types';
import { formatCompactMoney, formatMoney } from '../lib/format-values';
import styles from './RevenueTrend.module.css';

type TrendChartProps = {
  trend: TrendPoint[];
  title: string;
  comparisonLabel: string;
  formatAxis: (isoDate: string) => string;
  formatLabel: (isoDate: string) => string;
};

export default function TrendChart({
  trend, title, comparisonLabel, formatAxis, formatLabel,
}: TrendChartProps) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart
        data={trend}
        margin={{ top: 8, right: 16, bottom: 0, left: 0 }}
        title={`${title}. Use the table view for exact values.`}
      >
        <CartesianGrid vertical={false} stroke="var(--color-chart-grid)" />
        <XAxis
          dataKey="period_start"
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
          tickFormatter={formatCompactMoney}
          tickLine={false}
          axisLine={false}
          width={64}
        />
        <Tooltip
          isAnimationActive={false}
          content={({ active, payload }) => {
            // Recharts types the row loosely; it is the TrendPoint passed as data.
            const point = payload?.[0]?.payload as TrendPoint | undefined;
            return active && point ? (
              <TrendTooltip
                point={point}
                label={formatLabel(point.period_start)}
                comparisonLabel={comparisonLabel}
              />
            ) : null;
          }}
        />
        {/* Drawn first so the selected period sits on top of it. */}
        <Line
          dataKey="comparison_net_revenue"
          stroke="var(--color-chart-comparison)"
          strokeWidth={2}
          dot={trend.length === 1}
          isAnimationActive={false}
        />
        <Line
          dataKey="net_revenue"
          stroke="var(--color-chart-current)"
          strokeWidth={2}
          dot={({ cx, cy, index, payload }) =>
            (payload as TrendPoint).is_partial || trend.length === 1 ? (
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

type TrendTooltipProps = { point: TrendPoint; label: string; comparisonLabel: string };

function TrendTooltip({ point, label, comparisonLabel }: TrendTooltipProps) {
  return (
    <div className={styles.tooltip}>
      <p className={styles.tooltipLabel}>
        {label}
        {point.is_partial && ' (partial)'}
      </p>
      <p className={styles.current}>
        <strong>{formatMoney(point.net_revenue)}</strong> selected
      </p>
      {point.comparison_net_revenue !== null && (
        <p className={styles.comparison}>
          <strong>{formatMoney(point.comparison_net_revenue)}</strong>{' '}
          {comparisonLabel.toLowerCase()}
        </p>
      )}
    </div>
  );
}
