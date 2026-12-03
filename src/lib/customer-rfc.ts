// customer-rfc.ts - El RFC en Admin › Usuarios › «Distribuidores y clientes».
//
// Sistemas (Diego, 3-dic-2026): "un campo de RFC para poder identificar de una
// manera más rápida qué usuarios cuentan con el mismo RFC; que se pueda buscar
// también por RFC". Y después: "que la vean todos": el API manda el RFC en la
// lista a todo el personal que ya abre este listado (customers:read; mismos
// permisos que aquí), nunca a una caja. Reglas puras (sin red ni React).

import type { Customer } from '@/types/customer';

/** Con cualquiera de estos permisos (o super_admin) la lista trae el RFC. Espejo del API. */
export const RFC_LIST_PERMISSIONS = ['customers:read', 'customers:update', 'billing:manage', 'commissions:validate'] as const;

function holds(permissions: readonly string[], required: string): boolean {
  const [module] = required.split(':');
  return permissions.includes(required) || permissions.includes(`${module}:*`) || permissions.includes('*') || permissions.includes('*:*');
}

/** ¿Esta cuenta ve la columna RFC y puede buscar y filtrar por él? */
export function canSeeRfcInList(roles: readonly string[], permissions: readonly string[]): boolean {
  if (roles.includes('super_admin')) return true;
  return RFC_LIST_PERMISSIONS.some((p) => holds(permissions, p));
}

/** Parámetros de RFC para GET /customers. Sin permiso no se manda NINGUNO (el API rechaza los que no conoce). */
export function rfcListParams(opts: { enabled: boolean; rfc?: string; onlyRepeated?: boolean }): {
  includeRfc?: true;
  rfc?: string;
  rfcRepeated?: true;
} {
  if (!opts.enabled) return {};
  return {
    includeRfc: true,
    ...(opts.rfc ? { rfc: opts.rfc } : {}),
    ...(opts.onlyRepeated ? { rfcRepeated: true } : {}),
  };
}

export interface RfcLine {
  /** 'ficha' = el RFC de la ficha (facturación); 'nomina' = el del recibo, cuando es otro. */
  kind: 'ficha' | 'nomina';
  value: string;
  /** En cuántas OTRAS cuentas vigentes está (0 = solo en esta). */
  shared: number;
}

type RfcFields = Pick<Customer, 'rfc' | 'payrollRfc' | 'rfcSharedCount' | 'payrollRfcSharedCount'>;

/** Lo que se enseña en la celda: el RFC de la ficha y, debajo, el de nómina si es otro. */
export function rfcLines(customer: RfcFields): RfcLine[] {
  const lines: RfcLine[] = [];
  const rfc = (customer.rfc ?? '').trim();
  const payroll = (customer.payrollRfc ?? '').trim();
  if (rfc) lines.push({ kind: 'ficha', value: rfc, shared: Math.max(0, customer.rfcSharedCount ?? 0) });
  if (payroll && payroll !== rfc) lines.push({ kind: 'nomina', value: payroll, shared: Math.max(0, customer.payrollRfcSharedCount ?? 0) });
  return lines;
}

/** "También en 1 cuenta" / "También en 3 cuentas". */
export function rfcSharedLabel(shared: number): string {
  return `También en ${shared.toLocaleString('es-MX')} ${shared === 1 ? 'cuenta' : 'cuentas'}`;
}

/** Texto de ayuda de la señal de repetido. */
export function rfcSharedTitle(line: RfcLine): string {
  const what = line.kind === 'nomina' ? 'Este RFC de nómina' : 'Este RFC';
  return `${what} también está en ${line.shared === 1 ? 'otra cuenta' : `otras ${line.shared.toLocaleString('es-MX')} cuentas`}. Tócalo para verlas juntas.`;
}

/**
 * ¿El servidor rechazó la lista porque todavía no conoce los parámetros de RFC
 * (API anterior a este cambio)? Entonces la pantalla sigue sin la columna.
 */
export function isRfcUnsupportedError(message: unknown): boolean {
  const text = Array.isArray(message) ? message.join(' ') : typeof message === 'string' ? message : '';
  return /\b(includeRfc|rfcRepeated|property rfc)\b/.test(text);
}
