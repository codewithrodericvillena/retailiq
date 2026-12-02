import { useState } from 'react';

import type { StockMember } from '../api/api-types';
import { CURRENCY_SYMBOL, formatWhole } from '../lib/format-values';
import { Button, DataTable, Section, type Column, type Sort } from '../ui';
import rowStyles from './RowName.module.css';
import styles from './TableHint.module.css';
import { coverSortValue, formatCover } from './stock-cover';

const TOP_COUNT = 10;

type StockProductsProps = {
  products: StockMember[];
  /** The weeks of selling that cover and units sold are measured over. */
  coverWeeks: number;
  sort: Sort;
  onSortChange: (sort: Sort) => void;
};

export function StockProducts({ products, coverWeeks, sort, onSortChange }: StockProductsProps) {
  const [isEverythingShown, setIsEverythingShown] = useState(false);

  const columns: Column<StockMember>[] = [
    {
      key: 'name',
      header: 'Product',
      sortValue: (product) => product.name,
      cell: (product) => (
        <span>
          {product.name}
          <span className={rowStyles.detail}>{product.category}</span>
        </span>
      ),
    },
    {
      key: 'value',
      header: `Inventory value (${CURRENCY_SYMBOL})`,
      sortValue: (product) => product.totals.inventory_value,
      cell: (product) => formatWhole(product.totals.inventory_value),
    },
    {
      key: 'units',
      header: 'Units on hand',
      sortValue: (product) => product.totals.units_on_hand,
      cell: (product) => formatWhole(product.totals.units_on_hand),
    },
    {
      key: 'sold',
      header: `Units sold, ${coverWeeks} weeks`,
      sortValue: (product) => product.totals.units_sold,
      cell: (product) => formatWhole(product.totals.units_sold),
    },
    {
      key: 'cover',
      header: 'Weeks of cover',
      sortValue: (product) => coverSortValue(product.totals),
      cell: (product) => formatCover(product.totals),
    },
    {
      key: 'reorder',
      header: 'At or below reorder point',
      sortValue: (product) => product.totals.items_below_reorder,
      cell: (product) => `${formatWhole(product.totals.items_below_reorder)} of ${
        formatWhole(product.totals.items)}`,
    },
  ];

  return (
    <Section
      title="Stock by product"
      actions={
        products.length > TOP_COUNT && (
          <Button onClick={() => setIsEverythingShown(!isEverythingShown)}>
            {isEverythingShown ? `Show ${TOP_COUNT} rows` : `Show all ${products.length} products`}
          </Button>
        )
      }
    >
      <p className={styles.hint}>
        Sort by weeks of cover: the highest figures are the slowest-moving products, the lowest
        the fastest.
      </p>
      <DataTable
        label="Product stock table"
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
