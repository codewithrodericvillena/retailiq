import styles from './ShareBar.module.css';

/**
 * Bar length compares a row with the largest one. It repeats the number beside it, so it is
 * hidden from assistive technology.
 */
export function ShareBar({ value, largest }: { value: number; largest: number }) {
  return (
    <meter
      className={styles.bar}
      min={0}
      max={largest > 0 ? largest : 1}
      value={Math.max(value, 0)}
      aria-hidden="true"
    />
  );
}
