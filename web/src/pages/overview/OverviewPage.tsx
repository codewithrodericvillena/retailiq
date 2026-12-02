import type { ReportApi } from '../../api/api-client';
import type { Overview } from '../../api/api-types';
import { KeyFigures, MetricDefinitions, RevenueTrend, StoreRanking } from '../../domain';
import {
  formatExactMoney, formatMoney, formatPercent, formatWhole, pointChange, relativeChange,
} from '../../lib/format-values';
import { ReportPage } from '../ReportPage';

export function OverviewPage({ api }: { api: ReportApi }) {
  return (
    <ReportPage
      api={api}
      title="Executive overview"
      load={api.getOverview}
      isEmpty={(report) => report.stores.length === 0}
    >
      {(report, { comparisonLabel }) => (
        <>
          <OverviewFigures report={report} comparisonLabel={comparisonLabel} />
          <RevenueTrend
            trend={report.trend}
            granularity={report.granularity}
            comparisonLabel={comparisonLabel}
          />
          <StoreRanking stores={report.stores} comparisonLabel={comparisonLabel.toLowerCase()} />
          <MetricDefinitions
            terms={[
              'Net revenue', 'Gross profit', 'Gross margin', 'Orders', 'Average order value',
              'Return rate',
            ]}
          >
            Refunds and returned units count on the date of the return, not of the sale.
          </MetricDefinitions>
        </>
      )}
    </ReportPage>
  );
}

type OverviewFiguresProps = { report: Overview; comparisonLabel: string };

/** Revenue and its growth lead; the other figures support them. */
function OverviewFigures({ report, comparisonLabel }: OverviewFiguresProps) {
  const { totals, comparison_totals: previous } = report;
  const growth = (current: number, earlier: number | null | undefined) =>
    relativeChange(current, earlier ?? null);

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
          label: 'Orders',
          value: formatWhole(totals.orders),
          change: growth(totals.orders, previous?.orders),
        },
        {
          label: 'Average order value',
          value: formatExactMoney(totals.average_order_value),
          change:
            totals.average_order_value === null
              ? null
              : growth(totals.average_order_value, previous?.average_order_value),
        },
        {
          label: 'Return rate',
          value: formatPercent(totals.return_rate),
          change: pointChange(totals.return_rate, previous?.return_rate ?? null),
          unit: 'points',
          higherIsBetter: false,
        },
      ]}
    />
  );
}
