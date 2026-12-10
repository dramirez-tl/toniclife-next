// raw-materials.ts - Reglas de presentación y captura de Materia Prima (lógica
// pura, sin React, para poder probarla).
//
// El API guarda TODO en la unidad base de la clave (gramos, mililitros o
// piezas). En pantalla se captura en kilos o litros cuando conviene y aquí se
// convierte; los costos van igual: se capturan por kilo / litro / pieza y se
// mandan por unidad base.

import type {
  ExpiryStatus,
  ManualMovementType,
  MovementType,
  RawMaterialKind,
  RawMaterialUnit,
  RawSupplierType,
} from '@/types/raw-materials';

export const KIND_LABELS: Record<RawMaterialKind, string> = {
  raw_material: 'Materia prima',
  packaging: 'Empaque y etiqueta',
};

export const UNIT_NAMES: Record<RawMaterialUnit, string> = {
  g: 'gramos',
  ml: 'mililitros',
  pza: 'piezas',
};

export const SUPPLIER_TYPE_LABELS: Record<RawSupplierType, string> = {
  raw_material: 'Materia prima',
  packaging: 'Empaque y etiqueta',
  services: 'Servicios',
  logistics: 'Transporte',
  other: 'Otro',
};

/** Respaldo de las etiquetas que manda el API en GET /raw-materials/warehouses. */
export const MOVEMENT_LABELS: Record<MovementType, string> = {
  purchase_entry: 'Entrada por compra',
  production_issue: 'Salida a producción',
  production_return: 'Devolución de producción',
  waste: 'Merma',
  supplier_return: 'Devolución a proveedor',
  other_entry: 'Otra entrada',
  other_exit: 'Otra salida',
  transfer_out: 'Traspaso enviado',
  transfer_in: 'Traspaso recibido',
  count_adjustment: 'Ajuste por inventario físico',
};

/** +1 entra al almacén · -1 sale. */
export const MOVEMENT_DIRECTION: Record<ManualMovementType, 1 | -1> = {
  purchase_entry: 1,
  production_return: 1,
  other_entry: 1,
  production_issue: -1,
  waste: -1,
  supplier_return: -1,
  other_exit: -1,
};

export const NO_LOT = 'SIN LOTE';

// ---------------------------------------------------------------------------
// Unidades de captura
// ---------------------------------------------------------------------------

export interface CaptureUnit {
  /** Lo que se muestra y se elige: kg, g, L, ml, pza. */
  value: string;
  /** Cuántas unidades base vale una de estas. */
  factor: number;
}

/** Unidades en que se puede capturar una clave; la primera es la sugerida. */
export function captureUnits(unit: RawMaterialUnit): CaptureUnit[] {
  if (unit === 'g') return [{ value: 'kg', factor: 1000 }, { value: 'g', factor: 1 }];
  if (unit === 'ml') return [{ value: 'L', factor: 1000 }, { value: 'ml', factor: 1 }];
  return [{ value: 'pza', factor: 1 }];
}

/** Unidad grande de la clave (para mostrar costos: por kg, por L, por pza). */
export function bigUnit(unit: RawMaterialUnit): CaptureUnit {
  return captureUnits(unit)[0];
}

/**
 * Número que escribió el usuario («1,250.5», « 12 »). null si no es un número
 * válido o es negativo. Acepta la coma como separador de miles (formato es-MX).
 */
export function parseAmount(text: string | number | null | undefined): number | null {
  if (text === null || text === undefined) return null;
  if (typeof text === 'number') return Number.isFinite(text) && text >= 0 ? text : null;
  const clean = text.replace(/[\s,$]/g, '');
  if (!clean || !/^\d*\.?\d+$|^\d+\.$/.test(clean)) return null;
  const n = Number(clean);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Cantidad capturada → unidad base, a 3 decimales (lo que guarda el API). */
export function toBase(amount: number, factor: number): number {
  return Math.round(amount * factor * 1000) / 1000;
}

/**
 * ¿La cantidad (ya en unidad base) se puede guardar? Mayor que cero —o cero si
 * `allowZero`, que es lo contado en un inventario—, con 3 decimales a lo más y
 * en piezas solo enteros.
 */
export function quantityProblem(
  base: number | null,
  unit: RawMaterialUnit,
  allowZero = false,
): string | null {
  if (base === null) return 'Escribe la cantidad.';
  if (base < 0 || (!allowZero && base === 0)) return 'La cantidad debe ser mayor que cero.';
  if (base > 999_999_999) return 'La cantidad es demasiado grande.';
  if (unit === 'pza' && !Number.isInteger(base)) return 'Las piezas van en números enteros.';
  if (Math.abs(base * 1000 - Math.round(base * 1000)) > 1e-6) {
    return unit === 'g'
      ? 'El mínimo es una milésima de gramo.'
      : 'El mínimo es una milésima de mililitro.';
  }
  return null;
}

/** Costo capturado por kg / L / pza → costo por unidad base, a 6 decimales. */
export function costToBase(cost: number, factor: number): number {
  return Math.round((cost / factor) * 1_000_000) / 1_000_000;
}

// ---------------------------------------------------------------------------
// Cómo se muestran cantidades, costos y fechas
// ---------------------------------------------------------------------------

const number3 = (n: number) => n.toLocaleString('es-MX', { maximumFractionDigits: 3 });

/** «25,000 g (25 kg)», «350 ml», «1,200 pza». Mismo texto que usa el API. */
export function formatQuantity(value: number, unit: RawMaterialUnit): string {
  const base = `${number3(value)} ${unit}`;
  if (unit === 'pza' || Math.abs(value) < 1000) return base;
  return `${base} (${number3(value / 1000)} ${unit === 'g' ? 'kg' : 'L'})`;
}

/** Partes para mostrar en dos renglones: lo principal y su equivalente. */
export function quantityParts(
  value: number,
  unit: RawMaterialUnit,
): { main: string; alt: string | null } {
  const main = `${number3(value)} ${unit}`;
  if (unit === 'pza' || Math.abs(value) < 1000) return { main, alt: null };
  return { main, alt: `${number3(value / 1000)} ${unit === 'g' ? 'kg' : 'L'}` };
}

/** Con signo, para kardex y diferencias: «+2,500 g», «−300 ml», «0 pza». */
export function formatSigned(value: number, unit: RawMaterialUnit): string {
  if (value === 0) return `0 ${unit}`;
  return `${value > 0 ? '+' : '−'}${number3(Math.abs(value))} ${unit}`;
}

/**
 * «$1,234.50». Siempre con el signo de pesos y la moneda (MXN / USD) dicha
 * aparte: el formato de moneda de es-MX escribe los dólares como «USD 12.00».
 */
function dollars(value: number, maxDecimals = 2): string {
  const text = Math.abs(value).toLocaleString('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: maxDecimals,
  });
  return `${value < 0 ? '−' : ''}$${text}`;
}

/** «$1,234.50 MXN», «$80.00 USD». */
export function formatMoney(value: number | null | undefined, currencyCode: string): string {
  if (value === null || value === undefined) return '—';
  return `${dollars(value)} ${currencyCode}`;
}

/**
 * Costo por unidad base → «$350.50 / kg» (por kilo, litro o pieza). El importe
 * va en la moneda del almacén; `currencyCode` se acepta por simetría con
 * formatMoney y no cambia el texto.
 */
export function formatUnitCost(
  unitCost: number | null | undefined,
  unit: RawMaterialUnit,
  currencyCode?: string,
): string {
  void currencyCode;
  if (unitCost === null || unitCost === undefined) return 'Sin costo';
  const big = bigUnit(unit);
  const perBig = Math.round(unitCost * big.factor * 10_000) / 10_000;
  return `${dollars(perBig, 4)} / ${big.value}`;
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/**
 * «2027-06-15» → «15-jun-2027». Es una fecha de calendario: no pasa por Date
 * para que la zona horaria del navegador no la recorra un día.
 */
export function formatDay(iso: string | null | undefined): string {
  if (!iso) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const month = MONTHS[Number(m[2]) - 1];
  return month ? `${Number(m[3])}-${month}-${m[1]}` : iso;
}

/** Instante (timestamp del API) → fecha y hora en hora Centro. */
export function formatInstant(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('es-MX', {
    timeZone: 'America/Mexico_City',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function isIsoDay(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, mo, 0)).getUTCDate();
}

/** Días de calendario de `from` a `to` (AAAA-MM-DD); negativo si `to` ya pasó. null si alguna no es fecha. */
export function daysBetween(from: string, to: string): number | null {
  if (!isIsoDay(from) || !isIsoDay(to)) return null;
  const ms = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((ms(to) - ms(from)) / 86_400_000);
}

export type ExpiryTone = 'danger' | 'warning' | 'notice' | 'ok' | 'muted';

/** Texto y tono de la caducidad de un lote. `days` = días que faltan (negativo si ya pasó). */
export function expiryInfo(
  status: ExpiryStatus,
  days: number | null | undefined,
): { label: string; tone: ExpiryTone } {
  const n = days ?? 0;
  switch (status) {
    case 'expired':
      return {
        label: n === 0 ? 'Caducó hoy' : `Caducó hace ${Math.abs(n)} ${Math.abs(n) === 1 ? 'día' : 'días'}`,
        tone: 'danger',
      };
    case 'soon':
      return {
        label: n === 0 ? 'Caduca hoy' : `Caduca en ${n} ${n === 1 ? 'día' : 'días'}`,
        tone: 'warning',
      };
    case 'warn':
      return { label: `Caduca en ${n} días`, tone: 'notice' };
    case 'ok':
      return { label: 'Vigente', tone: 'ok' };
    default:
      return { label: 'Sin caducidad', tone: 'muted' };
  }
}

// ---------------------------------------------------------------------------
// Errores y permisos
// ---------------------------------------------------------------------------

type AxiosLike = {
  response?: { status?: number; data?: { message?: unknown; code?: unknown } };
  message?: string;
};

/** Mensaje del API (texto o el primero de la lista de validación). */
export function rawErrorMessage(err: unknown, fallback: string): string {
  const e = err as AxiosLike | null;
  const raw = e?.response?.data?.message;
  if (Array.isArray(raw) && raw.length > 0) return String(raw[0]);
  if (typeof raw === 'string' && raw.trim()) return raw;
  if (e?.response?.status === 403) return 'Tu usuario no tiene permiso para esto.';
  return fallback;
}

export function rawErrorCode(err: unknown): string | null {
  const code = (err as AxiosLike | null)?.response?.data?.code;
  return typeof code === 'string' ? code : null;
}

/** El servidor todavía no tiene la migración 234 (el módulo no está habilitado). */
export function isRawMigrationPending(err: unknown): boolean {
  const e = err as AxiosLike | null;
  return e?.response?.status === 503 && rawErrorCode(err) === 'RAW_MATERIALS_MIGRATION_PENDING';
}

export interface RawPermissions {
  read: boolean;
  /** Capturar movimientos, traspasos e inventarios (sin aplicar). */
  move: boolean;
  /** Catálogo, proveedores, retener y corregir lotes. */
  manage: boolean;
  /** Aplicar un inventario físico y cancelar movimientos. */
  adjust: boolean;
}

export function rawPermissions(permissions: readonly string[], roles: readonly string[]): RawPermissions {
  const all =
    roles.includes('super_admin') ||
    permissions.includes('*') ||
    permissions.includes('*:*') ||
    permissions.includes('raw_materials:*');
  const has = (action: string) => all || permissions.includes(`raw_materials:${action}`);
  return { read: has('read'), move: has('move'), manage: has('manage'), adjust: has('adjust') };
}
