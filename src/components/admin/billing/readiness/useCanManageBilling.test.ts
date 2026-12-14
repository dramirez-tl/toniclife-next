import { describe, expect, it } from 'vitest';
import { hasBillingManagePermission, hasPayrollCfdiAccess } from './useCanManageBilling';

// Consulta de facturas con solo billing:read (Operaciones, 14-dic-2026): la web
// esconde lo que el API va a negar. Estas dos funciones deciden qué se pinta.

/** Operaciones tras la mig 236: consulta, sin operar la facturación. */
const VIEWER = ['billing:read', 'reports:read', 'customers:read', 'pos:payment_method'];

describe('hasBillingManagePermission', () => {
  it('con solo billing:read NO opera la facturación', () => {
    expect(hasBillingManagePermission(VIEWER, ['operaciones'])).toBe(false);
  });

  it('billing:manage, comodines y super_admin sí', () => {
    expect(hasBillingManagePermission(['billing:read', 'billing:manage'], ['contabilidad'])).toBe(true);
    expect(hasBillingManagePermission(['billing:*'], ['administrador'])).toBe(true);
    expect(hasBillingManagePermission(['*:*'], ['administrador'])).toBe(true);
    expect(hasBillingManagePermission([], ['super_admin'])).toBe(true);
  });

  it('billing:manual (Facturación libre) no es operar la facturación', () => {
    expect(hasBillingManagePermission(['billing:read', 'billing:manual'], ['otro'])).toBe(false);
  });
});

describe('hasPayrollCfdiAccess (recibos de nómina y consulta directa al PAC)', () => {
  it('quien solo consulta no los ve', () => {
    expect(hasPayrollCfdiAccess(VIEWER, ['operaciones'])).toBe(false);
    expect(hasPayrollCfdiAccess([], [])).toBe(false);
  });

  it('quien opera la facturación sí', () => {
    expect(hasPayrollCfdiAccess(['billing:read', 'billing:manage'], ['contabilidad'])).toBe(true);
    expect(hasPayrollCfdiAccess(['billing:*'], ['administrador'])).toBe(true);
    expect(hasPayrollCfdiAccess([], ['super_admin'])).toBe(true);
  });

  it('quien ya ve o valida comisiones también, aunque no opere la facturación', () => {
    expect(hasPayrollCfdiAccess(['billing:read', 'commissions:read'], ['otro'])).toBe(true);
    expect(hasPayrollCfdiAccess(['billing:read', 'commissions:validate'], ['otro'])).toBe(true);
    expect(hasPayrollCfdiAccess(['billing:read', 'commissions:*'], ['otro'])).toBe(true);
  });

  it('otros permisos de comisiones no cuentan', () => {
    expect(hasPayrollCfdiAccess(['billing:read', 'commissions:export'], ['otro'])).toBe(false);
  });
});
