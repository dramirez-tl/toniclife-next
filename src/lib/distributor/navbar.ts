// Barra superior del panel del distribuidor (escritorio): la lógica que no
// depende de React. Pedido de Sistemas (2-dic-2026): "un navbar para su foto de
// perfil, configuraciones y un botón para que revisen rápido si tienen boletos
// de eventos".

import { ticketState } from '@/lib/events/invitations';
import type { MyEventInvitations } from '@/types/event-invitations';

/** Un evento con boletos que todavía sirven para entrar. */
export interface NavbarTicketEvent {
  eventId: string;
  name: string;
  /** YYYY-MM-DD */
  eventDate: string;
  /** Lugar corto: sede o ciudad. */
  place: string | null;
  /** Tipo de acceso del boleto propio (o del primero vigente). */
  accessType: string | null;
  /** Boletos vigentes en ese evento (el propio y los de sus acompañantes). */
  tickets: number;
  /** Lugares que suman esos boletos y que aún no han entrado. */
  seatsLeft: number;
}

export interface NavbarTickets {
  /** Boletos vigentes en total: es el número del globito. */
  count: number;
  /** Del evento más próximo al más lejano. */
  events: NavbarTicketEvent[];
}

/**
 * Los boletos que el distribuidor puede usar HOY: vigentes o a medio entrar.
 * No cuentan los que ya entraron completos, los que quitaron de la lista ni los
 * de un evento cancelado (esos se ven, apagados, en la sección Eventos).
 */
export function navbarTickets(data: MyEventInvitations | null | undefined): NavbarTickets {
  const events: NavbarTicketEvent[] = [];
  for (const item of data?.items ?? []) {
    const usable = item.tickets.filter((ticket) => {
      const state = ticketState(ticket, item.event.status);
      return state === 'ok' || state === 'partial';
    });
    if (usable.length === 0) continue;
    const own = usable.find((ticket) => ticket.mine) ?? usable[0];
    events.push({
      eventId: item.event.id,
      name: item.event.name,
      eventDate: item.event.eventDate,
      place: item.event.venueName || item.event.city || null,
      accessType: own.accessType,
      tickets: usable.length,
      seatsLeft: usable.reduce(
        (sum, ticket) => sum + Math.max(0, ticket.seats - ticket.checkedInSeats),
        0,
      ),
    });
  }
  events.sort((a, b) => a.eventDate.localeCompare(b.eventDate) || a.name.localeCompare(b.name));
  return { count: events.reduce((sum, ev) => sum + ev.tickets, 0), events };
}

/** El globito: hasta 9 se ve el número; de ahí en adelante "9+". */
export function ticketBadge(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  return count > 9 ? '9+' : String(count);
}

/**
 * Fecha del evento para la ventanita, igual que en la sección Eventos:
 * "jueves, 3 de diciembre de 2026" / "Thursday, December 3, 2026". Se arma y se
 * formatea en UTC: el día es el del texto, sin importar la zona del navegador.
 * Si no es YYYY-MM-DD, regresa el texto tal cual.
 */
export function eventDateLabel(ymd: string | null | undefined, lang: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd ?? '');
  if (!m) return ymd ?? '';
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).toLocaleDateString(
    lang === 'en' ? 'en-US' : 'es-MX',
    { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
  );
}

/** Iniciales para el círculo cuando la cuenta no tiene foto. */
export function initialsOf(
  firstName: string | null | undefined,
  lastName: string | null | undefined,
  fallback = 'TL',
): string {
  const first = (firstName ?? '').trim()[0] ?? '';
  const last = (lastName ?? '').trim()[0] ?? '';
  return (first + last).toUpperCase() || fallback;
}

/**
 * La sección del panel que corresponde a la ruta, para el título de la barra.
 * Gana la liga más específica ("/distribuidor/red/x" → Mi Red); la portada solo
 * coincide exacta. null = una pantalla fuera del menú (perfil, inscripción…).
 */
export function sectionKeyForPath(
  pathname: string | null | undefined,
  links: readonly { key: string; href: string }[],
  home = '/distribuidor',
): string | null {
  if (!pathname) return null;
  const path = pathname.replace(/\/+$/, '') || '/';
  let best: { key: string; href: string } | null = null;
  for (const link of links) {
    const matches =
      link.href === home ? path === home : path === link.href || path.startsWith(`${link.href}/`);
    if (matches && (!best || link.href.length > best.href.length)) best = link;
  }
  return best?.key ?? null;
}
