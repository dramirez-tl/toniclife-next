'use client';

// CurrentPeriodCommissionCard — Comisión del periodo EN CURSO «al último cálculo» en el portal del
// distribuidor. Es el mismo dato que el admin ve en la ficha («Comisión del periodo · al último cálculo»):
// neto con su régimen fiscal, de dónde sale (subtotal e impuestos) y cuándo se calculó. Es un ESTIMADO: el
// API lo recalcula varias veces al día y queda firme al cierre del periodo. No calcula nada en el navegador.

import { useLocale, useTranslations } from 'next-intl';
import { Card, CardContent } from '@/components/ui/card';
import { ClockIcon, CurrencyDollarIcon, InformationCircleIcon, SparklesIcon } from '@heroicons/react/24/outline';
import { knownTaxRegime, type CurrentPeriodEstimate } from '@/lib/commissions/current-period-estimate';

interface CurrentPeriodCommissionCardProps {
  estimate: CurrentPeriodEstimate;
  /** Nombre del periodo en curso («DICIEMBRE 2026»). */
  periodName: string;
  /** Moneda del distribuidor: respaldo cuando el API no etiqueta la moneda de las filas. */
  currencyCode: string;
  isLoading?: boolean;
  /** Lo cobrado en el último cierre, para dar contexto. */
  prevPeriodName?: string | null;
  prevPeriodNet?: number | null;
}

export function CurrentPeriodCommissionCard({
  estimate,
  periodName,
  currencyCode,
  isLoading = false,
  prevPeriodName,
  prevPeriodNet,
}: CurrentPeriodCommissionCardProps) {
  const t = useTranslations('distributor.commissions.currentEstimate');
  const locale = useLocale();

  const currency = estimate.currencyCode || currencyCode || 'MXN';
  const money = (value: number, code = currency) =>
    new Intl.NumberFormat(code === 'USD' ? 'en-US' : 'es-MX', {
      style: 'currency',
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);

  const calculatedAt = estimate.calculatedAt
    ? new Date(estimate.calculatedAt).toLocaleString(locale === 'en' ? 'en-US' : 'es-MX', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : null;

  const regime = knownTaxRegime(estimate.taxRegime);
  const breakdown = [
    t('subtotal', { amount: money(estimate.subtotal) }),
    estimate.iva > 0 ? t('iva', { amount: money(estimate.iva) }) : null,
    estimate.ivaWithholding > 0 ? t('ivaWithholding', { amount: money(estimate.ivaWithholding) }) : null,
    estimate.resico > 0 ? t('resico', { amount: money(estimate.resico) }) : null,
    estimate.isr > 0 ? t('isr', { amount: money(estimate.isr) }) : null,
  ].filter((part): part is string => !!part);

  return (
    <Card className="border-0 shadow-md" data-testid="current-period-commission">
      <CardContent className="p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <CurrencyDollarIcon className="h-5 w-5 text-[#3E667D]" />
          <h3 className="text-sm font-semibold uppercase tracking-wide text-gray-700">
            {t('title', { period: periodName })}
          </h3>
          <span className="rounded-full border border-[#3E667D]/25 bg-[#3E667D]/10 px-2.5 py-0.5 text-xs font-medium text-[#3E667D]">
            {t('badge')}
          </span>
        </div>

        {isLoading ? (
          <div className="mt-5 space-y-3" aria-hidden="true">
            <div className="h-10 w-56 animate-pulse rounded-lg bg-gray-100" />
            <div className="h-4 w-80 max-w-full animate-pulse rounded bg-gray-100" />
          </div>
        ) : estimate.exists ? (
          <div className="mt-4">
            <p className="flex flex-wrap items-baseline gap-2">
              <span className="text-4xl font-bold tracking-tight text-gray-900 tabular-nums">{money(estimate.net)}</span>
              <span className="rounded bg-gray-100 px-1.5 py-0.5 text-xs font-semibold text-gray-600">{currency}</span>
            </p>
            <p className="mt-1 text-sm text-gray-600">
              {regime ? t('netWithRegime', { regime: t(`regime.${regime}`) }) : t('net')}
            </p>
            <p className="mt-2 text-sm text-gray-500 tabular-nums">{breakdown.join(' · ')}</p>
            {estimate.companyWithholdings > 0 && (
              <p className="mt-2 text-sm text-orange-700 tabular-nums">
                {t('companyWithholding', { amount: money(estimate.companyWithholdings) })}
                {estimate.withholdingsProjected && <span className="ml-1 text-xs">({t('companyWithholdingPending')})</span>}
                <span className="ml-2 font-semibold">{t('netToDeposit', { amount: money(estimate.netToDeposit) })}</span>
              </p>
            )}
          </div>
        ) : (
          <div className="mt-4">
            <p className="text-2xl font-semibold text-gray-400">{t('emptyTitle')}</p>
            <p className="mt-1 max-w-xl text-sm text-gray-500">{t('emptyBody', { period: periodName })}</p>
          </div>
        )}

        {!isLoading && (
          <div className="mt-5 space-y-2 border-t border-gray-100 pt-4 text-sm text-gray-500">
            {calculatedAt && (
              <p className="flex items-center gap-2">
                <ClockIcon className="h-4 w-4 shrink-0 text-gray-400" />
                {t('lastCalculation', { date: calculatedAt })}
              </p>
            )}
            {estimate.exists && (
              <p className="flex items-start gap-2">
                <InformationCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" />
                <span>{t('estimateNote')}</span>
              </p>
            )}
          </div>
        )}

        {/* Lo COBRADO del último cierre, para dar contexto mientras corre el periodo actual. */}
        {prevPeriodNet != null && prevPeriodName && (
          <div className="mt-5 inline-flex flex-wrap items-center gap-2 rounded-full bg-[#3E667D]/10 px-4 py-2">
            <SparklesIcon className="h-4 w-4 text-[#3E667D]" />
            <span className="text-sm text-gray-600">{t('prevPeriodTotal', { period: prevPeriodName })}</span>
            <span className="text-base font-bold text-[#3E667D] tabular-nums">{money(prevPeriodNet, currencyCode || 'MXN')}</span>
            <span className="rounded bg-[#3E667D]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#3E667D]">
              {currencyCode || 'MXN'}
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
