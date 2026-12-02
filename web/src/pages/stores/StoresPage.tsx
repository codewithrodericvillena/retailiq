import type { ReportApi } from '../../api/api-client';
import type { Stores } from '../../api/api-types';
import {
  EmployeeSales, KeyFigures, MetricDefinitions, RegionComparison, StoreComparison, StoreTrends,
} from '../../domain';
import {
  formatMoney, formatPercent, formatWhole, pointChange, relativeChange,
} from '../../lib/format-values';
import { ReportPage } from '../ReportPage';
import { useUrlSort } from '../useReportFilters';

const STORE_SORT_KEYS = [
  'revenue', 'change', 'per-day', 'peers', 'profit', 'margin', 'returns', 'discounts', 'name',
] as const;
const EMPLOYEE_SORT_KEYS = [
  'sales', 'change', 'orders', 'order-value', 'basket', 'discounts', 'name', 'store',
] as const;

export function StoresPage({ api }: { api: ReportApi }) {
  const [storeSort, setStoreSort] = useUrlSort(STORE_SORT_KEYS, 'revenue');
  const [employeeSort, setEmployeeSort] = useUrlSort(EMPLOYEE_SORT_KEYS, 'sales', {
    column: 'employee_sort', direction: 'employee_order',
  });

  return (
    <ReportPage
      api={api}
      title="Store performance"
      load={api.getStores}
      isEmpty={(report) => report.stores.length === 0}
    >
      {(report, { comparisonLabel }) => {
        const compared = comparisonLabel.toLowerCase();
        return (
          <>
            <StoreFigures report={report} comparisonLabel={comparisonLabel} />
            <StoreComparison
              stores={report.stores}
              comparisonLabel={compared}
              sort={storeSort}
              onSortChange={setStoreSort}
            />
            <StoreTrends
              stores={report.stores}
              trend={report.trend}
              granularity={report.granularity}
              comparisonLabel={comparisonLabel}
            />
            <RegionComparison regions={report.regions} comparisonLabel={compared} />
            <EmployeeSales
              employees={report.employees}
              comparisonLabel={compared}
              coverage={
                report.all_net_sales > 0 ? report.employee_net_sales / report.all_net_sales : null
              }
              sort={employeeSort}
              onSortChange={setEmployeeSort}
            />
            <MetricDefinitions
              terms={[
                'Net revenue', 'Gross profit', 'Gross margin', 'Trading days', 'Revenue per day',
                'Similar stores', 'Return rate', 'Discount rate', 'Employee net sales',
                'Items per order',
              ]}
            >
              Regions are those of the stores when the sale happened.
            </MetricDefinitions>
          </>
        );
      }}
    </ReportPage>
  );
}

type StoreFiguresProps = { report: Stores; comparisonLabel: string };

function StoreFigures({ report, comparisonLabel }: StoreFiguresProps) {
  const { totals, comparison_totals: previous } = report;
  const growth = (current: number | null, earlier: number | null | undefined) =>
    current === null ? null : relativeChange(current, earlier ?? null);
  // Stores arrive ranked, so the first is the largest.
  const largest = report.stores[0];
  const earlierShare =
    largest?.comparison_totals && previous && previous.net_revenue > 0
      ? largest.comparison_totals.net_revenue / previous.net_revenue
      : null;

  return (
    <KeyFigures
      comparisonLabel={previous ? comparisonLabel.toLowerCase() : null}
      headline={{
        label: 'Net revenue',
        value: formatMoney(totals.net_revenue),
        change: growth(totals.net_revenue, previous?.net_revenue),
      }}
      supporting={[
        {
          label: 'Stores trading',
          value: formatWhole(totals.stores_trading),
          change: growth(totals.stores_trading, previous?.stores_trading),
          higherIsBetter: null,
        },
        {
          label: 'Revenue per store',
          value: totals.revenue_per_store === null ? 'n/a' : formatMoney(totals.revenue_per_store),
          change: growth(totals.revenue_per_store, previous?.revenue_per_store),
        },
        {
          label: 'Gross profit',
          value: formatMoney(totals.gross_profit),
          change: growth(totals.gross_profit, previous?.gross_profit),
        },
        {
          label: 'Gross margin',
          value: formatPercent(totals.gross_margin),
          change: pointChange(totals.gross_margin, previous?.gross_margin ?? null),
          unit: 'points',
        },
        {
          label: largest ? `Largest store: ${largest.store_name}` : 'Largest store',
          value: formatPercent(largest?.revenue_share ?? null),
          change: pointChange(largest?.revenue_share ?? null, earlierShare),
          unit: 'points',
          higherIsBetter: null,
        },
      ]}
    />
  );
}
