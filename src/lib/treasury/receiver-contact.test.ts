import { describe, expect, it } from 'vitest';
import {
  RECEIVER_DIAL_OPTIONS,
  contactDraftChanges,
  contactDraftErrors,
  contactDraftFrom,
  hasContact,
  hasContactChanges,
  readContactSaveError,
  receiverContactLinks,
  receiverDial,
} from './receiver-contact';

// Teléfonos y correos inventados para la prueba (no son de nadie).
describe('enlaces para contactar al distribuidor', () => {
  it('México: 10 dígitos sin lada ⇒ se marca y se escribe con +52', () => {
    expect(receiverContactLinks({ phone: ' 5550000001 ', email: ' juana@example.test ' }, 'MX')).toEqual({
      phone: '5550000001',
      phoneHref: 'tel:+525550000001',
      whatsappHref: 'https://wa.me/525550000001',
      email: 'juana@example.test',
      emailHref: 'mailto:juana@example.test',
    });
  });

  it('Frontera usa la lada de México; EE. UU., Colombia y Guatemala la suya', () => {
    expect(receiverContactLinks({ phone: '6560000001', email: null }, 'FN').whatsappHref).toBe('https://wa.me/526560000001');
    expect(receiverContactLinks({ phone: '(956) 000-0001', email: null }, 'us').whatsappHref).toBe('https://wa.me/19560000001');
    expect(receiverContactLinks({ phone: '3000000001', email: null }, 'CO').whatsappHref).toBe('https://wa.me/573000000001');
    expect(receiverContactLinks({ phone: '50000001', email: null }, 'GT').whatsappHref).toBe('https://wa.me/50250000001');
  });

  it('si ya trae la lada no la duplica', () => {
    const links = receiverContactLinks({ phone: '+52 555 000 0001', email: null }, 'MX');
    expect(links.phoneHref).toBe('tel:+525550000001');
    expect(links.whatsappHref).toBe('https://wa.me/525550000001');
  });

  it('con un largo que no cuadra no adivina: se puede marcar, pero no ofrece WhatsApp', () => {
    const links = receiverContactLinks({ phone: '55500000', email: null }, 'MX');
    expect(links.phoneHref).toBe('tel:55500000');
    expect(links.whatsappHref).toBeNull();
  });

  it('país desconocido: sin lada inventada', () => {
    const links = receiverContactLinks({ phone: '5550000001', email: null }, null);
    expect(links.phoneHref).toBe('tel:5550000001');
    expect(links.whatsappHref).toBeNull();
  });

  it('sin teléfono ni correo no hay enlaces', () => {
    const links = receiverContactLinks({ phone: '  ', email: '' }, 'MX');
    expect(links).toEqual({ phone: null, phoneHref: null, whatsappHref: null, email: null, emailHref: null });
    expect(hasContact(links)).toBe(false);
    expect(hasContact(receiverContactLinks(undefined, 'MX'))).toBe(false);
  });

  it('un teléfono demasiado corto se enseña, pero no se marca', () => {
    const links = receiverContactLinks({ phone: '12345', email: null }, 'MX');
    expect(links.phone).toBe('12345');
    expect(links.phoneHref).toBeNull();
    expect(hasContact(links)).toBe(true);
  });

  it('un correo mal escrito se enseña, pero sin enlace', () => {
    const links = receiverContactLinks({ phone: null, email: 'sin arroba' }, 'MX');
    expect(links.email).toBe('sin arroba');
    expect(links.emailHref).toBeNull();
  });
});

describe('la lada guardada manda sobre la del país', () => {
  it('alguien de Estados Unidos con celular de México: WhatsApp va al +52', () => {
    const links = receiverContactLinks({ phone: '5550000001', phoneCountryCode: '52', email: null }, 'US');
    expect(links.whatsappHref).toBe('https://wa.me/525550000001');
    expect(links.phoneHref).toBe('tel:+525550000001');
  });

  it('alguien de México con celular de Estados Unidos', () => {
    expect(receiverContactLinks({ phone: '7135550100', phoneCountryCode: '1', email: null }, 'MX').whatsappHref).toBe(
      'https://wa.me/17135550100',
    );
  });

  it('sin lada guardada (o con una que no se conoce) sigue saliendo por el país', () => {
    expect(receiverContactLinks({ phone: '5550000001', phoneCountryCode: null, email: null }, 'MX').whatsappHref).toBe(
      'https://wa.me/525550000001',
    );
    expect(receiverDial({ phone: null, phoneCountryCode: null, email: null }, 'GT')).toBe('502');
    expect(receiverDial({ phone: null, phoneCountryCode: '999', email: null }, 'US')).toBe('1');
    expect(receiverDial(null, null)).toBe('52');
    expect(receiverDial({ phone: '1', phoneCountryCode: '57', email: null }, 'MX')).toBe('57');
  });

  it('ofrece las cuatro ladas que el sistema guarda', () => {
    expect(RECEIVER_DIAL_OPTIONS.map((o) => [o.dial, o.digits])).toEqual([
      ['52', 10],
      ['1', 10],
      ['57', 10],
      ['502', 8],
    ]);
  });
});

describe('editar el contacto desde el panel', () => {
  const saved = { phone: '5550000001', phoneCountryCode: '52', email: 'juana@example.test' };

  it('el formulario abre con lo guardado', () => {
    expect(contactDraftFrom(saved, 'MX')).toEqual({ email: 'juana@example.test', phone: '5550000001', dial: '52' });
    expect(contactDraftFrom({ phone: null, email: null }, 'US')).toEqual({ email: '', phone: '', dial: '1' });
    expect(contactDraftFrom(undefined, null)).toEqual({ email: '', phone: '', dial: '52' });
  });

  it('sin cambios no viaja nada', () => {
    const draft = contactDraftFrom(saved, 'MX');
    expect(contactDraftChanges(draft, saved, 'MX')).toEqual({});
    expect(hasContactChanges(contactDraftChanges({ ...draft, email: ' JUANA@example.test ' }, saved, 'MX'))).toBe(false);
    // Borrar un campo no lo borra en el sistema: simplemente no se manda.
    expect(contactDraftChanges({ email: '', phone: '', dial: '52' }, saved, 'MX')).toEqual({});
  });

  it('solo viaja lo que cambió; el teléfono va con su lada', () => {
    const draft = contactDraftFrom(saved, 'MX');
    expect(contactDraftChanges({ ...draft, email: 'Otra@Example.test' }, saved, 'MX')).toEqual({ email: 'otra@example.test' });
    expect(contactDraftChanges({ ...draft, phone: '(477) 123-4567' }, saved, 'MX')).toEqual({
      phone: '4771234567',
      phoneCountryCode: '52',
    });
    // Cambiar solo la lada manda el mismo número con la lada nueva.
    expect(contactDraftChanges({ ...draft, dial: '1' }, saved, 'MX')).toEqual({ phone: '5550000001', phoneCountryCode: '1' });
  });

  it('una cuenta sin lada guardada: capturar el teléfono manda número y lada', () => {
    const none = { phone: null, phoneCountryCode: null, email: null };
    expect(contactDraftChanges({ email: '', phone: '5550000002', dial: '52' }, none, 'MX')).toEqual({
      phone: '5550000002',
      phoneCountryCode: '52',
    });
    // Con el mismo número y sin lada guardada, elegir la lada del país no es un cambio.
    const legacy = { phone: '5550000001', phoneCountryCode: null, email: null };
    expect(contactDraftChanges(contactDraftFrom(legacy, 'MX'), legacy, 'MX')).toEqual({});
  });

  it('avisa mientras se captura: correo mal escrito y largo del número', () => {
    expect(contactDraftErrors({ email: 'sin-arroba', phone: '', dial: '52' }).email).toContain('nombre@dominio.com');
    expect(contactDraftErrors({ email: '', phone: '555000', dial: '52' }).phone).toContain('10 dígitos');
    expect(contactDraftErrors({ email: '', phone: '5550000001', dial: '502' }).phone).toContain('8 dígitos');
    expect(contactDraftErrors({ email: 'a@example.test', phone: '5555 1234', dial: '502' })).toEqual({});
    expect(contactDraftErrors({ email: '', phone: '', dial: '52' })).toEqual({});
  });

  it('lee el rechazo del servidor: campo, correo en uso y falta de permiso', () => {
    expect(
      readContactSaveError({ response: { status: 422, data: { message: 'El teléfono debe tener 10 dígitos.', field: 'phone' } } }),
    ).toEqual({ message: 'El teléfono debe tener 10 dígitos.', field: 'phone' });
    expect(readContactSaveError({ response: { status: 422, data: { message: 'Elige la lada.', field: 'phoneCountryCode' } } }).field).toBe(
      'phone',
    );
    expect(readContactSaveError({ response: { status: 409, data: { message: 'El email ya está en uso por otra cuenta de acceso' } } })).toEqual({
      message: 'Ese correo ya lo usa otra cuenta. Pídele otro o revisa si tiene dos cuentas.',
      field: 'email',
    });
    expect(readContactSaveError({ response: { status: 403, data: {} } }).message).toContain('customers:update');
    expect(readContactSaveError(new Error('red'))).toEqual({ message: 'No se pudieron guardar los datos de contacto.', field: null });
  });
});
