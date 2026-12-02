import styles from './Delta.module.css';

type DeltaProps = {
  /** A fraction (0.12 means 12%) or, for `points`, a difference between two fractions. */
  change: number | null;
  unit?: 'percent' | 'points';
  /** Null shows the change without judging it, for figures that are neither good nor bad. */
  higherIsBetter?: boolean | null;
};

/** A signed change. Direction is shown by arrow and wording, never by colour alone. */
export function Delta({ change, unit = 'percent', higherIsBetter = true }: DeltaProps) {
  if (change === null) return <span className={styles.neutral}>No comparison</span>;

  const rounded = Math.round(change * 1000) / 10;
  if (rounded === 0) return <span className={styles.neutral}>No change</span>;

  const isUp = rounded > 0;
  const tone =
    higherIsBetter === null ? styles.unjudged : isUp === higherIsBetter ? styles.better : styles.worse;
  const suffix = unit === 'percent' ? '%' : ' points';
  return (
    <span className={tone}>
      <span aria-hidden="true">{isUp ? '▲' : '▼'} </span>
      <span className="visually-hidden">{isUp ? 'Up' : 'Down'} </span>
      {Math.abs(rounded).toFixed(1)}
      {suffix}
    </span>
  );
}
