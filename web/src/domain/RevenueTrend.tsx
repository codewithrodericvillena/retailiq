import { lazy, Suspense, useState } from 'react';

import type { Overview, TrendPoint } from '../api/api-types';
import {
  formatDate, formatMoney, formatMonth, formatShortDate, relativeChange,
} from '../lib/format-values';
import { Button, Delta, Panel } from '../ui';
import styles from './RevenueTrend.module.css';

const TrendChart = lazy(() => import('./TrendChart'));

type RevenueTrendProps = {
  trend: TrendPoint[];
  granularity: Overview['granularity'];
  /** For example "Previous year". */
  comparisonLabel: string;
};

export function RevenueTrend({ trend, granularity, comparisonLabel }: RevenueTrendProps) {
  const [isTableShown, setIsTableShown] = useState(false);
  const hasComparison = trend.some((point) => point.comparison_net_revenue !== null);
  const hasPartial = trend.some((point) => point.is_partial);
  const title = granularity === 'day' ? 'Net revenue by day' : 'Net revenue by month';
  const axisLabel = granularity === 'day' ? formatShortDate : formatMonth;
  const fullLabel = granularity === 'day' ? formatDate : formatMonth;

  return (
    <Panel
      title={title}
      actions={
        <Button aria-pressed={isTableShown} onClick={() => setIsTableShown(!isTableShown)}>
          Show as table
        </Button>
      }
    >
      {isTableShown ? (
        <TrendTable
          trend={trend}
          formatLabel={fullLabel}
          comparisonLabel={hasComparison ? comparisonLabel : null}
        />
      ) : (
        <figure className={styles.figure}>
          <ul className={styles.legend}>
            <li className={styles.current}>Selected period</li>
            {hasComparison && <li className={styles.comparison}>{comparisonLabel}</li>}
          </ul>
          {/* The box keeps its height while the chart code loads. */}
          <div className={styles.plot}>
            <Suspense fallback={<p role="status">Loading the chart</p>}>
              <TrendChart
                trend={trend}
                title={title}
                comparisonLabel={comparisonLabel}
                formatAxis={axisLabel}
                formatLabel={fullLabel}
              />
            </Suspense>
          </div>
        </figure>
      )}
      {!hasComparison && (
        <p className={styles.note}>There is no earlier data to compare with this period.</p>
      )}
      {hasPartial && (
        <p className={styles.note}>
          Partial months (hollow points) include only the selected days, in both periods.
        </p>
      )}
    </Panel>
  );
}

type TrendTableProps = {
  trend: TrendPoint[];
  formatLabel: (isoDate: string) => string;
  comparisonLabel: string | null;
};

function TrendTable({ trend, formatLabel, comparisonLabel }: TrendTableProps) {
  return (
    // Keyboard users need focus on the region to scroll it.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <div className={styles.tableScroll} tabIndex={0} role="region" aria-label="Revenue values">
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Period</th>
            <th scope="col">Net revenue</th>
            {comparisonLabel && (
              <>
                <th scope="col">{comparisonLabel}</th>
                <th scope="col">Change</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {trend.map((point) => (
            <tr key={point.period_start}>
              <th scope="row">
                {formatLabel(point.period_start)}
                {point.is_partial && ' (partial)'}
              </th>
              <td>{formatMoney(point.net_revenue)}</td>
              {comparisonLabel && (
                <>
                  <td>
                    {point.comparison_net_revenue === null
                      ? '—'
                      : formatMoney(point.comparison_net_revenue)}
                  </td>
                  <td>
                    <Delta
                      change={relativeChange(point.net_revenue, point.comparison_net_revenue)}
                    />
                  </td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
