import type { RegionMember } from '../api/api-types';
import {
  CURRENCY_SYMBOL, formatPercent, formatWhole, relativeChange,
} from '../lib/format-values';
import { DataTable, Delta, Section, ShareBar, type Column } from '../ui';

type RegionComparisonProps = {
  /** Already ordered by net revenue, highest first. */
  regions: RegionMember[];
  comparisonLabel: string;
};

export function RegionComparison({ regions, comparisonLabel }: RegionComparisonProps) {
  const highest = Math.max(...regions.map((region) => region.totals.net_revenue), 0);

  const columns: Column<RegionMember>[] = [
    { key: 'name', header: 'Region', cell: (region) => region.key },
    {
      key: 'revenue',
      header: `Net revenue (${CURRENCY_SYMBOL})`,
      cell: (region) => (
        <>
          {formatWhole(region.totals.net_revenue)}
          <ShareBar value={region.totals.net_revenue} largest={highest} />
        </>
      ),
    },
    { key: 'share', header: 'Share', cell: (region) => formatPercent(region.revenue_share) },
    {
      key: 'change',
      header: `vs ${comparisonLabel}`,
      cell: (region) => (
        <Delta
          change={relativeChange(
            region.totals.net_revenue,
            region.comparison_totals?.net_revenue ?? null,
          )}
        />
      ),
    },
    { key: 'stores', header: 'Stores', cell: (region) => formatWhole(region.totals.stores_trading) },
    {
      key: 'per-store',
      header: `Revenue per store (${CURRENCY_SYMBOL})`,
      cell: (region) =>
        region.totals.revenue_per_store === null
          ? 'n/a'
          : formatWhole(region.totals.revenue_per_store),
    },
    {
      key: 'profit',
      header: `Gross profit (${CURRENCY_SYMBOL})`,
      cell: (region) => formatWhole(region.totals.gross_profit),
    },
    { key: 'margin', header: 'Margin', cell: (region) => formatPercent(region.totals.gross_margin) },
    {
      key: 'returns',
      header: 'Return rate',
      cell: (region) => formatPercent(region.totals.return_rate),
    },
  ];

  return (
    <Section title="Regional performance">
      <DataTable
        label="Regional performance table"
        columns={columns}
        rows={regions}
        rowKey={(region) => region.key}
      />
    </Section>
  );
}
