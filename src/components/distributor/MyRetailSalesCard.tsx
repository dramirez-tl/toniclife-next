'use client';

// MyRetailSalesCard — «Mis ventas por liga» de la oficina virtual.
//
// Lo que compró el público atendido por este distribuidor (llegó por su liga o escribió su
// número al pagar): del periodo en curso, cuántas ventas ya se pagaron, los puntos que
// sumaron y cuántas siguen esperando pago; y sus últimas ventas. De quien compra solo se ve
// el nombre de pila con inicial: nunca su teléfono, correo ni dirección.
//
// El periodo y sus números los da el API (tabla de periodos): aquí no se calcula ninguna
// fecha. El dinero (su parte de la diferencia de precios) solo viaja cuando el API lo tiene
// encendido (`showProfit`).
//
// Solo aparece con la venta al público encendida (`enabled`). Un API anterior no tiene la
// ruta: el error se trata como «apagada» y la tarjeta no sale.

import { useLocale, useTranslations } from 'next-intl';
import { ShoppingBagIcon } from '@heroicons/react/24/outline';
import { Badge, Card, CardContent } from '@/components/ui';
import { useMyRetailSales } from '@/hooks/useRetail';
import { formatCurrency } from '@/lib/currency';
import { saleItemsLine } from '@/lib/retail/sales';
import type { RetailSaleStatus } from '@/types/retail';

/** Ventas que se listan en la tarjeta. */
const SALES_SHOWN = 5;

// Texto oscuro sobre fondo claro en los tres estados: se lee sin depender del color.
const STATUS_CLASS: Record<RetailSaleStatus, string> = {
  confirmed: 'border-transparent bg-emerald-100 text-emerald-800',
  pending: 'border-transparent bg-amber-100 text-amber-800',
  cancelled: 'text-muted-foreground',
};

export function MyRetailSalesCard() {
  const t = useTranslations('distributor.dashboard.retailSales');
  const english = useLocale().startsWith('en');
  const lang = english ? 'en' : 'es';
  const { data } = useMyRetailSales({ limit: SALES_SHOWN });

  // Cargando, apagada o un API que aún no conoce la ruta: no hay tarjeta.
  if (!data?.enabled) return null;

  const { period, sales, showProfit, hasMore } = data;
  const number = (value: number) => new Intl.NumberFormat(english ? 'en-US' : 'es-MX').format(value);
  const shortDate = (iso: string) => {
    const date = new Date(iso);
    return Number.isNaN(date.getTime())
      ? ''
      : new Intl.DateTimeFormat(english ? 'en-US' : 'es-MX', { day: 'numeric', month: 'short' }).format(date);
  };

  const stats = [
    { label: t('paidSales'), value: number(period.confirmedSales) },
    { label: t('points'), value: number(period.points) },
    { label: t('pendingSales'), value: number(period.pendingSales) },
  ];

  return (
    <Card className="overflow-hidden border-0 p-0 shadow-md">
      <div className="bg-gradient-to-br from-[#3E667D] to-[#0A4B94] px-5 py-5 text-white">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15">
            <ShoppingBagIcon className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <h3 className="text-lg font-bold leading-tight">{t('title')}</h3>
            <p className="text-sm text-white/80">{t('body')}</p>
          </div>
        </div>
      </div>

      <CardContent className="p-5">
        <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
          {period.periodName ? t('period', { name: period.periodName }) : t('periodFallback')}
        </p>
        <dl className="mt-2 grid grid-cols-3 gap-2">
          {stats.map((stat) => (
            <div key={stat.label} className="rounded-xl border border-border bg-muted/40 px-3 py-2.5">
              <dt className="text-xs leading-tight text-muted-foreground">{stat.label}</dt>
              <dd className="mt-1 text-xl font-bold tabular-nums text-primary">{stat.value}</dd>
            </div>
          ))}
        </dl>

        {showProfit && typeof period.profit === 'number' && (
          <p className="mt-3 flex items-baseline justify-between gap-3 rounded-xl border border-border px-3 py-2.5 text-sm">
            <span className="text-muted-foreground">{t('profit')}</span>
            <span className="whitespace-nowrap font-bold tabular-nums text-primary">
              {formatCurrency(period.profit, period.currencyCode || 'MXN', lang)}
            </span>
          </p>
        )}

        <h4 className="mt-5 text-sm font-semibold text-foreground">{t('lastSales')}</h4>
        {sales.length === 0 ? (
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t('empty')}</p>
        ) : (
          <ul className="mt-2 divide-y divide-border">
            {sales.map((sale) => (
              <li key={sale.orderNumber} className="py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">{sale.buyer}</p>
                    <p className="text-xs text-muted-foreground">
                      {[shortDate(sale.date), t('order', { number: sale.orderNumber })].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <Badge variant="outline" className={`shrink-0 ${STATUS_CLASS[sale.status] ?? ''}`}>
                    {t(`status.${sale.status}`)}
                  </Badge>
                </div>
                <p className="mt-1.5 text-sm leading-snug text-muted-foreground">{saleItemsLine(sale.items)}</p>
                {sale.status !== 'cancelled' && (
                  <p className="mt-1 flex flex-wrap items-baseline gap-x-3 text-sm font-medium tabular-nums text-primary">
                    <span>{t('salePoints', { points: number(sale.points) })}</span>
                    {showProfit && typeof sale.profit === 'number' && (
                      <span>{formatCurrency(sale.profit, sale.currencyCode, lang)}</span>
                    )}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}

        {period.pendingSales > 0 && (
          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{t('pendingNote')}</p>
        )}
        {hasMore && <p className="mt-1 text-xs text-muted-foreground">{t('showingLast', { count: sales.length })}</p>}
      </CardContent>
    </Card>
  );
}
