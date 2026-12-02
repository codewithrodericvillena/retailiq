import type { PaymentMethod, RefundReason } from '../api/api-types';
import {
  CURRENCY_SYMBOL, formatExactMoney, formatPercent, formatWhole, relativeChange,
} from '../lib/format-values';
import { DataTable, Delta, Section, ShareBar, type Column } from '../ui';
import hint from './TableHint.module.css';

type RefundReasonsProps = {
  /** Already ordered by refund amount, highest first. */
  reasons: RefundReason[];
  totalRefunds: number;
  comparisonLabel: string;
};

export function RefundReasons({ reasons, totalRefunds, comparisonLabel }: RefundReasonsProps) {
  const highest = Math.max(...reasons.map((reason) => reason.totals.refunds), 0);

  const columns: Column<RefundReason>[] = [
    { key: 'reason', header: 'Reason', cell: (reason) => reason.key },
    {
      key: 'refunds',
      header: `Refunds (${CURRENCY_SYMBOL})`,
      cell: (reason) => (
        <>
          {formatWhole(reason.totals.refunds)}
          <ShareBar value={reason.totals.refunds} largest={highest} />
        </>
      ),
    },
    {
      key: 'share',
      header: 'Share',
      cell: (reason) =>
        formatPercent(totalRefunds > 0 ? reason.totals.refunds / totalRefunds : null),
    },
    {
      key: 'change',
      header: `vs ${comparisonLabel}`,
      cell: (reason) => (
        <Delta
          change={relativeChange(
            reason.totals.refunds, reason.comparison_totals?.refunds ?? null)}
          higherIsBetter={false}
        />
      ),
    },
    { key: 'units', header: 'Units returned', cell: (r) => formatWhole(r.totals.units_returned) },
    { key: 'returns', header: 'Returns', cell: (reason) => formatWhole(reason.totals.returns) },
  ];

  return (
    <Section title="Refunds by reason">
      <DataTable
        label="Refunds by reason table"
        columns={columns}
        rows={reasons}
        rowKey={(reason) => reason.key}
      />
    </Section>
  );
}

type PaymentMethodsProps = {
  /** Already ordered by amount, highest first. */
  methods: PaymentMethod[];
  paymentsTotal: number;
  /** Net sales for the same period, which payments should equal. */
  netSales: number;
  comparisonLabel: string;
};

export function PaymentMethods({
  methods, paymentsTotal, netSales, comparisonLabel,
}: PaymentMethodsProps) {
  const highest = Math.max(...methods.map((method) => method.totals.amount), 0);
  const difference = paymentsTotal - netSales;

  const columns: Column<PaymentMethod>[] = [
    { key: 'method', header: 'Method', cell: (method) => method.key },
    {
      key: 'amount',
      header: `Received (${CURRENCY_SYMBOL})`,
      cell: (method) => (
        <>
          {formatWhole(method.totals.amount)}
          <ShareBar value={method.totals.amount} largest={highest} />
        </>
      ),
    },
    { key: 'share', header: 'Share', cell: (method) => formatPercent(method.totals.share) },
    {
      key: 'change',
      header: `vs ${comparisonLabel}`,
      cell: (method) => (
        <Delta
          change={relativeChange(
            method.totals.amount, method.comparison_totals?.amount ?? null)}
        />
      ),
    },
    { key: 'count', header: 'Payments', cell: (method) => formatWhole(method.totals.payments) },
    {
      key: 'average',
      header: 'Average payment',
      cell: (method) => formatExactMoney(method.totals.average_payment),
    },
  ];

  return (
    <Section title="Payments received">
      <p className={hint.hint}>
        {formatExactMoney(paymentsTotal)} received against {formatExactMoney(netSales)} of net
        sales:{' '}
        {Math.abs(difference) < 0.005
          ? 'every sale has been paid for.'
          : `a difference of ${formatExactMoney(difference)}.`}
      </p>
      <DataTable
        label="Payment methods table"
        columns={columns}
        rows={methods}
        rowKey={(method) => method.key}
      />
    </Section>
  );
}
