// types/health-catalog.ts — Admin › Evaluación de salud (catálogo de salud, mig 245 del API).
// Contrato de `/quiz/admin/health-catalog*` y `/quiz/admin/health-preview`.

export interface HealthBilingual {
  es: string;
  en: string;
}

/** Estado de la evaluación en el ambiente (interruptores del API, modelo y gasto de IA de hoy). */
export interface HealthEvalStatus {
  healthEnabled: boolean;
  aiEnabled: boolean;
  model: string;
  effort: string;
  timeoutMs: number;
  /** false = falta aplicar la migración 245 en la base. */
  migrationApplied: boolean;
  spendToday: { usd: number; sessions: number; budgetUsd: number } | null;
}

/** Pregunta de la evaluación con sus opciones (para marcar objetivos `pregunta:respuesta`). */
export interface HealthQuestion {
  key: string;
  number: number;
  text: HealthBilingual;
  multiple: boolean;
  options: { value: string; label: HealthBilingual }[];
}

/** Renglón del catálogo de salud con los datos del país elegido. */
export interface HealthCatalogRow {
  productId: string;
  code: string;
  name: string;
  categoryName: string | null;
  recommend: boolean;
  publicSale: boolean;
  groupKey: string;
  groupName: string | null;
  variantLabel: string | null;
  goalTags: string[];
  aiNotes: string | null;
  sortOrder: number;
  updatedAt: string | null;
  /** Audiencia en línea del producto (none | members | public). */
  onlineAudience: string | null;
  /** Pasa el candado de la tienda y tiene precio público vigente en el país. */
  sellable: boolean;
  publicPrice: number | null;
  distributorPrice: number | null;
  currencyCode: string | null;
  /** Diferencia entre precio público y de distribuidor, en % del público. */
  marginPct: number | null;
  /** Existencias en el almacén que surte al país; null = el país no exige existencias. */
  stock: number | null;
  /** Tiene ficha (beneficios) para que la IA sepa qué es. */
  hasContent: boolean;
  /** Hoy la evaluación puede recomendarlo en el país. */
  eligible: boolean;
}

/** Lo que se guarda de un producto del catálogo. El API REEMPLAZA el renglón completo. */
export interface HealthCatalogInput {
  recommend?: boolean;
  publicSale?: boolean;
  groupKey?: string;
  groupName?: string;
  variantLabel?: string;
  goalTags?: string[];
  aiNotes?: string;
  sortOrder?: number;
}

export interface HealthCatalogBulkRow extends HealthCatalogInput {
  /** Clave del producto. */
  code: string;
}

export interface HealthCatalogBulkResult {
  saved: number;
  /** `row` = posición (desde 1) en la lista enviada. Con errores no se guarda ninguno. */
  errors: { row: number; code: string; message: string }[];
}

/** Producto que se puede agregar al catálogo (búsqueda por clave o nombre). */
export interface HealthProductOption {
  productId: string;
  code: string;
  name: string;
  categoryName: string | null;
}

export type HealthPreviewModel = 'opus' | 'sonnet';
export type HealthPreviewEffort = 'low' | 'medium' | 'high';

export interface HealthPreviewInput {
  countryId: string;
  language?: 'es' | 'en';
  answers: { questionKey: string; values: string[] }[];
  /** false = solo por puntaje, sin consultar a la IA (sin costo). */
  useAi?: boolean;
  model?: HealthPreviewModel;
  effort?: HealthPreviewEffort;
}

export interface HealthPreviewPick {
  tier: 'top' | 'also';
  source: 'ai' | 'fallback';
  groupKey: string;
  groupName: string;
  productCode: string;
  productName: string;
  categoryName: string | null;
  /** Cuántos sabores o presentaciones tiene el grupo. */
  variants: number;
  reason: string | null;
  matchedTags: string[];
}

export interface HealthPreviewResult {
  /** ai = las tres vinieron de la IA; mixed = se completó con puntaje; fallback = ninguna. */
  source: 'ai' | 'mixed' | 'fallback';
  summary: string | null;
  picks: HealthPreviewPick[];
  ai: {
    asked: boolean;
    model: string | null;
    costUsd: number | null;
    durationMs: number | null;
    inputTokens: number | null;
    outputTokens: number | null;
    /** Código corto de por qué no se usó o falló; null = contestó bien. */
    error: string | null;
  };
  catalog: { products: number; groups: number; sentToAi: number };
}
