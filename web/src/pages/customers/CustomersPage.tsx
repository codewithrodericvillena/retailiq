import type { ReportApi } from '../../api/api-client';
import type { Customers } from '../../api/api-types';
import {
  CUSTOMER_MEASURES, CustomerGroups, CustomerSegments, CustomerTrend, KeyFigures,
  MetricDefinitions, TopCustomers,
} from '../../domain';
import {
  formatDate, formatDateRange, formatDecimal, formatExactMoney, formatPercent, formatWhole,
  pointChange, relativeChange,
} from '../../lib/format-values';
import { SelectField } from '../../ui';
import { ReportPage } from '../ReportPage';
import { useUrlOption } from '../useReportFilters';

const MEASURE_KEYS = CUSTOMER_MEASURES.map((option) => option.value);

export function CustomersPage({ api }: { api: ReportApi }) {
  const [measure, setMeasure] = useUrlOption('measure', MEASURE_KEYS, 'active');

  return (
    <ReportPage
      api={api}
      title="Customer analytics"
      load={api.getCustomers}
      isEmpty={(report) => report.totals.active_customers === 0}
      emptyDescription={(report) => `No customer placed an order between ${
        formatDateRange(report.period.start, report.period.end)} for these filters.`}
      scopeNote={describeCoverage}
    >
      {(report, { comparisonLabel }) => {
        const { totals } = report;
        return (
          <>
            <CustomerFigures report={report} comparisonLabel={comparisonLabel} />
            <CustomerTrend
              trend={report.trend}
              granularity={report.granularity}
              measure={measure}
              comparisonLabel={comparisonLabel}
              controls={
                <SelectField
                  label="Show"
                  value={measure}
                  options={CUSTOMER_MEASURES}
                  onValueChange={(value) => {
                    const chosen = CUSTOMER_MEASURES.find((option) => option.value === value);
                    if (chosen) setMeasure(chosen.value);
                  }}
                />
              }
            />
            <CustomerSegments segments={report.segments} asOf={formatDate(report.period.end)} />
            <CustomerGroups
              title="New and returning customers"
              label="New and returning customers table"
              dimension="Group"
              groups={report.groups}
              totalCustomers={totals.active_customers}
              totalRevenue={totals.net_revenue}
            />
            <CustomerGroups
              title="Customers by number of orders"
              label="Order frequency table"
              dimension="Orders in the period"
              groups={report.frequency}
              totalCustomers={totals.active_customers}
              totalRevenue={totals.net_revenue}
            />
            <TopCustomers customers={report.top_customers} />
            <MetricDefinitions
              terms={[
                'Active customer', 'New customer', 'Returning customer', 'Orders per customer',
                'Average order value', 'Repeat customer rate', 'RFM segment', 'Lifetime value',
              ]}
            >
              Region is the customer&apos;s current region. Orders with no customer attached are
              left out of every figure on this page.
            </MetricDefinitions>
          </>
        );
      }}
    </ReportPage>
  );
}

/** Customer figures cover only orders that name a customer, so the page says how many do. */
function describeCoverage({ identified_orders: identified, all_orders: all }: Customers): string {
  const share = formatPercent(all > 0 ? identified / all : null);
  return `${share} of orders in this period have a customer attached; the rest are anonymous `
    + 'sales and are not counted here.';
}

type CustomerFiguresProps = { report: Customers; comparisonLabel: string };

function CustomerFigures({ report, comparisonLabel }: CustomerFiguresProps) {
  const { totals, comparison_totals: previous } = report;
  const growth = (current: number, earlier: number | undefined) =>
    relativeChange(current, earlier ?? null);

  return (
    <KeyFigures
      comparisonLabel={previous ? comparisonLabel.toLowerCase() : null}
      headline={{
        label: 'Active customers',
        value: formatWhole(totals.active_customers),
        change: growth(totals.active_customers, previous?.active_customers),
      }}
      supporting={[
        {
          label: 'New customers',
          value: formatWhole(totals.new_customers),
          change: growth(totals.new_customers, previous?.new_customers),
        },
        {
          label: 'Returning customers',
          value: formatWhole(totals.returning_customers),
          change: growth(totals.returning_customers, previous?.returning_customers),
        },
        {
          label: 'Orders per customer',
          value: formatDecimal(totals.orders_per_customer),
          change: totals.orders_per_customer === null
            ? null
            : relativeChange(totals.orders_per_customer, previous?.orders_per_customer ?? null),
        },
        {
          label: 'Average order',
          value: formatExactMoney(totals.average_order_value),
          change: totals.average_order_value === null
            ? null
            : relativeChange(totals.average_order_value, previous?.average_order_value ?? null),
        },
        {
          label: 'Repeat customers',
          value: formatPercent(totals.repeat_rate),
          change: pointChange(totals.repeat_rate, previous?.repeat_rate ?? null),
          unit: 'points',
        },
      ]}
    />
  );
}
