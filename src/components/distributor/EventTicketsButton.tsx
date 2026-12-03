'use client';

// «Mis boletos» en la barra del panel: de un vistazo, si tiene boletos de
// eventos y para cuál. El boleto completo (con su código QR) vive en
// /distribuidor/eventos; aquí solo se avisa y se lleva.
//
// Sistemas (Diego, 2-dic-2026): "un botón para que revisen rápido si tienen
// boletos de eventos". Mismos datos que la sección Eventos
// (GET /my-events/invitations).

import { useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { CalendarDays, ChevronRight, MapPin, Ticket } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { localeLanguage } from '@/i18n/config';
import { useMyEventInvitations } from '@/hooks/useEventInvitations';
import { navbarTickets, eventDateLabel, ticketBadge } from '@/lib/distributor/navbar';

const EVENTS_HREF = '/distribuidor/eventos';
/** Cuántos eventos caben en la ventanita; el resto se ve en la sección. */
const MAX_EVENTS = 3;

interface Props {
  /** 'light' = barra blanca de escritorio · 'dark' = barra azul del teléfono. */
  tone?: 'light' | 'dark';
}

export function EventTicketsButton({ tone = 'light' }: Props) {
  const t = useTranslations('distributor.navbar');
  const lang = localeLanguage(useLocale());
  const [open, setOpen] = useState(false);
  const { data, isLoading, isError, refetch, isFetching } = useMyEventInvitations();
  const summary = navbarTickets(data);
  const badge = ticketBadge(summary.count);
  const shown = summary.events.slice(0, MAX_EVENTS);
  const hidden = summary.events.length - shown.length;
  const close = () => setOpen(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={
            summary.count > 0 ? t('ticketsAriaCount', { count: summary.count }) : t('tickets')
          }
          title={t('tickets')}
          className={cn(
            'relative inline-flex shrink-0 items-center justify-center rounded-full outline-none transition-colors focus-visible:ring-2',
            tone === 'dark'
              ? 'size-9 text-white hover:bg-white/10 focus-visible:ring-white/60'
              : 'size-10 text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring',
            open && (tone === 'dark' ? 'bg-white/10' : 'bg-accent text-foreground'),
          )}
        >
          <Ticket className="size-5" aria-hidden="true" />
          {badge && (
            <span
              className={cn(
                'absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold leading-none ring-2',
                tone === 'dark'
                  ? 'bg-amber-400 text-slate-900 ring-[#3E667D]'
                  : 'bg-primary text-primary-foreground ring-background',
              )}
              aria-hidden="true"
            >
              {badge}
            </span>
          )}
        </button>
      </PopoverTrigger>

      <PopoverContent align="end" sideOffset={8} className="w-[min(22rem,calc(100vw-1.5rem))] p-0">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <p className="text-sm font-semibold text-foreground">{t('ticketsTitle')}</p>
          {summary.count > 0 && (
            <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-primary">
              {summary.count === 1 ? t('ticketsOne') : t('ticketsMany', { count: summary.count })}
            </span>
          )}
        </div>

        {isLoading ? (
          <div className="space-y-2 p-4" aria-label={t('ticketsLoading')}>
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-9 w-full" />
          </div>
        ) : isError ? (
          <div className="px-4 py-6 text-center">
            <p className="text-sm font-medium text-destructive">{t('ticketsError')}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => refetch()}
              disabled={isFetching}
            >
              {t('retry')}
            </Button>
          </div>
        ) : summary.count === 0 ? (
          <div className="px-5 py-7 text-center">
            <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-full bg-secondary/60 text-primary">
              <Ticket className="size-6" aria-hidden="true" />
            </div>
            <p className="text-sm font-semibold text-foreground">{t('ticketsEmptyTitle')}</p>
            <p className="mx-auto mt-1 max-w-[16rem] text-sm text-muted-foreground">
              {t('ticketsEmptyText')}
            </p>
            <Button asChild variant="outline" size="sm" className="mt-4">
              <Link href={EVENTS_HREF} onClick={close}>
                {t('seeEvents')}
              </Link>
            </Button>
          </div>
        ) : (
          <>
            <ul className="divide-y divide-border">
              {shown.map((ev) => (
                <li key={ev.eventId}>
                  <Link
                    href={EVENTS_HREF}
                    onClick={close}
                    className="flex items-start gap-3 px-4 py-3 outline-none transition-colors hover:bg-accent/60 focus-visible:bg-accent/60"
                  >
                    <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary/60 text-primary">
                      <Ticket className="size-[18px]" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-foreground">{ev.name}</p>
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                        <CalendarDays className="size-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate first-letter:uppercase">
                          {eventDateLabel(ev.eventDate, lang)}
                        </span>
                      </p>
                      {ev.place && (
                        <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                          <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">{ev.place}</span>
                        </p>
                      )}
                      <p className="mt-1 text-xs font-medium text-primary">
                        {[
                          ev.accessType,
                          ev.tickets === 1
                            ? t('ticketsOne')
                            : t('ticketsMany', { count: ev.tickets }),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    <ChevronRight
                      className="mt-2 size-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              ))}
            </ul>
            <div className="border-t border-border p-3">
              {hidden > 0 && (
                <p className="mb-2 text-center text-xs text-muted-foreground">
                  {t('ticketsMore', { count: hidden })}
                </p>
              )}
              <Button asChild size="sm" className="w-full">
                <Link href={EVENTS_HREF} onClick={close}>
                  {t('seeTickets')}
                </Link>
              </Button>
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
