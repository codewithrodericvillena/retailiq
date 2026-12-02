import type { FinanceMember } from '../api/api-types';
import {
  CURRENCY_SYMBOL, formatPercent, formatWhole, relativeChange,
} from '../lib/format-values';
import { DataTable, Delta, Section, ShareBar, type Column } from '../ui';

type FinanceBreakdownProps = {
  /** For example "Category". */
  dimension: string;
  title: string;
  /** Already ordered by gross profit, highest first. */
  members: FinanceMember[];
  comparisonLabel: string;
};

/** Where the profit comes from: each category or region's revenue, cost and margin. */
export function FinanceBreakdown({
  dimension, title, members, comparisonLabel,
}: FinanceBreakdownProps) {
  const highest = Math.max(...members.map((member) => member.totals.gross_profit), 0);

  const columns: Column<FinanceMember>[] = [
    { key: 'name', header: dimension, cell: (member) => member.key },
    {
      key: 'revenue',
      header: `Net revenue (${CURRENCY_SYMBOL})`,
      cell: (member) => formatWhole(member.totals.net_revenue),
    },
    {
      key: 'cost',
      header: `Cost of goods (${CURRENCY_SYMBOL})`,
      cell: (member) => formatWhole(member.totals.cost_of_goods_sold),
    },
    {
      key: 'profit',
      header: `Gross profit (${CURRENCY_SYMBOL})`,
      cell: (member) => (
        <>
          {formatWhole(member.totals.gross_profit)}
          <ShareBar value={member.totals.gross_profit} largest={highest} />
        </>
      ),
    },
    {
      key: 'change',
      header: `Profit vs ${comparisonLabel}`,
      cell: (member) => (
        <Delta
          change={relativeChange(
            member.totals.gross_profit,
            member.comparison_totals?.gross_profit ?? null,
          )}
        />
      ),
    },
    { key: 'margin', header: 'Margin', cell: (member) => formatPercent(member.totals.gross_margin) },
    {
      key: 'discounts',
      header: 'Discounts',
      cell: (member) => formatPercent(member.totals.discount_rate),
    },
    {
      key: 'refunds',
      header: 'Refunds',
      cell: (member) => formatPercent(member.totals.refund_rate),
    },
  ];

  return (
    <Section title={title}>
      <DataTable
        label={`${dimension} profitability table`}
        columns={columns}
        rows={members}
        rowKey={(member) => member.key}
      />
    </Section>
  );
}
