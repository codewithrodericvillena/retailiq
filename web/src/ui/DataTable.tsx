import type { ReactNode } from 'react';

import styles from './DataTable.module.css';

export type Column<Row> = {
  key: string;
  header: string;
  cell: (row: Row, position: number) => ReactNode;
  /** Columns with a sort value can be sorted when the table receives `onSortChange`. */
  sortValue?: (row: Row) => number | string;
  /** Left-align a column of words; figures stay right-aligned. */
  isText?: boolean;
};

export type Sort = { key: string; direction: 'ascending' | 'descending' };

type DataTableProps<Row> = {
  /** Names the table for assistive technology. */
  label: string;
  /** The first column names the row and stays in view while the others scroll. */
  columns: Column<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  sort?: Sort;
  onSortChange?: (sort: Sort) => void;
  /** Show only the first rows, after sorting. */
  limit?: number;
  /** Scroll long tables inside their own box, keeping the header in view. */
  isHeightLimited?: boolean;
};

export function DataTable<Row>({
  label, columns, rows, rowKey, sort, onSortChange, limit, isHeightLimited = false,
}: DataTableProps<Row>) {
  const visible = sortRows(rows, columns, sort).slice(0, limit);
  const scrollClass = isHeightLimited ? styles.limited : styles.scroll;

  return (
    <div className={styles.wrapper}>
      <p className={styles.hint}>Scroll the table sideways to see all figures.</p>
      {/* Keyboard users need focus on the region to scroll it. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <div className={scrollClass} tabIndex={0} role="region" aria-label={label}>
        <table className={styles.table}>
          <thead>
            <tr>
              {columns.map((column) => {
                const sorted = sort?.key === column.key ? sort.direction : undefined;
                return (
                  <th
                    key={column.key}
                    scope="col"
                    aria-sort={sorted}
                    className={column.isText ? styles.text : undefined}
                  >
                    {onSortChange && column.sortValue ? (
                      <button
                        type="button"
                        className={styles.sortButton}
                        onClick={() => onSortChange(nextSort(column.key, sorted))}
                      >
                        {column.header}
                        <span aria-hidden="true" className={styles.arrow}>
                          {sorted === 'ascending' ? '▲' : sorted === 'descending' ? '▼' : ''}
                        </span>
                      </button>
                    ) : (
                      column.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visible.map((row, position) => (
              <tr key={rowKey(row)}>
                {columns.map((column, index) => {
                  const content = column.cell(row, position);
                  return index === 0 ? (
                    <th key={column.key} scope="row">{content}</th>
                  ) : (
                    <td key={column.key} className={column.isText ? styles.text : undefined}>
                      {content}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** A newly chosen column starts with its largest values; choosing it again reverses it. */
function nextSort(key: string, current: Sort['direction'] | undefined): Sort {
  return { key, direction: current === 'descending' ? 'ascending' : 'descending' };
}

function sortRows<Row>(rows: readonly Row[], columns: Column<Row>[], sort?: Sort): Row[] {
  const value = columns.find((column) => column.key === sort?.key)?.sortValue;
  if (!sort || !value) return [...rows];
  const sign = sort.direction === 'ascending' ? 1 : -1;
  return rows.toSorted((a, b) => {
    const [left, right] = [value(a), value(b)];
    return left === right ? 0 : left < right ? -sign : sign;
  });
}
