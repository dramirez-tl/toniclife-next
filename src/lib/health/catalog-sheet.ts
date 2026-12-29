// lib/health/catalog-sheet.ts — La lista del catálogo de salud (la hoja de Marketing).
//
// Marketing marca en una hoja qué productos recomienda la Evaluación de salud, en qué grupo
// de sabores va cada uno y para qué objetivos sirve. Esa hoja entra al admin como archivo CSV
// o pegada tal cual desde Excel (columnas separadas por tabulador). Aquí viven las reglas
// puras: leer el texto, reconocer las columnas, validar cada renglón y armar lo que se manda
// al API (`POST /quiz/admin/health-catalog/bulk`, todo o nada).
//
// Columnas (el orden no importa; mayúsculas y acentos tampoco):
//   clave · recomendar · venta al público · grupo · nombre del grupo · sabor · objetivos ·
//   notas · orden
// Solo «clave» es obligatoria. Un renglón SIN marcar en «recomendar» ni en «venta al público»
// se omite (no se toca): así la hoja completa de candidatos puede regresar con unos cuantos
// marcados. «no» escrito sí cuenta: deja el producto en el catálogo sin recomendarse.

import type { HealthCatalogBulkRow, HealthCatalogRow, HealthQuestion } from '@/types/health-catalog';

export const SHEET_MAX_ROWS = 600;

export type SheetColumn =
  | 'code'
  | 'recommend'
  | 'publicSale'
  | 'groupKey'
  | 'groupName'
  | 'variantLabel'
  | 'goalTags'
  | 'aiNotes'
  | 'sortOrder';

/** Encabezados con los que sale la plantilla y la descarga del catálogo. */
export const SHEET_HEADERS: Record<SheetColumn, string> = {
  code: 'Clave',
  recommend: 'Recomendar',
  publicSale: 'Venta al público',
  groupKey: 'Grupo',
  groupName: 'Nombre del grupo',
  variantLabel: 'Sabor',
  goalTags: 'Objetivos',
  aiNotes: 'Notas',
  sortOrder: 'Orden',
};

export const SHEET_COLUMNS: SheetColumn[] = [
  'code',
  'recommend',
  'publicSale',
  'groupKey',
  'groupName',
  'variantLabel',
  'goalTags',
  'aiNotes',
  'sortOrder',
];

// Encabezado normalizado (sin acentos, minúsculas, solo letras y números) → columna.
const HEADER_ALIASES: Record<string, SheetColumn> = {
  clave: 'code',
  codigo: 'code',
  code: 'code',
  sku: 'code',
  recomendar: 'recommend',
  recomienda: 'recommend',
  recomendado: 'recommend',
  recommend: 'recommend',
  ventaalpublico: 'publicSale',
  ventapublico: 'publicSale',
  publicsale: 'publicSale',
  grupo: 'groupKey',
  group: 'groupKey',
  groupkey: 'groupKey',
  nombredelgrupo: 'groupName',
  nombregrupo: 'groupName',
  groupname: 'groupName',
  sabor: 'variantLabel',
  presentacion: 'variantLabel',
  variante: 'variantLabel',
  variantlabel: 'variantLabel',
  objetivos: 'goalTags',
  objetivo: 'goalTags',
  goaltags: 'goalTags',
  tags: 'goalTags',
  notas: 'aiNotes',
  nota: 'aiNotes',
  notasparalaia: 'aiNotes',
  ainotes: 'aiNotes',
  orden: 'sortOrder',
  sortorder: 'sortOrder',
};

const MAX_LENGTH: Partial<Record<SheetColumn, number>> = {
  code: 50,
  groupKey: 80,
  groupName: 120,
  variantLabel: 80,
  aiNotes: 500,
};
const MAX_TAGS = 30;

const YES = new Set(['si', 's', 'x', '1', 'true', 'yes', 'y', 'verdadero']);
const NO = new Set(['no', 'n', '0', 'false', 'falso']);

function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function headerKey(text: string): string {
  return fold(text).replace(/[^a-z0-9]/g, '');
}

/** El separador sale del renglón de encabezados: tabulador (pegado de Excel), `;` o `,`. */
export function detectDelimiter(headerLine: string): '\t' | ';' | ',' {
  const count = (ch: string) => headerLine.split(ch).length - 1;
  if (count('\t') > 0) return '\t';
  return count(';') > count(',') ? ';' : ',';
}

/**
 * Texto delimitado → renglones de celdas. Entiende comillas (`"a, b"`), comillas dobles
 * escapadas (`""`) y saltos de línea dentro de una celda entre comillas. Quita el BOM.
 */
export function parseDelimited(text: string, delimiter?: string): string[][] {
  const source = text.replace(/^\uFEFF/, '');
  const sep = delimiter ?? detectDelimiter(source.split(/\r?\n/, 1)[0] ?? '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let i = 0;
  const endRow = () => {
    row.push(cell);
    rows.push(row);
    row = [];
    cell = '';
  };
  while (i < source.length) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        quoted = false;
      } else {
        cell += ch;
      }
      i += 1;
      continue;
    }
    if (ch === '"' && cell === '') {
      quoted = true;
    } else if (ch === sep) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && source[i + 1] === '\n') i += 1;
      endRow();
    } else {
      cell += ch;
    }
    i += 1;
  }
  if (cell !== '' || row.length > 0) endRow();
  return rows;
}

/** Objetivos válidos (`pregunta:respuesta`, en minúsculas) según las preguntas vivas. */
export function allowedGoalTags(questions: readonly HealthQuestion[]): Set<string> {
  const tags = new Set<string>();
  for (const q of questions) {
    for (const o of q.options) tags.add(`${q.key}:${o.value}`.toLowerCase());
  }
  return tags;
}

/** Celda «objetivos» → lista (separados por coma, punto y coma, barra o salto de línea). */
export function splitGoalTags(cell: string): string[] {
  const tags: string[] = [];
  for (const piece of cell.split(/[,;|\n\r]+/)) {
    const tag = piece.trim().toLowerCase().replace(/\s*:\s*/, ':');
    if (tag && !tags.includes(tag)) tags.push(tag);
  }
  return tags;
}

function parseFlag(cell: string): boolean | null | 'invalid' {
  const value = fold(cell.trim());
  if (!value) return null;
  if (YES.has(value)) return true;
  if (NO.has(value)) return false;
  return 'invalid';
}

export interface SheetIssue {
  /** Renglón de la hoja (el de encabezados es el 1). 0 = problema de la hoja completa. */
  line: number;
  code: string;
  message: string;
}

export interface ParsedSheet {
  /** Lo que se manda al API, en el orden de la hoja. */
  rows: HealthCatalogBulkRow[];
  /** Renglón de la hoja de cada elemento de `rows` (para ubicar los errores del API). */
  lines: number[];
  /** Renglones sin marcar (ni «recomendar» ni «venta al público»): no se tocan. */
  skipped: number;
  errors: SheetIssue[];
  /** Columnas reconocidas, en el orden de la hoja. */
  columns: SheetColumn[];
  /** Encabezados que no se reconocieron (se ignoran). */
  unknownHeaders: string[];
}

/**
 * Lee la hoja completa. Con `allowedTags` valida los objetivos antes de mandar (el API los
 * valida de todos modos). Si `errors` trae algo, no se debe enviar nada.
 */
export function parseCatalogSheet(
  text: string,
  options: { allowedTags?: ReadonlySet<string> } = {},
): ParsedSheet {
  const result: ParsedSheet = { rows: [], lines: [], skipped: 0, errors: [], columns: [], unknownHeaders: [] };
  const table = parseDelimited(text).filter((cells) => cells.some((c) => c.trim() !== ''));
  if (table.length === 0) {
    result.errors.push({ line: 0, code: '', message: 'La lista viene vacía' });
    return result;
  }

  const header = table[0];
  const columnAt: (SheetColumn | null)[] = header.map((raw) => {
    const column = HEADER_ALIASES[headerKey(raw)] ?? null;
    if (column && result.columns.includes(column)) return null;
    if (column) result.columns.push(column);
    else if (raw.trim()) result.unknownHeaders.push(raw.trim());
    return column;
  });
  if (!result.columns.includes('code')) {
    result.errors.push({
      line: 1,
      code: '',
      message: 'Falta la columna «Clave» en el primer renglón (encabezados)',
    });
    return result;
  }

  const seen = new Map<string, number>();
  table.slice(1).forEach((cells, index) => {
    const line = index + 2;
    const value: Partial<Record<SheetColumn, string>> = {};
    columnAt.forEach((column, i) => {
      if (column) value[column] = (cells[i] ?? '').trim();
    });
    const code = value.code ?? '';
    const fail = (message: string) => result.errors.push({ line, code, message });
    if (!code) return fail('Falta la clave del producto');

    const recommend = parseFlag(value.recommend ?? '');
    const publicSale = parseFlag(value.publicSale ?? '');
    if (recommend === 'invalid') return fail('«Recomendar» va con sí o no');
    if (publicSale === 'invalid') return fail('«Venta al público» va con sí o no');
    // Sin marcar: no se toca. (Con la columna «recomendar» ausente, todo renglón cuenta como sí.)
    const hasRecommendColumn = result.columns.includes('recommend');
    if (hasRecommendColumn && recommend === null && publicSale === null) {
      result.skipped += 1;
      return;
    }

    const previous = seen.get(code);
    if (previous) return fail(`La clave ya viene en el renglón ${previous}`);
    seen.set(code, line);

    for (const column of ['code', 'groupKey', 'groupName', 'variantLabel', 'aiNotes'] as const) {
      const max = MAX_LENGTH[column] as number;
      if ((value[column] ?? '').length > max) {
        return fail(`«${SHEET_HEADERS[column]}» admite hasta ${max} caracteres`);
      }
    }

    const goalTags = splitGoalTags(value.goalTags ?? '');
    if (goalTags.length > MAX_TAGS) return fail(`Máximo ${MAX_TAGS} objetivos por producto`);
    if (options.allowedTags) {
      const unknown = goalTags.find((tag) => !options.allowedTags?.has(tag));
      if (unknown) {
        return fail(`Objetivo no reconocido: «${unknown}». Va como pregunta:respuesta (por ejemplo goals:energy)`);
      }
    }

    let sortOrder: number | undefined;
    if (value.sortOrder) {
      const parsed = Number(value.sortOrder);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 100000) {
        return fail('«Orden» va con un número entero de 0 a 100000');
      }
      sortOrder = parsed;
    }

    const row: HealthCatalogBulkRow = {
      code,
      recommend: recommend ?? !hasRecommendColumn,
      publicSale: publicSale === true,
      goalTags,
    };
    if (value.groupKey) row.groupKey = value.groupKey;
    if (value.groupName) row.groupName = value.groupName;
    if (value.variantLabel) row.variantLabel = value.variantLabel;
    if (value.aiNotes) row.aiNotes = value.aiNotes;
    if (sortOrder !== undefined) row.sortOrder = sortOrder;
    result.rows.push(row);
    result.lines.push(line);
  });

  if (result.errors.length === 0 && result.rows.length === 0) {
    result.errors.push({
      line: 0,
      code: '',
      message:
        result.skipped > 0
          ? 'Ningún renglón viene marcado en «Recomendar»'
          : 'La lista no trae renglones debajo de los encabezados',
    });
  }
  if (result.rows.length > SHEET_MAX_ROWS) {
    result.errors.push({
      line: 0,
      code: '',
      message: `Máximo ${SHEET_MAX_ROWS} renglones por carga (vienen ${result.rows.length})`,
    });
  }
  return result;
}

/** Errores que devolvió el API (posición en la lista enviada) → renglón de la hoja. */
export function issuesFromApi(
  errors: readonly { row: number; code: string; message: string }[],
  lines: readonly number[],
): SheetIssue[] {
  return errors.map((e) => ({ line: lines[e.row - 1] ?? 0, code: e.code, message: e.message }));
}

type SheetCell = string | number | boolean;

/** Renglones del catálogo → celdas de la hoja (para descargarla, editarla y volver a cargarla). */
export function catalogSheetRows(rows: readonly HealthCatalogRow[]): SheetCell[][] {
  return rows.map((r) => [
    r.code,
    r.recommend,
    r.publicSale,
    r.groupKey,
    r.groupName ?? '',
    r.variantLabel ?? '',
    r.goalTags.join(', '),
    r.aiNotes ?? '',
    r.sortOrder,
  ]);
}

/** Encabezados de la hoja, en el orden de `catalogSheetRows`. */
export function catalogSheetHeaders(): string[] {
  return SHEET_COLUMNS.map((column) => SHEET_HEADERS[column]);
}
