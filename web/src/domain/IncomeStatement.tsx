import type { FinanceMetrics } from '../api/api-types';
import {
  CURRENCY_SYMBOL, formatPercent, formatWhole, relativeChange,
} from '../lib/format-values';
import { DataTable, Delta, Section, type Column } from '../ui';
import hint from './TableHint.module.css';

type Line = {
  key: keyof FinanceMetrics & string;
  label: string;
  /** Subtotals are set in bold. */
  isSubtotal: boolean;
  /** Whether a larger amount is good news; null when it is neither. */
  higherIsBetter: boolean | null;
};

const LINES: Line[] = [
  { key: 'gross_sales', label: 'Gross sales', isSubtotal: true, higherIsBetter: true },
  { key: 'discounts', label: 'Less: discounts', isSubtotal: false, higherIsBetter: null },
  { key: 'net_sales', label: 'Net sales', isSubtotal: true, higherIsBetter: true },
  { key: 'refunds', label: 'Less: refunds', isSubtotal: false, higherIsBetter: null },
  { key: 'net_revenue', label: 'Net revenue', isSubtotal: true, higherIsBetter: true },
  {
    key: 'cost_of_goods_sold', label: 'Less: cost of goods sold', isSubtotal: false,
    higherIsBetter: null,
  },
  { key: 'gross_profit', label: 'Gross profit', isSubtotal: true, higherIsBetter: true },
];

type IncomeStatementProps = {
  totals: FinanceMetrics;
  comparisonTotals: FinanceMetrics | null;
  comparisonLabel: string;
};

/** The profit and loss from gross sales down to gross profit, beside the earlier period. */
export function IncomeStatement({
  totals, comparisonTotals, comparisonLabel,
}: IncomeStatementProps) {
  const amount = (line: Line, value: number) =>
    line.isSubtotal ? <strong>{formatWhole(value)}</strong> : formatWhole(value);

  const columns: Column<Line>[] = [
    {
      key: 'line',
      header: 'Line',
      cell: (line) => (line.isSubtotal ? <strong>{line.label}</strong> : line.label),
    },
    {
      key: 'amount',
      header: `Amount (${CURRENCY_SYMBOL})`,
      cell: (line) => amount(line, totals[line.key] as number),
    },
    {
      key: 'share',
      header: '% of gross sales',
      cell: (line) =>
        formatPercent(totals.gross_sales > 0 ? (totals[line.key] as number) / totals.gross_sales : null),
    },
    {
      key: 'earlier',
      header: `${comparisonLabel} (${CURRENCY_SYMBOL})`,
      cell: (line) =>
        comparisonTotals ? amount(line, comparisonTotals[line.key] as number) : 'n/a',
    },
    {
      key: 'change',
      header: 'Change',
      cell: (line) => (
        <Delta
          change={relativeChange(
            totals[line.key] as number,
            comparisonTotals ? (comparisonTotals[line.key] as number) : null,
          )}
          higherIsBetter={line.higherIsBetter}
        />
      ),
    },
  ];

  return (
    <Section title="Income statement">
      <p className={hint.hint}>
        Costs are shown as positive amounts and subtracted. Cost of goods sold is the cost of what
        was sold and not returned. Gross margin is gross profit divided by net revenue:{' '}
        {formatPercent(totals.gross_margin)}
        {comparisonTotals && ` against ${formatPercent(comparisonTotals.gross_margin)}`}.
      </p>
      <DataTable
        label="Income statement table"
        columns={columns}
        rows={LINES}
        rowKey={(line) => line.key}
      />
    </Section>
  );
}
