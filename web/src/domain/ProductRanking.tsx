import { useState } from 'react';

import type { SalesMember } from '../api/api-types';
import {
  CURRENCY_SYMBOL, formatPercent, formatWhole, relativeChange,
} from '../lib/format-values';
import { Button, DataTable, Delta, Section, type Column, type Sort } from '../ui';
import styles from './RowName.module.css';

const TOP_COUNT = 10;

type ProductRankingProps = {
  products: SalesMember[];
  comparisonLabel: string;
  sort: Sort;
  onSortChange: (sort: Sort) => void;
};

export function ProductRanking({
  products, comparisonLabel, sort, onSortChange,
}: ProductRankingProps) {
  const [isEverythingShown, setIsEverythingShown] = useState(false);
  const change = (product: SalesMember) =>
    relativeChange(
      product.totals.net_revenue,
      product.comparison_totals?.net_revenue ?? null,
    );

  const columns: Column<SalesMember>[] = [
    {
      key: 'name',
      header: 'Product',
      sortValue: (product) => product.name,
      cell: (product, position) => (
        <span className={styles.row}>
          <span className={styles.rank}>{position + 1}</span>
          <span>
            {product.name}
            <span className={styles.detail}>{product.category}</span>
          </span>
        </span>
      ),
    },
    {
      key: 'units',
      header: 'Units sold',
      sortValue: (product) => product.totals.units_sold,
      cell: (product) => formatWhole(product.totals.units_sold),
    },
    {
      key: 'revenue',
      header: `Net revenue (${CURRENCY_SYMBOL})`,
      sortValue: (product) => product.totals.net_revenue,
      cell: (product) => formatWhole(product.totals.net_revenue),
    },
    {
      key: 'change',
      header: `vs ${comparisonLabel}`,
      // Products without a comparison sort below every real change.
      sortValue: (product) => change(product) ?? Number.NEGATIVE_INFINITY,
      cell: (product) => <Delta change={change(product)} />,
    },
    {
      key: 'profit',
      header: `Gross profit (${CURRENCY_SYMBOL})`,
      sortValue: (product) => product.totals.gross_profit,
      cell: (product) => formatWhole(product.totals.gross_profit),
    },
    {
      key: 'margin',
      header: 'Margin',
      sortValue: (product) => product.totals.gross_margin ?? Number.NEGATIVE_INFINITY,
      cell: (product) => formatPercent(product.totals.gross_margin),
    },
    {
      key: 'returns',
      header: 'Return rate',
      sortValue: (product) => product.totals.return_rate ?? Number.NEGATIVE_INFINITY,
      cell: (product) => formatPercent(product.totals.return_rate),
    },
  ];

  return (
    <Section
      title="Product ranking"
      actions={
        products.length > TOP_COUNT && (
          <Button onClick={() => setIsEverythingShown(!isEverythingShown)}>
            {isEverythingShown ? `Show ${TOP_COUNT} rows` : `Show all ${products.length} products`}
          </Button>
        )
      }
    >
      <DataTable
        label="Products table"
        columns={columns}
        rows={products}
        rowKey={(product) => product.key}
        sort={sort}
        onSortChange={onSortChange}
        limit={isEverythingShown ? undefined : TOP_COUNT}
      />
    </Section>
  );
}
