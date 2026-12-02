import type { ReportApi } from '../../api/api-client';
import type { Finance } from '../../api/api-types';
import {
  FINANCE_MEASURES, FinanceBreakdown, FinanceTrend, IncomeStatement, KeyFigures,
  MetricDefinitions, PaymentMethods, RefundReasons,
} from '../../domain';
import {
  formatMoney, formatPercent, pointChange, relativeChange,
} from '../../lib/format-values';
import { SelectField } from '../../ui';
import { ReportPage } from '../ReportPage';
import { useUrlOption } from '../useReportFilters';

const MEASURE_KEYS = FINANCE_MEASURES.map((option) => option.value);

export function FinancePage({ api }: { api: ReportApi }) {
  const [measure, setMeasure] = useUrlOption('measure', MEASURE_KEYS, 'profit');

  return (
    <ReportPage
      api={api}
      title="Financial analytics"
      load={api.getFinance}
      isEmpty={(report) => report.totals.gross_sales === 0 && report.totals.refunds === 0}
    >
      {(report, { comparisonLabel }) => {
        const compared = comparisonLabel.toLowerCase();
        return (
          <>
            <FinanceFigures report={report} comparisonLabel={comparisonLabel} />
            <IncomeStatement
              totals={report.totals}
              comparisonTotals={report.comparison_totals}
              comparisonLabel={comparisonLabel}
            />
            <FinanceTrend
              trend={report.trend}
              granularity={report.granularity}
              measure={measure}
              comparisonLabel={comparisonLabel}
              controls={
                <SelectField
                  label="Show"
                  value={measure}
                  options={FINANCE_MEASURES}
                  onValueChange={(value) => {
                    const chosen = FINANCE_MEASURES.find((option) => option.value === value);
                    if (chosen) setMeasure(chosen.value);
                  }}
                />
              }
            />
            <FinanceBreakdown
              dimension="Category"
              title="Profit by category"
              members={report.categories}
              comparisonLabel={compared}
            />
            <FinanceBreakdown
              dimension="Region"
              title="Profit by region"
              members={report.regions}
              comparisonLabel={compared}
            />
            <RefundReasons
              reasons={report.refund_reasons}
              totalRefunds={report.totals.refunds}
              comparisonLabel={compared}
            />
            {report.payments_total && (
              <PaymentMethods
                methods={report.payment_methods}
                paymentsTotal={report.payments_total.amount}
                netSales={report.totals.net_sales}
                comparisonLabel={compared}
              />
            )}
            <MetricDefinitions
              terms={[
                'Gross sales', 'Discount rate', 'Net sales', 'Refund rate', 'Net revenue',
                'Cost of goods sold', 'Gross profit', 'Gross margin', 'Payments received',
              ]}
            >
              Category and region are those in force when the sale happened. Refunds count on the
              date of the return.
            </MetricDefinitions>
          </>
        );
      }}
    </ReportPage>
  );
}

type FinanceFiguresProps = { report: Finance; comparisonLabel: string };

function FinanceFigures({ report, comparisonLabel }: FinanceFiguresProps) {
  const { totals, comparison_totals: previous } = report;
  const growth = (current: number, earlier: number | undefined) =>
    relativeChange(current, earlier ?? null);

  return (
    <KeyFigures
      comparisonLabel={previous ? comparisonLabel.toLowerCase() : null}
      headline={{
        label: 'Gross profit',
        value: formatMoney(totals.gross_profit),
        change: growth(totals.gross_profit, previous?.gross_profit),
      }}
      supporting={[
        {
          label: 'Net revenue',
          value: formatMoney(totals.net_revenue),
          change: growth(totals.net_revenue, previous?.net_revenue),
        },
        {
          label: 'Cost of goods sold',
          value: formatMoney(totals.cost_of_goods_sold),
          change: growth(totals.cost_of_goods_sold, previous?.cost_of_goods_sold),
          higherIsBetter: null,
        },
        {
          label: 'Gross margin',
          value: formatPercent(totals.gross_margin),
          change: pointChange(totals.gross_margin, previous?.gross_margin ?? null),
          unit: 'points',
        },
        {
          label: 'Discount rate',
          value: formatPercent(totals.discount_rate),
          change: pointChange(totals.discount_rate, previous?.discount_rate ?? null),
          unit: 'points',
          higherIsBetter: false,
        },
        {
          label: 'Refunds, % of net sales',
          value: formatPercent(totals.refund_rate),
          change: pointChange(totals.refund_rate, previous?.refund_rate ?? null),
          unit: 'points',
          higherIsBetter: false,
        },
      ]}
    />
  );
}
