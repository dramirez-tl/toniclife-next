'use client';

// ¿Puede escribir en Preparación fiscal? `billing:manage` (Contabilidad) o
// comodines; super_admin (Sistemas) siempre. Con `billing:read` solo se mira.

import { useMemo } from 'react';
import { useAppSelector } from '@/store/hooks';
import { selectUserPermissions, selectUserRoles } from '@/store/slices/authSlice';

export function hasBillingManagePermission(permissions: string[], roles: string[]): boolean {
  if (roles.includes('super_admin')) return true;
  return permissions.some(
    (p) => p === 'billing:manage' || p === 'billing:*' || p === '*' || p === '*:*',
  );
}

export function useCanManageBilling(): boolean {
  const permissions = useAppSelector(selectUserPermissions);
  const roles = useAppSelector(selectUserRoles);
  return useMemo(() => hasBillingManagePermission(permissions, roles), [permissions, roles]);
}

// Consulta con SOLO `billing:read` (Operaciones, 14-dic-2026): el API deja fuera
// los recibos de nómina de comisiones y bonos, y la consulta directa al PAC.
// Esos los ve quien opera la facturación o quien ya ve las comisiones. Espejo
// de `canSeePayrollCfdi` del API (billing/lib/payroll-cfdi-access.lib.ts): la
// web solo lo usa para no pintar lo que el servidor va a negar.
const PAYROLL_CFDI_PERMISSIONS = ['commissions:read', 'commissions:validate', 'commissions:*'];

export function hasPayrollCfdiAccess(permissions: string[], roles: string[]): boolean {
  if (hasBillingManagePermission(permissions, roles)) return true;
  return permissions.some((p) => PAYROLL_CFDI_PERMISSIONS.includes(p));
}

export function useCanSeePayrollCfdi(): boolean {
  const permissions = useAppSelector(selectUserPermissions);
  const roles = useAppSelector(selectUserRoles);
  return useMemo(() => hasPayrollCfdiAccess(permissions, roles), [permissions, roles]);
}
