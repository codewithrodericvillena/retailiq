import styles from './MetricDefinitions.module.css';

/** Wording follows docs/architecture.md, "Metric definitions". */
const DEFINITIONS = {
  'Net revenue': 'Sales after discounts, minus refunds.',
  'Gross sales': 'Quantity times price, before discounts and refunds.',
  'Gross profit': 'Net revenue minus the cost of the goods sold and not returned.',
  'Gross margin': 'Gross profit divided by net revenue.',
  Orders: 'Receipts and online orders.',
  'Average order value': 'Sales after discounts, before refunds, divided by orders.',
  'Units sold': 'Items sold, before returns.',
  'Discount rate': 'Discounts divided by gross sales.',
  'Return rate': 'Units returned in the period divided by units sold in the period.',
  Share: 'The part of net revenue that the row contributes.',
} as const;

export type Term = keyof typeof DEFINITIONS;

export function MetricDefinitions({ terms }: { terms: readonly Term[] }) {
  return (
    <details className={styles.details}>
      <summary>How these figures are calculated</summary>
      <dl className={styles.list}>
        {terms.map((term) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{DEFINITIONS[term]}</dd>
          </div>
        ))}
      </dl>
      <p>Refunds and returned units count on the date of the return, not of the sale.</p>
    </details>
  );
}
