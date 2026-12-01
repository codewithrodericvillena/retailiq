import styles from './LoadingPlaceholder.module.css';

/** Blocks sized like the report, so nothing jumps when the figures arrive. */
export function LoadingPlaceholder({ label }: { label: string }) {
  return (
    <div className={styles.stack} role="status">
      <span className="visually-hidden">{label}</span>
      <div className={styles.summary} />
      <div className={styles.chart} />
      <div className={styles.table} />
    </div>
  );
}
