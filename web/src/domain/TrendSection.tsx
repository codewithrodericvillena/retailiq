import { lazy, Suspense, useState, type ReactNode } from 'react';

import { Button, Section } from '../ui';
import type { ChartPoint } from './TrendChart';
import styles from './TrendSection.module.css';

const TrendChart = lazy(() => import('./TrendChart'));

type TrendSectionProps = {
  title: string;
  /** Extra controls shown beside the table switch. */
  controls?: ReactNode;
  points: ChartPoint[];
  /** For example "Previous year"; null when the chart has no comparison line. */
  comparisonLabel: string | null;
  /** Names the lines. Leave out for a single line, which the title already names. */
  legend?: { selected: string; comparison?: string };
  formatAxis: (isoDate: string) => string;
  formatLabel: (isoDate: string) => string;
  formatTick: (value: number) => string;
  formatValue: (value: number) => string;
  /** The exact values, shown in place of the chart. */
  table: ReactNode;
  /** Notes under the chart or table. */
  children?: ReactNode;
};

/** A titled line chart that the reader can switch to a table of the same values. */
export function TrendSection({
  title, controls, points, comparisonLabel, legend, table, children, ...formatters
}: TrendSectionProps) {
  const [isTableShown, setIsTableShown] = useState(false);

  return (
    <Section
      title={title}
      actions={
        <div className={styles.actions}>
          {controls}
          <Button onClick={() => setIsTableShown(!isTableShown)}>
            {isTableShown ? 'Show chart' : 'Show table'}
          </Button>
        </div>
      }
    >
      {isTableShown ? (
        table
      ) : (
        <figure className={styles.figure}>
          {legend && (
            <ul className={styles.legend}>
              <li className={styles.current}>{legend.selected}</li>
              {legend.comparison && <li className={styles.comparison}>{legend.comparison}</li>}
            </ul>
          )}
          {/* The box keeps its height while the chart code loads. */}
          <div className={styles.plot}>
            <Suspense fallback={<p role="status">Loading the chart…</p>}>
              <TrendChart
                points={points}
                title={title}
                comparisonLabel={comparisonLabel}
                {...formatters}
              />
            </Suspense>
          </div>
        </figure>
      )}
      {children}
    </Section>
  );
}
