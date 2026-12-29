// retail-sponsor.test.ts — «¿Quién te atendió?» del pago: nunca detiene la compra y, con la
// venta al público apagada, no manda nada al API.

import { describe, expect, it } from 'vitest';
import {
  boundSponsorName,
  initialSponsorDraft,
  isPublicBuyer,
  retailSponsorFields,
  shouldAskSponsor,
  SPONSOR_INPUT_MAX,
  sponsorLookupState,
  sponsorNumberInput,
} from './retail-sponsor';

// Datos inventados.
const LINK = { number: '132681', displayName: 'Norma A.' };

describe('sponsorNumberInput', () => {
  it('deja solo dígitos y recorta al tope', () => {
    expect(sponsorNumberInput(' 13-26 81 ')).toBe('132681');
    expect(sponsorNumberInput('abc')).toBe('');
    expect(sponsorNumberInput('1'.repeat(30))).toHaveLength(SPONSOR_INPUT_MAX);
  });
});

describe('initialSponsorDraft', () => {
  it('llega lleno con el distribuidor de la liga', () => {
    expect(initialSponsorDraft(LINK)).toEqual({ input: '132681', fromLink: LINK });
  });

  it('sin liga (o con un número que no lo es) llega vacío', () => {
    expect(initialSponsorDraft(null)).toEqual({ input: '', fromLink: null });
    expect(initialSponsorDraft(undefined)).toEqual({ input: '', fromLink: null });
    expect(initialSponsorDraft({ number: 'TL-9', displayName: 'X' })).toEqual({ input: '', fromLink: null });
  });
});

describe('qué dice el resumen del pago', () => {
  it('se pregunta solo con la venta encendida y si el API lo pide', () => {
    expect(shouldAskSponsor(true, { retail: { askSponsor: true } })).toBe(true);
    expect(shouldAskSponsor(false, { retail: { askSponsor: true } })).toBe(false);
    expect(shouldAskSponsor(true, { retail: { askSponsor: false, sponsor: LINK } })).toBe(false);
    expect(shouldAskSponsor(true, {})).toBe(false);
    expect(shouldAskSponsor(true, null)).toBe(false);
  });

  it('comprador público = el API mandó el bloque `retail`', () => {
    expect(isPublicBuyer({ retail: { askSponsor: true } })).toBe(true);
    expect(isPublicBuyer({ retail: { askSponsor: false, sponsor: LINK } })).toBe(true);
    // Distribuidor o cliente preferente (o un API anterior): no viene.
    expect(isPublicBuyer({})).toBe(false);
    expect(isPublicBuyer(undefined)).toBe(false);
  });

  it('el distribuidor ya ligado se muestra por su nombre', () => {
    expect(boundSponsorName(true, { retail: { askSponsor: false, sponsor: LINK } })).toBe('Norma A.');
    expect(boundSponsorName(true, { retail: { askSponsor: true } })).toBeNull();
    expect(boundSponsorName(true, { retail: { askSponsor: false, sponsor: { number: '1', displayName: '  ' } } })).toBeNull();
    expect(boundSponsorName(false, { retail: { askSponsor: false, sponsor: LINK } })).toBeNull();
  });
});

describe('retailSponsorFields — lo que viaja en el pedido', () => {
  const base = { retailEnabled: true, publicBuyer: true, ask: true, draft: initialSponsorDraft(LINK) };

  it('con la venta al público apagada no viaja NADA (el API rechazaría campos que no conoce)', () => {
    expect(retailSponsorFields({ ...base, retailEnabled: false, healthSessionToken: 'tok' })).toEqual({});
  });

  it('un distribuidor o cliente preferente no manda nada', () => {
    expect(retailSponsorFields({ ...base, publicBuyer: false, healthSessionToken: 'tok' })).toEqual({});
  });

  it('el número de la liga sin tocar viaja como `link`', () => {
    expect(retailSponsorFields(base)).toEqual({ retailSponsorNumber: '132681', retailSponsorSource: 'link' });
  });

  it('si la persona lo cambió, viaja como `typed`', () => {
    const draft = { ...base.draft, input: '88197' };
    expect(retailSponsorFields({ ...base, draft })).toEqual({
      retailSponsorNumber: '88197',
      retailSponsorSource: 'typed',
    });
  });

  it('sin liga, lo que escribió es `typed`', () => {
    const draft = { input: '132681', fromLink: null };
    expect(retailSponsorFields({ ...base, draft }).retailSponsorSource).toBe('typed');
  });

  it('el campo vacío no manda número: se compra igual', () => {
    const draft = { ...base.draft, input: '' };
    expect(retailSponsorFields({ ...base, draft })).toEqual({});
  });

  it('si no se preguntó (cliente ya ligado) no se manda número, pero sí la evaluación', () => {
    expect(retailSponsorFields({ ...base, ask: false, healthSessionToken: ' tok-1 ' })).toEqual({
      healthSessionToken: 'tok-1',
    });
  });

  it('la evaluación viaja junto al número; un token fuera de tope se descarta', () => {
    expect(retailSponsorFields({ ...base, healthSessionToken: 'tok-1' })).toEqual({
      retailSponsorNumber: '132681',
      retailSponsorSource: 'link',
      healthSessionToken: 'tok-1',
    });
    expect(retailSponsorFields({ ...base, healthSessionToken: 'x'.repeat(121) }).healthSessionToken).toBeUndefined();
    expect(retailSponsorFields({ ...base, healthSessionToken: null }).healthSessionToken).toBeUndefined();
  });
});

describe('sponsorLookupState — lo que se dice bajo el campo', () => {
  const state = (over: Partial<Parameters<typeof sponsorLookupState>[0]>) =>
    sponsorLookupState({ number: '132681', pending: false, failed: false, valid: undefined, ...over });

  it('vacío: solo la ayuda', () => {
    expect(state({ number: null, pending: true, failed: true })).toBe('empty');
  });

  it('consultando', () => {
    expect(state({ pending: true })).toBe('checking');
    expect(state({ pending: true, valid: true })).toBe('checking');
    expect(state({})).toBe('checking');
  });

  it('encontrado o no encontrado', () => {
    expect(state({ valid: true })).toBe('found');
    expect(state({ valid: false })).toBe('not_found');
  });

  it('si la consulta falló no se culpa a la persona', () => {
    expect(state({ failed: true })).toBe('unknown');
    expect(state({ failed: true, valid: false })).toBe('unknown');
  });
});
