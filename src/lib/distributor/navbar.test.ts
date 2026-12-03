// Barra superior del panel del distribuidor: boletos vigentes, iniciales y
// título de la sección (2-dic-2026).
import { describe, expect, it } from 'vitest';
import type {
  InvitationEvent,
  InvitationTicket,
  MyEventInvitations,
} from '@/types/event-invitations';
import {
  eventDateLabel,
  initialsOf,
  navbarTickets,
  sectionKeyForPath,
  ticketBadge,
} from './navbar';

const event = (over: Partial<InvitationEvent> = {}): InvitationEvent => ({
  id: 'ev-1',
  code: 'ELEVATE26',
  name: 'Elevate 2026',
  description: null,
  eventDate: '2026-12-03',
  startTime: null,
  doorsTime: null,
  endTime: null,
  venueName: null,
  venueAddress: null,
  city: 'Ixtapa',
  state: null,
  imageUrl: null,
  ticketNotes: null,
  status: 'active',
  ...over,
});

const ticket = (over: Partial<InvitationTicket> = {}): InvitationTicket => ({
  fullName: 'Persona de prueba',
  accessType: 'Acceso General',
  seats: 1,
  checkedInSeats: 0,
  valid: true,
  mine: true,
  ticketToken: 'a'.repeat(32),
  ticketUrl: 'https://www.toniclife.com/invitacion/x',
  qrUrl: 'https://example.test/qr.png',
  ...over,
});

const data = (items: MyEventInvitations['items']): MyEventInvitations => ({ ready: true, items });

describe('navbarTickets', () => {
  it('sin invitaciones (o sin cargar): cero y lista vacía', () => {
    expect(navbarTickets(undefined)).toEqual({ count: 0, events: [] });
    expect(navbarTickets(null)).toEqual({ count: 0, events: [] });
    expect(navbarTickets(data([]))).toEqual({ count: 0, events: [] });
  });

  it('un boleto vigente: cuenta 1 y trae fecha, lugar y acceso', () => {
    expect(navbarTickets(data([{ event: event(), tickets: [ticket()] }]))).toEqual({
      count: 1,
      events: [
        {
          eventId: 'ev-1',
          name: 'Elevate 2026',
          eventDate: '2026-12-03',
          place: 'Ixtapa',
          accessType: 'Acceso General',
          tickets: 1,
          seatsLeft: 1,
        },
      ],
    });
  });

  it('el propio y el de un acompañante cuentan 2; el acceso es el del propio', () => {
    const summary = navbarTickets(
      data([
        {
          event: event({ venueName: 'Azul Ixtapa' }),
          tickets: [
            ticket({ mine: false, accessType: 'Acompañante', seats: 2 }),
            ticket({ mine: true, accessType: 'Todo Incluido' }),
          ],
        },
      ]),
    );
    expect(summary.count).toBe(2);
    expect(summary.events[0]).toMatchObject({
      accessType: 'Todo Incluido',
      place: 'Azul Ixtapa',
      tickets: 2,
      seatsLeft: 3,
    });
  });

  it('no cuentan: ya entró completo, lo quitaron de la lista o el evento se canceló', () => {
    const summary = navbarTickets(
      data([
        { event: event({ id: 'usado' }), tickets: [ticket({ seats: 1, checkedInSeats: 1 })] },
        { event: event({ id: 'quitado' }), tickets: [ticket({ valid: false })] },
        { event: event({ id: 'cancelado', status: 'cancelled' }), tickets: [ticket()] },
      ]),
    );
    expect(summary).toEqual({ count: 0, events: [] });
  });

  it('a medio entrar sigue vigente y dice cuántos lugares faltan', () => {
    const summary = navbarTickets(
      data([{ event: event(), tickets: [ticket({ seats: 3, checkedInSeats: 1 })] }]),
    );
    expect(summary.count).toBe(1);
    expect(summary.events[0].seatsLeft).toBe(2);
  });

  it('ordena del evento más próximo al más lejano', () => {
    const summary = navbarTickets(
      data([
        { event: event({ id: 'b', name: 'Convención 2027', eventDate: '2027-06-10' }), tickets: [ticket()] },
        { event: event({ id: 'a', name: 'Elevate 2026', eventDate: '2026-12-03' }), tickets: [ticket()] },
      ]),
    );
    expect(summary.events.map((ev) => ev.eventId)).toEqual(['a', 'b']);
    expect(summary.count).toBe(2);
  });
});

describe('ticketBadge', () => {
  it('sin boletos no hay globito; con muchos se resume', () => {
    expect(ticketBadge(0)).toBeNull();
    expect(ticketBadge(-1)).toBeNull();
    expect(ticketBadge(Number.NaN)).toBeNull();
    expect(ticketBadge(1)).toBe('1');
    expect(ticketBadge(9)).toBe('9');
    expect(ticketBadge(10)).toBe('9+');
  });
});

describe('initialsOf', () => {
  it('nombre y apellido', () => {
    expect(initialsOf('maria', 'camarillo')).toBe('MC');
    expect(initialsOf('  Diego ', ' Ramírez')).toBe('DR');
  });

  it('con un solo dato, o sin datos', () => {
    expect(initialsOf('María', null)).toBe('M');
    expect(initialsOf(null, undefined)).toBe('TL');
    expect(initialsOf('', '', 'DI')).toBe('DI');
  });
});

describe('sectionKeyForPath', () => {
  const links = [
    { key: 'home', href: '/distribuidor' },
    { key: 'network', href: '/distribuidor/red' },
    { key: 'events', href: '/distribuidor/eventos' },
    { key: 'settings', href: '/distribuidor/configuracion' },
  ];

  it('la portada solo coincide exacta', () => {
    expect(sectionKeyForPath('/distribuidor', links)).toBe('home');
    expect(sectionKeyForPath('/distribuidor/', links)).toBe('home');
  });

  it('una pantalla interior pertenece a su sección', () => {
    expect(sectionKeyForPath('/distribuidor/red', links)).toBe('network');
    expect(sectionKeyForPath('/distribuidor/red/descendencia', links)).toBe('network');
    expect(sectionKeyForPath('/distribuidor/eventos', links)).toBe('events');
  });

  it('fuera del menú no hay sección (ni por parecido de nombre)', () => {
    expect(sectionKeyForPath('/distribuidor/perfil', links)).toBeNull();
    expect(sectionKeyForPath('/distribuidor/redes', links)).toBeNull();
    expect(sectionKeyForPath(null, links)).toBeNull();
  });
});

describe('eventDateLabel', () => {
  it('el día es el del texto, sin importar la zona del navegador', () => {
    const es = eventDateLabel('2026-12-03', 'es');
    expect(es).toContain('3');
    expect(es).toContain('diciembre');
    expect(es).toContain('2026');
    expect(es.toLowerCase()).toContain('jueves');
    expect(eventDateLabel('2026-12-03', 'en')).toContain('December 3, 2026');
  });

  it('si no es una fecha, regresa el texto tal cual', () => {
    expect(eventDateLabel('por confirmar', 'es')).toBe('por confirmar');
    expect(eventDateLabel(null, 'es')).toBe('');
  });
});
