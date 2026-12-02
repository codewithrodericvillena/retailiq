import { Delta } from '../ui';
import styles from './KeyFigures.module.css';

export type Figure = {
  label: string;
  value: string;
  change: number | null;
  unit?: 'percent' | 'points';
  higherIsBetter?: boolean | null;
};

type KeyFiguresProps = {
  /** The figure the page is about. */
  headline: Figure;
  supporting: Figure[];
  /** For example "previous year"; null when there is nothing to compare with. */
  comparisonLabel: string | null;
};

export function KeyFigures({ headline, supporting, comparisonLabel }: KeyFiguresProps) {
  return (
    <section className={styles.summary} aria-label="Key figures">
      <div className={styles.headline}>
        <h2 className={styles.label}>{headline.label}</h2>
        <p className={styles.hero}>{headline.value}</p>
        <p>
          <Delta
            change={headline.change}
            unit={headline.unit}
            higherIsBetter={headline.higherIsBetter}
          />
          {comparisonLabel && <span className={styles.context}> vs {comparisonLabel}</span>}
        </p>
      </div>
      <dl className={styles.supporting}>
        {supporting.map(({ label, value, ...change }) => (
          <div key={label} className={styles.figure}>
            <dt className={styles.label}>{label}</dt>
            <dd className={styles.value}>{value}</dd>
            <dd className={styles.change}>
              <Delta {...change} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
