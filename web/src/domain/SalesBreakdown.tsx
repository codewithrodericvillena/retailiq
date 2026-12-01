import type { SalesMember } from '../api/api-types';
import {
  CURRENCY_SYMBOL, formatPercent, formatWhole, relativeChange,
} from '../lib/format-values';
import { DataTable, Delta, Section, ShareBar, type Column } from '../ui';

type SalesBreakdownProps = {
  /** For example "Category". */
  dimension: string;
  title: string;
  /** Already ordered by net revenue, highest first. */
  members: SalesMember[];
  totalRevenue: number;
  comparisonLabel: string;
};

/** How net revenue divides across one dimension, such as category or region. */
export function SalesBreakdown({
  dimension, title, members, totalRevenue, comparisonLabel,
}: SalesBreakdownProps) {
  const highest = Math.max(...members.map((member) => member.totals.net_revenue), 0);

  const columns: Column<SalesMember>[] = [
    { key: 'name', header: dimension, cell: (member) => member.name },
    {
      key: 'revenue',
      header: `Net revenue (${CURRENCY_SYMBOL})`,
      cell: (member) => (
        <>
          {formatWhole(member.totals.net_revenue)}
          <ShareBar value={member.totals.net_revenue} largest={highest} />
        </>
      ),
    },
    {
      key: 'share',
      header: 'Share',
      cell: (member) =>
        formatPercent(totalRevenue > 0 ? member.totals.net_revenue / totalRevenue : null),
    },
    {
      key: 'change',
      header: `vs ${comparisonLabel}`,
      cell: (member) => (
        <Delta
          change={relativeChange(
            member.totals.net_revenue,
            member.comparison_totals?.net_revenue ?? null,
          )}
        />
      ),
    },
    {
      key: 'margin',
      header: 'Margin',
      cell: (member) => formatPercent(member.totals.gross_margin),
    },
    {
      key: 'units',
      header: 'Units sold',
      cell: (member) => formatWhole(member.totals.units_sold),
    },
  ];

  return (
    <Section title={title}>
      <DataTable
        label={`${dimension} table`}
        columns={columns}
        rows={members}
        rowKey={(member) => member.key}
      />
    </Section>
  );
}
