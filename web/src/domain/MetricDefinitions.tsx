import styles from './MetricDefinitions.module.css';

/** Wording follows docs/architecture.md, "Metric definitions". */
const DEFINITIONS = [
  ['Net revenue', 'Sales after discounts, minus refunds.'],
  ['Gross profit', 'Net revenue minus the cost of the goods sold and not returned.'],
  ['Gross margin', 'Gross profit divided by net revenue.'],
  ['Orders', 'Receipts and online orders.'],
  ['Average order value', 'Sales after discounts, before refunds, divided by orders.'],
  ['Return rate', 'Units returned in the period divided by units sold in the period.'],
] as const;

export function MetricDefinitions() {
  return (
    <details className={styles.details}>
      <summary>How these figures are calculated</summary>
      <dl className={styles.list}>
        {DEFINITIONS.map(([term, meaning]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{meaning}</dd>
          </div>
        ))}
      </dl>
      <p>Refunds and returned units count on the date of the return, not of the sale.</p>
    </details>
  );
}
