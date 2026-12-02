import type { ReportApi } from '../../api/api-client';
import type { Inventory } from '../../api/api-types';
import {
  KeyFigures, MetricDefinitions, OptionalFilter, STOCK_MEASURES, StockAlerts, StockBreakdown,
  StockProducts, StockTrend,
} from '../../domain';
import { formatCover } from '../../domain/stock-cover';
import {
  formatDate, formatDateRange, formatMoney, formatWhole, relativeChange,
} from '../../lib/format-values';
import { SelectField } from '../../ui';
import { ReportPage } from '../ReportPage';
import { useReportFilters, useUrlOption, useUrlSort } from '../useReportFilters';

const SORT_KEYS = ['value', 'units', 'sold', 'cover', 'reorder', 'name'] as const;
const MEASURE_KEYS = STOCK_MEASURES.map((option) => option.value);

export function InventoryPage({ api }: { api: ReportApi }) {
  const { filters, updateFilters } = useReportFilters();
  const [measure, setMeasure] = useUrlOption('measure', MEASURE_KEYS, 'value');
  const [sort, setSort] = useUrlSort(SORT_KEYS, 'value');

  return (
    <ReportPage
      api={api}
      title="Inventory analytics"
      extraKey={[filters.category]}
      load={(query, signal) => api.getInventory({ ...query, category: filters.category }, signal)}
      isEmpty={(report) => report.as_of === null || report.products.length === 0}
      emptyDescription={(report) => `There is no stock count on or before ${
        formatDate(report.period.end)} for these filters.`}
      scope={describeCount}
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
            <StockFigures report={report} comparisonLabel={comparisonLabel} />
            <StockAlerts alerts={report.alerts} />
            <StockTrend
              trend={report.trend}
              measure={measure}
              controls={
                <SelectField
                  label="Show"
                  value={measure}
                  options={STOCK_MEASURES}
                  onValueChange={(value) => {
                    const chosen = STOCK_MEASURES.find((option) => option.value === value);
                    if (chosen) setMeasure(chosen.value);
                  }}
                />
              }
            />
            <StockBreakdown
              dimension="Category"
              title="Stock by category"
              members={report.categories}
              totalValue={report.totals.inventory_value}
              comparisonLabel={compared}
            />
            <StockBreakdown
              dimension="Region"
              title="Stock by region"
              members={report.regions}
              totalValue={report.totals.inventory_value}
              comparisonLabel={compared}
            />
            <StockProducts
              products={report.products}
              coverWeeks={report.cover_weeks}
              sort={sort}
              onSortChange={setSort}
            />
            <MetricDefinitions
              terms={[
                'Stock count', 'Inventory value', 'Item', 'Reorder point', 'Weeks of cover',
                'Share',
              ]}
            >
              Category and region are those in force on the count date.
            </MetricDefinitions>
          </>
        );
      }}
    </ReportPage>
  );
}

/** Stock is a position on one date, so the line says which count the figures come from. */
function describeCount(report: Inventory): string {
  const { as_of: counted, comparison_as_of: earlier, period } = report;
  if (!counted) return `No stock count on or before ${formatDate(period.end)}.`;
  const within = counted >= period.start;
  const source = within
    ? `Stock as counted on ${formatDate(counted)}, the latest weekly count in `
      + `${formatDateRange(period.start, period.end)}.`
    : `No weekly count falls inside ${formatDateRange(period.start, period.end)}. `
      + `Stock is from the latest earlier count, on ${formatDate(counted)}.`;
  return earlier
    ? `${source} Compared with the count on ${formatDate(earlier)}.`
    : `${source} No earlier count is available to compare with.`;
}

type StockFiguresProps = { report: Inventory; comparisonLabel: string };

function StockFigures({ report, comparisonLabel }: StockFiguresProps) {
  const { totals, comparison_totals: previous } = report;
  const growth = (current: number, earlier: number | undefined) =>
    relativeChange(current, earlier ?? null);

  return (
    <KeyFigures
      comparisonLabel={previous ? comparisonLabel.toLowerCase() : null}
      headline={{
        label: 'Inventory value, at cost',
        value: formatMoney(totals.inventory_value),
        change: growth(totals.inventory_value, previous?.inventory_value),
        higherIsBetter: null,
      }}
      supporting={[
        {
          label: 'Units on hand',
          value: formatWhole(totals.units_on_hand),
          change: growth(totals.units_on_hand, previous?.units_on_hand),
          higherIsBetter: null,
        },
        {
          label: 'Weeks of cover',
          value: formatCover(totals),
          change: totals.weeks_of_cover === null
            ? null
            : relativeChange(totals.weeks_of_cover, previous?.weeks_of_cover ?? null),
          higherIsBetter: null,
        },
        {
          label: 'Items at or below reorder point',
          value: `${formatWhole(totals.items_below_reorder)} of ${formatWhole(totals.items)}`,
          change: growth(totals.items_below_reorder, previous?.items_below_reorder),
          higherIsBetter: false,
        },
        {
          label: 'Items out of stock',
          value: `${formatWhole(totals.items_out_of_stock)} of ${formatWhole(totals.items)}`,
          change: growth(totals.items_out_of_stock, previous?.items_out_of_stock),
          higherIsBetter: false,
        },
      ]}
    />
  );
}
