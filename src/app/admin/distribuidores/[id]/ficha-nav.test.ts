import { describe, expect, it } from 'vitest';
import {
  NETWORK_TAB,
  STATEMENT_TAB,
  fichaBasePath,
  fichaNavAction,
  fichaNavItems,
  fichaTabHref,
  isModifiedClick,
  resolveInPageTab,
} from './ficha-nav';

const ID = 'ff2e6b40-2bd5-4239-8d0f-0933286c761d';

describe('enlaces de las pestañas de la ficha', () => {
  it('Perfil es la ficha sin parámetros', () => {
    expect(fichaTabHref(ID, 'perfil')).toBe(`/admin/distribuidores/${ID}`);
  });

  it('las pestañas de la ficha van por ?tab= (los enlaces de Tesorería ya apuntan ahí)', () => {
    expect(fichaTabHref(ID, 'datos-pago')).toBe(`/admin/distribuidores/${ID}?tab=datos-pago`);
    expect(fichaTabHref(ID, STATEMENT_TAB)).toBe(`/admin/distribuidores/${ID}?tab=estado-cuenta`);
  });

  it('Red conserva su ruta propia', () => {
    expect(fichaTabHref(ID, NETWORK_TAB)).toBe(`/admin/distribuidores/${ID}/red`);
  });

  it('el identificador viaja codificado', () => {
    expect(fichaBasePath('a/b c')).toBe('/admin/distribuidores/a%2Fb%20c');
  });
});

describe('pestaña que pide la URL de la ficha', () => {
  it('sin parámetro o con uno desconocido abre Perfil', () => {
    expect(resolveInPageTab(null, true)).toBe('perfil');
    expect(resolveInPageTab('', true)).toBe('perfil');
    expect(resolveInPageTab('lista', true)).toBe('perfil');
  });

  it('«red» no es contenido de la ficha: cae en Perfil', () => {
    expect(resolveInPageTab(NETWORK_TAB, true)).toBe('perfil');
  });

  it('respeta las pestañas de la ficha', () => {
    expect(resolveInPageTab('datos-pago', false)).toBe('datos-pago');
    expect(resolveInPageTab(STATEMENT_TAB, true)).toBe(STATEMENT_TAB);
  });

  it('sin el permiso de Tesorería el enlace directo a Estado de cuenta cae en Perfil', () => {
    expect(resolveInPageTab(STATEMENT_TAB, false)).toBe('perfil');
  });
});

describe('lista de pestañas', () => {
  it('con permiso de Tesorería: Perfil, Datos de pago, Estado de cuenta y Red', () => {
    expect(fichaNavItems(ID, true).map((i) => i.key)).toEqual(['perfil', 'datos-pago', STATEMENT_TAB, NETWORK_TAB]);
  });

  it('sin el permiso no existe Estado de cuenta', () => {
    expect(fichaNavItems(ID, false).map((i) => i.key)).toEqual(['perfil', 'datos-pago', NETWORK_TAB]);
  });

  it('cada pestaña lleva su enlace', () => {
    for (const item of fichaNavItems(ID, true)) expect(item.href).toBe(fichaTabHref(ID, item.key));
  });
});

describe('qué hace un clic en una pestaña', () => {
  const plain = { button: 0 };

  it('con Ctrl, Cmd, Mayús, Alt o el botón medio lo resuelve el navegador (abrir aparte)', () => {
    for (const event of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
      expect(isModifiedClick(event)).toBe(true);
      expect(fichaNavAction(event, 'datos-pago', 'perfil', true)).toBe('browser');
    }
    expect(isModifiedClick(plain)).toBe(false);
    expect(isModifiedClick({})).toBe(false);
  });

  it('la pestaña que ya está abierta no navega (en Red no se pierden los filtros)', () => {
    expect(fichaNavAction(plain, NETWORK_TAB, NETWORK_TAB, false)).toBe('stay');
    expect(fichaNavAction(plain, 'perfil', 'perfil', true)).toBe('stay');
  });

  it('en la ficha, sus pestañas cambian sin recargar', () => {
    expect(fichaNavAction(plain, 'datos-pago', 'perfil', true)).toBe('in-page');
    expect(fichaNavAction(plain, STATEMENT_TAB, 'datos-pago', true)).toBe('in-page');
  });

  it('Red siempre es otra ruta', () => {
    expect(fichaNavAction(plain, NETWORK_TAB, 'perfil', true)).toBe('navigate');
  });

  it('desde Red, las pestañas de la ficha navegan a la ficha', () => {
    expect(fichaNavAction(plain, 'perfil', NETWORK_TAB, false)).toBe('navigate');
    expect(fichaNavAction(plain, STATEMENT_TAB, NETWORK_TAB, false)).toBe('navigate');
  });
});
