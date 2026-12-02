import { useState } from 'react';

import type { EmployeeSales as Employee } from '../api/api-types';
import {
  CURRENCY_SYMBOL, formatDecimal, formatExactMoney, formatPercent, formatWhole, relativeChange,
} from '../lib/format-values';
import { Button, DataTable, Delta, Section, type Column, type Sort } from '../ui';
import styles from './RowName.module.css';
import hint from './TableHint.module.css';

const TOP_COUNT = 10;

type EmployeeSalesProps = {
  employees: Employee[];
  comparisonLabel: string;
  /** The share of net sales recorded against an employee; the rest is online. */
  coverage: number | null;
  sort: Sort;
  onSortChange: (sort: Sort) => void;
};

export function EmployeeSales({
  employees, comparisonLabel, coverage, sort, onSortChange,
}: EmployeeSalesProps) {
  const [isEverythingShown, setIsEverythingShown] = useState(false);
  const growth = (employee: Employee) =>
    relativeChange(employee.net_sales, employee.comparison_net_sales);
  const low = Number.NEGATIVE_INFINITY;

  const columns: Column<Employee>[] = [
    {
      key: 'name',
      header: 'Employee',
      sortValue: (employee) => employee.employee_name,
      cell: (employee) => (
        <span translate="no">
          {employee.employee_name}
          <span className={styles.detail}>{employee.job_title}</span>
        </span>
      ),
    },
    {
      key: 'store',
      header: 'Main store',
      isText: true,
      sortValue: (employee) => employee.store_name ?? '',
      cell: (employee) => <span translate="no">{employee.store_name ?? 'n/a'}</span>,
    },
    {
      key: 'sales',
      header: `Net sales (${CURRENCY_SYMBOL})`,
      sortValue: (employee) => employee.net_sales,
      cell: (employee) => formatWhole(employee.net_sales),
    },
    {
      key: 'change',
      header: `vs ${comparisonLabel}`,
      sortValue: (employee) => growth(employee) ?? low,
      cell: (employee) => <Delta change={growth(employee)} />,
    },
    {
      key: 'orders',
      header: 'Orders',
      sortValue: (employee) => employee.orders,
      cell: (employee) => formatWhole(employee.orders),
    },
    {
      key: 'order-value',
      header: 'Average order',
      sortValue: (employee) => employee.average_order_value ?? low,
      cell: (employee) => formatExactMoney(employee.average_order_value),
    },
    {
      key: 'basket',
      header: 'Items per order',
      sortValue: (employee) => employee.units_per_order ?? low,
      cell: (employee) => formatDecimal(employee.units_per_order),
    },
    {
      key: 'discounts',
      header: 'Discount rate',
      sortValue: (employee) => employee.discount_rate ?? low,
      cell: (employee) => formatPercent(employee.discount_rate),
    },
  ];

  return (
    <Section
      title="Employee sales"
      actions={
        employees.length > TOP_COUNT && (
          <Button onClick={() => setIsEverythingShown(!isEverythingShown)}>
            {isEverythingShown
              ? `Show ${TOP_COUNT} rows`
              : `Show all ${employees.length} employees`}
          </Button>
        )
      }
    >
      <p className={hint.hint}>
        What each person sold at the till, after discounts and before refunds.
        {coverage !== null && ` ${formatPercent(coverage)} of net sales are recorded against an
        employee; online orders have no cashier.`}
      </p>
      <DataTable
        label="Employee sales table"
        columns={columns}
        rows={employees}
        rowKey={(employee) => employee.employee_code}
        sort={sort}
        onSortChange={onSortChange}
        limit={isEverythingShown ? undefined : TOP_COUNT}
      />
    </Section>
  );
}
