// lib/health/catalog-admin.ts — Reglas puras de la pantalla Admin › Evaluación de salud:
// por qué un producto del catálogo sí o no puede recomendarse hoy, cómo se leen los objetivos
// (`pregunta:respuesta`) y cómo se explican los avisos de la IA.

import type { HealthCatalogInput, HealthCatalogRow, HealthQuestion } from '@/types/health-catalog';

/** El API contesta 503 `HEALTH_PENDING` mientras falte aplicar la migración 245. */
export function isHealthPending(error: unknown): boolean {
  const response = (error as { response?: { status?: number; data?: { code?: unknown } } } | null)?.response;
  return response?.status === 503 && response.data?.code === 'HEALTH_PENDING';
}

export type CatalogRowState = 'eligible' | 'off' | 'no_price' | 'not_sellable' | 'no_stock';

/** Estado del producto en el país elegido; el primero que aplique, en este orden. */
export function catalogRowState(row: HealthCatalogRow): CatalogRowState {
  if (!row.recommend) return 'off';
  if (!row.publicPrice || row.publicPrice <= 0) return 'no_price';
  if (!row.sellable) return 'not_sellable';
  if (row.stock !== null && row.stock <= 0) return 'no_stock';
  return 'eligible';
}

export const CATALOG_STATE_TEXT: Record<CatalogRowState, { label: string; detail: string }> = {
  eligible: { label: 'Se recomienda', detail: 'La evaluación puede recomendarlo hoy en este país.' },
  off: { label: 'Apagado', detail: 'Está en el catálogo pero marcado para no recomendarse.' },
  no_price: { label: 'Sin precio público', detail: 'No tiene precio público vigente en este país.' },
  not_sellable: {
    label: 'Fuera de la tienda',
    detail: 'El producto está inactivo o no se vende en línea, así que la evaluación no lo ofrece.',
  },
  no_stock: { label: 'Sin existencias', detail: 'No hay existencias en el almacén que surte a este país.' },
};

export type CatalogRowWarning = 'no_content' | 'no_tags';

/** Avisos que no impiden recomendarlo pero bajan la calidad de la recomendación. */
export function catalogRowWarnings(row: HealthCatalogRow): CatalogRowWarning[] {
  const warnings: CatalogRowWarning[] = [];
  if (!row.hasContent) warnings.push('no_content');
  if (row.goalTags.length === 0) warnings.push('no_tags');
  return warnings;
}

export const CATALOG_WARNING_TEXT: Record<CatalogRowWarning, string> = {
  no_content: 'Sin ficha de beneficios: la IA solo conoce su nombre.',
  no_tags: 'Sin objetivos: no entra cuando la recomendación sale por puntaje.',
};

export interface CatalogSummary {
  products: number;
  eligible: number;
  /** Grupos distintos entre los que hoy se pueden recomendar (la evaluación necesita 3). */
  eligibleGroups: number;
}

export function catalogSummary(rows: readonly HealthCatalogRow[]): CatalogSummary {
  const eligible = rows.filter((r) => r.eligible);
  return {
    products: rows.length,
    eligible: eligible.length,
    eligibleGroups: new Set(eligible.map((r) => r.groupKey)).size,
  };
}

/** Mínimo de grupos distintos para que la evaluación siempre pueda dar 3 opciones. */
export const MIN_ELIGIBLE_GROUPS = 3;

/** Busca por clave, nombre, grupo o sabor (sin acentos ni mayúsculas). */
export function filterCatalogRows(rows: readonly HealthCatalogRow[], search: string): HealthCatalogRow[] {
  const fold = (text: string) =>
    text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  const term = fold(search.trim());
  if (!term) return [...rows];
  return rows.filter((r) =>
    [r.code, r.name, r.groupKey, r.groupName ?? '', r.variantLabel ?? '', r.categoryName ?? ''].some((v) =>
      fold(v).includes(term),
    ),
  );
}

/** Objetivo `pregunta:respuesta` → cómo se lee en español («Energía: Baja»). */
export function goalTagLabels(questions: readonly HealthQuestion[]): Map<string, string> {
  const labels = new Map<string, string>();
  for (const q of questions) {
    for (const o of q.options) {
      labels.set(`${q.key}:${o.value}`.toLowerCase(), `${q.number}. ${o.label.es}`);
    }
  }
  return labels;
}

/** Lo que se guarda al editar un renglón (el API reemplaza el renglón completo). */
export function catalogInputFromRow(row: HealthCatalogRow): Required<HealthCatalogInput> {
  return {
    recommend: row.recommend,
    publicSale: row.publicSale,
    groupKey: row.groupKey,
    groupName: row.groupName ?? '',
    variantLabel: row.variantLabel ?? '',
    goalTags: [...row.goalTags],
    aiNotes: row.aiNotes ?? '',
    sortOrder: row.sortOrder,
  };
}

/** Respuestas marcadas en «Probar un perfil» → lo que espera el API (sin preguntas vacías). */
export function previewAnswers(
  selection: Readonly<Record<string, readonly string[]>>,
): { questionKey: string; values: string[] }[] {
  return Object.entries(selection)
    .filter(([, values]) => values.length > 0)
    .map(([questionKey, values]) => ({ questionKey, values: [...values] }));
}

const AI_ERROR_TEXT: Record<string, string> = {
  not_requested: 'La prueba se pidió sin IA: salió por puntaje.',
  disabled: 'La IA está apagada en este ambiente: salió por puntaje.',
  daily_budget: 'Se alcanzó el tope de gasto de IA de hoy: salió por puntaje.',
  empty_catalog: 'No hay productos que se puedan recomendar en este país.',
  not_configured: 'Falta la clave de la IA en este ambiente.',
  invalid_output: 'La IA contestó algo que no pasó la validación: se completó por puntaje.',
  timeout: 'La IA tardó más de lo permitido: salió por puntaje.',
  rate_limited: 'La IA está recibiendo demasiadas consultas: salió por puntaje.',
  overloaded: 'El servicio de IA está saturado: salió por puntaje.',
  refused: 'La IA declinó contestar ese perfil: salió por puntaje.',
  billing: 'La cuenta de la IA no tiene saldo: salió por puntaje.',
  auth: 'La clave de la IA no es válida: salió por puntaje.',
  model_unavailable: 'Ese modelo no está disponible: salió por puntaje.',
  connection: 'No se pudo conectar con la IA: salió por puntaje.',
};

/** Código corto del API → frase para la pantalla. null = la IA contestó bien. */
export function aiErrorText(code: string | null | undefined): string | null {
  if (!code) return null;
  return AI_ERROR_TEXT[code] ?? `La IA no contestó (${code}): salió por puntaje.`;
}

/** Costo de una consulta en dólares, con los decimales que hacen falta para montos chicos. */
export function formatUsd(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return '—';
  return `$${amount.toFixed(amount > 0 && amount < 1 ? 4 : 2)} USD`;
}
