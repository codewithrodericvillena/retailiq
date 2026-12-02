import type { ReportApi } from '../../api/api-client';
import type { Grain, Sales } from '../../api/api-types';
import {
  KeyFigures, MetricDefinitions, OptionalFilter, ProductRanking, RevenueTrend, SalesBreakdown,
} from '../../domain';
import {
  formatMoney, formatPercent, formatWhole, pointChange, relativeChange,
} from '../../lib/format-values';
import { SelectField } from '../../ui';
import { ReportPage } from '../ReportPage';
import { useReportFilters, useUrlOption, useUrlSort } from '../useReportFilters';

const GRAIN_OPTIONS = [
  { value: 'day', label: 'Daily' },
  { value: 'month', label: 'Monthly' },
  { value: 'year', label: 'Yearly' },
] as const;

const SORT_KEYS = ['revenue', 'units', 'change', 'profit', 'margin', 'returns', 'name'] as const;

export function SalesPage({ api }: { api: ReportApi }) {
  const { filters, updateFilters } = useReportFilters();
  // "auto" lets the server choose days or months from the length of the period.
  const [grain, setGrain] = useUrlOption<Grain | 'auto'>(
    'grain', ['auto', 'day', 'month', 'year'], 'auto');
  const [sort, setSort] = useUrlSort(SORT_KEYS, 'revenue');
  const requestedGrain = grain === 'auto' ? null : grain;

  return (
    <ReportPage
      api={api}
      title="Sales analytics"
      extraKey={[filters.category, requestedGrain]}
      load={(query, signal) =>
        api.getSales({ ...query, category: filters.category, grain: requestedGrain }, signal)
      }
      isEmpty={(report) => report.products.length === 0}
      extraFilters={(dataset) => (
        <OptionalFilter
          label="Category"
          anyLabel="All categories"
          value={filters.category}
          options={dataset.categories}
          onChange={(category) => updateFilters({ category })}
        />
      )}
    >
      {(report, { comparisonLabel }) => {
        const compared = comparisonLabel.toLowerCase();
        return (
          <>
            <SalesFigures report={report} comparisonLabel={comparisonLabel} />
            <RevenueTrend
              trend={report.trend}
              granularity={report.granularity}
              comparisonLabel={comparisonLabel}
              controls={
                <SelectField
                  label="Group by"
                  value={report.granularity}
                  options={GRAIN_OPTIONS}
                  onValueChange={(value) => {
                    const chosen = GRAIN_OPTIONS.find((option) => option.value === value);
                    if (chosen) setGrain(chosen.value);
                  }}
                />
              }
            />
            <SalesBreakdown
              dimension="Category"
              title="Sales by category"
              members={report.categories}
              totalRevenue={report.totals.net_revenue}
              comparisonLabel={compared}
            />
            <SalesBreakdown
              dimension="Region"
              title="Sales by region"
              members={report.regions}
              totalRevenue={report.totals.net_revenue}
              comparisonLabel={compared}
            />
            <ProductRanking
              products={report.products}
              comparisonLabel={compared}
              sort={sort}
              onSortChange={setSort}
            />
            <MetricDefinitions
              terms={[
                'Net revenue', 'Gross sales', 'Units sold', 'Discount rate', 'Return rate',
                'Gross margin', 'Share',
              ]}
            >
              Refunds and returned units count on the date of the return, not of the sale.
            </MetricDefinitions>
          </>
        );
      }}
    </ReportPage>
  );
}

type SalesFiguresProps = { report: Sales; comparisonLabel: string };

function SalesFigures({ report, comparisonLabel }: SalesFiguresProps) {
  const { totals, comparison_totals: previous } = report;
  const growth = (current: number, earlier: number | undefined) =>
    relativeChange(current, earlier ?? null);
  const points = (current: number | null, earlier: number | null | undefined) =>
    pointChange(current, earlier ?? null);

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
          label: 'Gross sales',
          value: formatMoney(totals.gross_sales),
          change: growth(totals.gross_sales, previous?.gross_sales),
        },
        {
          label: 'Units sold',
          value: formatWhole(totals.units_sold),
          change: growth(totals.units_sold, previous?.units_sold),
        },
        {
          label: 'Discount rate',
          value: formatPercent(totals.discount_rate),
          change: points(totals.discount_rate, previous?.discount_rate),
          unit: 'points',
          higherIsBetter: false,
        },
        {
          label: 'Return rate',
          value: formatPercent(totals.return_rate),
          change: points(totals.return_rate, previous?.return_rate),
          unit: 'points',
          higherIsBetter: false,
        },
        {
          label: 'Gross margin',
          value: formatPercent(totals.gross_margin),
          change: points(totals.gross_margin, previous?.gross_margin),
          unit: 'points',
        },
      ]}
    />
  );
}
