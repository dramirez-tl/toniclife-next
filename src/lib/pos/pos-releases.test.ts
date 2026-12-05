import { describe, expect, it } from 'vitest';
import { POS_RELEASES_ROLES, POS_RELEASES_URL, canSeePosReleases } from '@/lib/pos/pos-releases';

describe('Versiones del POS: quién ve el botón', () => {
  it('lo ven Sistemas, Administrador y Super Administrador', () => {
    expect(canSeePosReleases(['sistemas'])).toBe(true);
    expect(canSeePosReleases(['administrador'])).toBe(true);
    expect(canSeePosReleases(['admin'])).toBe(true);
    expect(canSeePosReleases(['super_admin'])).toBe(true);
  });

  it('no lo ve ningún otro rol del panel', () => {
    for (const role of [
      'operaciones',
      'call_center',
      'cedeas',
      'cedeas_supervisor',
      'cedea_owner',
      'contabilidad',
      'tesoreria',
      'comercial',
      'almacen',
      'rh',
      'mantenimiento',
      'supervisor_zona',
      'customer',
    ]) {
      expect(canSeePosReleases([role]), role).toBe(false);
    }
  });

  it('sin sesión o sin roles no se muestra', () => {
    expect(canSeePosReleases([])).toBe(false);
    expect(canSeePosReleases(null)).toBe(false);
    expect(canSeePosReleases(undefined)).toBe(false);
  });

  it('basta con que uno de sus roles sea de los permitidos', () => {
    expect(canSeePosReleases(['operaciones', 'sistemas'])).toBe(true);
  });

  it('no distingue por parecido: el código debe ser exacto', () => {
    expect(canSeePosReleases(['sistemas_externo'])).toBe(false);
    expect(canSeePosReleases(['SISTEMAS'])).toBe(false);
    expect(canSeePosReleases(['super_admin_lectura'])).toBe(false);
  });

  it('la lista de roles es la acordada', () => {
    expect([...POS_RELEASES_ROLES].sort()).toEqual(['admin', 'administrador', 'sistemas', 'super_admin']);
  });

  it('el enlace es la página de versiones del repositorio del POS, por https', () => {
    expect(POS_RELEASES_URL).toMatch(/^https:\/\/github\.com\/[^/]+\/toniclife-pos-releases\/releases$/);
  });
});
