import type { StockMember } from '../api/api-types';
import {
  CURRENCY_SYMBOL, formatPercent, formatWhole, relativeChange,
} from '../lib/format-values';
import { DataTable, Delta, Section, ShareBar, type Column } from '../ui';
import { formatCover } from './stock-cover';

type StockBreakdownProps = {
  /** For example "Category". */
  dimension: string;
  title: string;
  /** Already ordered by inventory value, highest first. */
  members: StockMember[];
  totalValue: number;
  comparisonLabel: string;
};

/** How inventory value divides across one dimension, such as category or region. */
export function StockBreakdown({
  dimension, title, members, totalValue, comparisonLabel,
}: StockBreakdownProps) {
  const highest = Math.max(...members.map((member) => member.totals.inventory_value), 0);

  const columns: Column<StockMember>[] = [
    { key: 'name', header: dimension, cell: (member) => member.name },
    {
      key: 'value',
      header: `Inventory value (${CURRENCY_SYMBOL})`,
      cell: (member) => (
        <>
          {formatWhole(member.totals.inventory_value)}
          <ShareBar value={member.totals.inventory_value} largest={highest} />
        </>
      ),
    },
    {
      key: 'share',
      header: 'Share',
      cell: (member) =>
        formatPercent(totalValue > 0 ? member.totals.inventory_value / totalValue : null),
    },
    {
      key: 'change',
      header: `vs ${comparisonLabel}`,
      cell: (member) => (
        <Delta
          change={relativeChange(
            member.totals.inventory_value,
            member.comparison_totals?.inventory_value ?? null,
          )}
          higherIsBetter={null}
        />
      ),
    },
    {
      key: 'units',
      header: 'Units on hand',
      cell: (member) => formatWhole(member.totals.units_on_hand),
    },
    { key: 'cover', header: 'Weeks of cover', cell: (member) => formatCover(member.totals) },
    {
      key: 'reorder',
      header: 'At or below reorder point',
      cell: (member) => `${formatWhole(member.totals.items_below_reorder)} of ${
        formatWhole(member.totals.items)}`,
    },
  ];

  return (
    <Section title={title}>
      <DataTable
        label={`${dimension} stock table`}
        columns={columns}
        rows={members}
        rowKey={(member) => member.key}
      />
    </Section>
  );
}
