import type { ReactNode } from 'react';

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
  Item: 'One product at one store or the online channel. Reorder points are set for items.',
  'Inventory value': 'Units on hand at the count, valued at cost.',
  'Weeks of cover':
    'Units on hand divided by the average weekly units sold over the eight weeks before the '
    + 'count. Low cover means a product sells through quickly; high cover means it moves slowly.',
  'Reorder point': 'The stock level at which an item is reordered. Items at or below it are alerts.',
  'Stock count': 'Stock is counted every Monday. A period shows the latest count inside it.',
  'Active customer': 'A customer with at least one order in the period. Orders with no customer attached are not counted.',
  'New customer': 'An active customer who signed up inside the selected period.',
  'Returning customer': 'An active customer who signed up before the selected period.',
  'Orders per customer': 'Orders divided by active customers.',
  'Repeat customer rate': 'Active customers with two or more orders in the period, divided by active customers.',
  'RFM segment':
    'Each customer is scored 1 to 5 for recency (days since the last order) and frequency (orders '
    + 'in the 12 months to the end of the period), against the other customers. Segments combine '
    + 'the two scores; revenue is shown beside them.',
  'Lifetime value': 'Net revenue from a customer from their first order in the data to the end of the period.',
  'Trading days': 'Days on which a store had at least one order.',
  'Revenue per day': 'Net revenue divided by trading days.',
  'Similar stores': 'The stores of the same type: physical stores are compared with each other. The online channel has none.',
  'Employee net sales': 'What an employee sold at the till, after discounts and before refunds, because a return does not record who made the sale.',
  'Items per order': 'Units sold divided by orders.',
  'Net sales': 'Gross sales minus discounts, before refunds.',
  'Cost of goods sold': 'The cost of the goods sold, minus the cost of those that were returned.',
  'Refund rate': 'Refunds divided by net sales.',
  'Payments received': 'Money received by payment method. It should equal net sales for the same days.',
} as const;

export type Term = keyof typeof DEFINITIONS;

type MetricDefinitionsProps = {
  terms: readonly Term[];
  /** A closing note that applies to every term. */
  children: ReactNode;
};

export function MetricDefinitions({ terms, children }: MetricDefinitionsProps) {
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
      <p>{children}</p>
    </details>
  );
}
