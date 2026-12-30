// Promociones de temporada (mig 186): helpers PUROS del admin (etiquetas,
// fechas locales, validación y conversión formulario ⇄ payload). Con pruebas.

import type {
  CreatePromoSeasonDto,
  CreateSeasonPromotionDto,
  NxmGroup,
  PromoSeason,
  SeasonPromotion,
  SeasonSalesAmount,
  SeasonStatus,
  SeasonUsageStatus,
  SeasonalPriceRounding,
  SeasonalPromoChannel,
  SeasonalPromoType,
  SeasonalPointsMode,
} from '@/types/seasonal-promotion';

import {
  branchIdsForPayload,
  validatePromotionBranches,
  type PromotionBranchMode,
} from '@/lib/seasonal-promotion-branches';

export { apiErrorMessage, isMigrationMissingError } from '@/lib/membership-campaigns';

export const FLAGS: Record<string, string> = {
  MX: '🇲🇽',
  FN: '🇲🇽',
  US: '🇺🇸',
  CO: '🇨🇴',
  GT: '🇬🇹',
  SV: '🇸🇻',
  HN: '🇭🇳',
  NI: '🇳🇮',
  CR: '🇨🇷',
  PA: '🇵🇦',
  PE: '🇵🇪',
  EC: '🇪🇨',
  CL: '🇨🇱',
  AR: '🇦🇷',
  BR: '🇧🇷',
  ES: '🇪🇸',
};

export const PROMO_TYPE_OPTIONS: { value: SeasonalPromoType; label: string; hint: string }[] = [
  {
    value: 'nxm',
    label: 'Lleva N, paga M (3x2, 2x1…)',
    hint: 'Las piezas gratis salen en $0, descuentan existencia y no dan puntos.',
  },
  {
    value: 'fixed_price',
    label: 'Precio especial',
    hint: 'Precio final por país para los productos elegidos (p. ej. kit de $2,789 a $2,000).',
  },
  {
    value: 'percent_off',
    label: '% de descuento',
    hint: 'Porcentaje sobre el precio del renglón.',
  },
  {
    value: 'gift_with_purchase',
    label: 'Regalo por compra',
    hint: 'Al comprar N piezas (o $ monto) de los elegidos se agrega el regalo en $0.',
  },
];

export const CHANNEL_OPTIONS: { value: SeasonalPromoChannel; label: string; hint: string }[] = [
  { value: 'pos', label: 'Sucursales y Call Center (POS)', hint: 'Las terminales la aplican solas.' },
  { value: 'online', label: 'Tienda en línea', hint: 'El carrito la aplica para el país de la tienda.' },
];

export const POINTS_MODE_OPTIONS: { value: SeasonalPointsMode; label: string }[] = [
  { value: 'keep', label: 'Las piezas cobradas dan sus puntos completos' },
  { value: 'none', label: 'Las piezas cobradas con descuento tampoco dan puntos' },
];

export function promoTypeLabel(type: SeasonalPromoType): string {
  return PROMO_TYPE_OPTIONS.find((o) => o.value === type)?.label ?? type;
}

export function seasonStatusLabel(status: SeasonStatus): string {
  switch (status) {
    case 'active':
      return 'En curso';
    case 'upcoming':
      return 'Programada';
    case 'ended':
      return 'Terminada';
    default:
      return 'Inactiva';
  }
}

export function usageStatusLabel(status: SeasonUsageStatus): string {
  switch (status) {
    case 'applied':
      return 'Cobrada';
    case 'pending':
      return 'Sin cobrar';
    default:
      return 'Revertida';
  }
}

export function channelsLabel(channels: SeasonalPromoChannel[]): string {
  const parts: string[] = [];
  if (channels.includes('pos')) parts.push('POS');
  if (channels.includes('online')) parts.push('Tienda');
  return parts.join(' · ') || '—';
}

/**
 * ¿La promoción se puede aprovechar comprando en la tienda en línea? Solo si su canal
 * incluye "online". Sin canales capturados vale en los dos (así la guarda el API).
 *
 * La tienda anuncia TODAS las promociones que corren ahora, también las que son solo de
 * punto de venta (sucursales y Call Center): a esas el banner les pone el aviso "Solo en
 * sucursales y Call Center" y no enlaza sus productos, para que nadie las busque en el
 * carrito en línea (Buen Fin 2026: el kit del viernes y "compra 5 y llévate 1 gratis").
 */
export function isOnlinePromotion(promotion: { channels?: readonly SeasonalPromoChannel[] | null }): boolean {
  const channels = promotion.channels ?? [];
  return channels.length === 0 || channels.includes('online');
}

const MONTHS_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const WEEKDAYS_ES = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

/**
 * 'YYYY-MM-DDTHH:mm[:ss]' (hora local, sin zona) → "vie 13 nov 2026, 00:00".
 * Lee las partes a mano: construir un Date con la cadena la interpretaría en
 * la zona del navegador y podría mover el día.
 */
export function formatLocalStamp(stamp: string | null | undefined, opts: { weekday?: boolean } = {}): string {
  if (!stamp) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(stamp);
  if (!m) return stamp;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const month = MONTHS_ES[mo - 1];
  if (!month) return stamp;
  const time = m[4] ? `, ${m[4]}:${m[5]}` : '';
  let prefix = '';
  if (opts.weekday) {
    // Día de la semana con Date.UTC: la fecha es civil, no depende de la zona.
    const wd = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
    prefix = `${WEEKDAYS_ES[wd]} `;
  }
  return `${prefix}${d} ${month} ${y}${time}`;
}

/** "13 nov 2026, 00:00 → 17 nov 2026, 23:59". */
export function windowLabel(startsAt: string, endsAt: string): string {
  return `${formatLocalStamp(startsAt)} → ${formatLocalStamp(endsAt)}`;
}

/** Valor para <input type="datetime-local">: 'YYYY-MM-DDTHH:mm'. */
export function toInputStamp(stamp: string | null | undefined): string {
  if (!stamp) return '';
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(stamp);
  return m ? `${m[1]}T${m[2]}` : stamp.slice(0, 16);
}

/** Normaliza lo que viene del input a 'YYYY-MM-DDTHH:mm' (o '' si está vacío/inválido). */
export function normalizeInputStamp(value: string): string {
  const v = value.trim().replace(' ', 'T');
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(v);
  return m ? `${m[1]}T${m[2]}` : '';
}

/** 'YYYY-MM-DDTHH:mm' del momento actual en hora Centro (para proponer fechas). */
export function nowCdmxStamp(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')}T${hour}:${get('minute')}`;
}

// ================================================================
// Formulario de temporada
// ================================================================

export interface SeasonFormValues {
  code: string;
  name: string;
  description: string;
  imageUrl: string;
  startsAt: string;
  endsAt: string;
  countryIds: string[];
  isActive: boolean;
}

export const EMPTY_SEASON_FORM: SeasonFormValues = {
  code: '',
  name: '',
  description: '',
  imageUrl: '',
  startsAt: '',
  endsAt: '',
  countryIds: [],
  isActive: true,
};

export function formFromSeason(s: PromoSeason): SeasonFormValues {
  return {
    code: s.code,
    name: s.name,
    description: s.description ?? '',
    imageUrl: s.imageUrl ?? '',
    startsAt: toInputStamp(s.startsAt),
    endsAt: toInputStamp(s.endsAt),
    countryIds: s.countries.map((c) => c.id),
    isActive: s.isActive,
  };
}

export function validateSeasonForm(v: SeasonFormValues): string[] {
  const errors: string[] = [];
  if (v.name.trim().length < 3) errors.push('El nombre debe tener al menos 3 caracteres.');
  if (v.code.trim() && !/^[A-Za-z0-9_-]+$/.test(v.code.trim())) {
    errors.push('El código solo admite letras, números, guion y guion bajo.');
  }
  const start = normalizeInputStamp(v.startsAt);
  const end = normalizeInputStamp(v.endsAt);
  if (!start) errors.push('Captura la fecha y hora de inicio.');
  if (!end) errors.push('Captura la fecha y hora de fin.');
  if (start && end && end <= start) errors.push('La temporada debe terminar después de que empieza.');
  if (v.countryIds.length === 0) errors.push('Elige al menos un país.');
  return errors;
}

export function toSeasonPayload(
  v: SeasonFormValues,
  mode: 'create' | 'edit',
): CreatePromoSeasonDto & {
  imageUrl?: string | null;
} {
  const base: CreatePromoSeasonDto = {
    code: v.code.trim() || null,
    name: v.name.trim(),
    description: v.description.trim() || null,
    startsAt: normalizeInputStamp(v.startsAt),
    endsAt: normalizeInputStamp(v.endsAt),
    countryIds: [...new Set(v.countryIds)],
    isActive: v.isActive,
  };
  return mode === 'edit' ? { ...base, imageUrl: v.imageUrl.trim() || null } : base;
}

// ================================================================
// Formulario de promoción
// ================================================================

export interface PromotionProductRow {
  productId: string;
  sku: string;
  name: string;
  productActive?: boolean;
  /** Solo regalos. */
  quantity: string;
}

/**
 * Cómo cuentan las piezas de un "lleva N, paga M":
 *  - same: solo piezas idénticas (cada producto por separado);
 *  - groups: además, los productos de un mismo grupo cuentan juntos (sabores del mismo producto);
 *  - all: se combina cualquier producto de la lista (la gratis es la más barata).
 */
export type NxmCombineMode = 'same' | 'groups' | 'all';

export const NXM_COMBINE_OPTIONS: { value: NxmCombineMode; label: string; hint: string }[] = [
  { value: 'same', label: 'Solo piezas idénticas', hint: 'Cada producto cuenta por separado.' },
  {
    value: 'groups',
    label: 'Combinar por grupo',
    hint: 'Los productos de un mismo grupo cuentan juntos: sabores o presentaciones de lo mismo.',
  },
  { value: 'all', label: 'Combinar todo', hint: 'Cuenta cualquier producto de la lista.' },
];

/**
 * Centavos del precio con "% de descuento":
 *  - none: se cobra el porcentaje exacto, con centavos (como siempre);
 *  - nearest: el precio de cada pieza se cierra al peso más cercano (la mitad sube);
 *  - down: se quitan los centavos (siempre a favor del cliente).
 */
export type PriceRoundingMode = 'none' | SeasonalPriceRounding;

export const PRICE_ROUNDING_OPTIONS: { value: PriceRoundingMode; label: string; hint: string }[] = [
  {
    value: 'none',
    label: 'Con centavos',
    hint: 'Se cobra el porcentaje exacto. Ejemplo: un producto de $631.00 con 20 % queda en $504.80.',
  },
  {
    value: 'nearest',
    label: 'Sin centavos (al peso más cercano)',
    hint: 'El precio de cada pieza se cierra al peso más cercano. Ejemplo: $504.80 se cobra en $505 y $250.40 en $250.',
  },
  {
    value: 'down',
    label: 'Sin centavos (hacia abajo)',
    hint: 'Se quitan los centavos del precio de cada pieza. Ejemplo: $504.80 se cobra en $504 y $250.40 en $250.',
  },
];

/** Texto de la opción elegida, para el formulario. */
export function priceRoundingHint(mode: PriceRoundingMode): string {
  return (PRICE_ROUNDING_OPTIONS.find((o) => o.value === mode) ?? PRICE_ROUNDING_OPTIONS[0]).hint;
}

/** Lo guardado en la promoción, llevado a la opción del formulario. Tolera configuración vieja o sucia. */
export function priceRoundingOf(config: unknown): PriceRoundingMode {
  const raw = (config && typeof config === 'object' ? config : {}) as Record<string, unknown>;
  return raw.priceRounding === 'nearest' || raw.priceRounding === 'down' ? raw.priceRounding : 'none';
}

/** Un grupo de productos que se combinan, en el formulario. */
export interface PromotionGroupRow {
  /** Llave local de la fila (no viaja al API). */
  key: string;
  name: string;
  productIds: string[];
}

export interface PromotionFormValues {
  code: string;
  name: string;
  description: string;
  imageUrl: string;
  type: SeasonalPromoType;
  // nxm
  buy: string;
  pay: string;
  combineMode: NxmCombineMode;
  /** Solo cuentan con `combineMode = 'groups'`. */
  groups: PromotionGroupRow[];
  // percent_off
  percent: string;
  /** Centavos del precio con descuento (solo "% de descuento"). */
  priceRounding: PriceRoundingMode;
  // fixed_price: por código de país
  prices: Record<string, string>;
  // gift_with_purchase
  minQuantity: string;
  minAmount: string;
  repeat: boolean;
  channels: SeasonalPromoChannel[];
  /** Vacío = todos los países de la temporada. */
  countryIds: string[];
  /** Sucursales (mig 212): todas las de sus países o solo `branchIds` (en la caja). */
  branchMode: PromotionBranchMode;
  branchIds: string[];
  useOwnWindow: boolean;
  startsAt: string;
  endsAt: string;
  priority: string;
  maxPerSale: string;
  pointsMode: SeasonalPointsMode;
  excludesKitBonus: boolean;
  isActive: boolean;
  eligible: PromotionProductRow[];
  gifts: PromotionProductRow[];
}

export const EMPTY_PROMOTION_FORM: PromotionFormValues = {
  code: '',
  name: '',
  description: '',
  imageUrl: '',
  type: 'nxm',
  buy: '3',
  pay: '2',
  combineMode: 'same',
  groups: [],
  percent: '',
  priceRounding: 'none',
  prices: {},
  minQuantity: '',
  minAmount: '',
  repeat: false,
  channels: ['pos', 'online'],
  countryIds: [],
  branchMode: 'all',
  branchIds: [],
  useOwnWindow: false,
  startsAt: '',
  endsAt: '',
  priority: '0',
  maxPerSale: '',
  pointsMode: 'keep',
  excludesKitBonus: false,
  isActive: true,
  eligible: [],
  gifts: [],
};

export function formFromPromotion(p: SeasonPromotion): PromotionFormValues {
  const cfg = (p.config ?? {}) as unknown as Record<string, unknown>;
  const prices: Record<string, string> = {};
  const rawPrices = (cfg.prices && typeof cfg.prices === 'object' ? cfg.prices : {}) as Record<
    string,
    unknown
  >;
  for (const [k, val] of Object.entries(rawPrices)) prices[k] = val == null ? '' : String(val);
  // Grupos guardados: solo con productos que siguen en la promoción.
  const eligibleIds = new Set(p.products.filter((x) => x.role === 'eligible').map((x) => x.productId));
  const groups: PromotionGroupRow[] = nxmGroupsOf(p)
    .map((g) => ({ name: g.name, productIds: g.productIds.filter((id) => eligibleIds.has(id)) }))
    .filter((g) => g.productIds.length > 1)
    .map((g, i) => ({ key: `g${i + 1}`, ...g }));
  return {
    code: p.code,
    name: p.name,
    description: p.description ?? '',
    imageUrl: p.imageUrl ?? '',
    type: p.type,
    buy: cfg.buy != null ? String(cfg.buy) : '3',
    pay: cfg.pay != null ? String(cfg.pay) : '2',
    combineMode: cfg.sameProductOnly === false ? 'all' : groups.length > 0 ? 'groups' : 'same',
    groups,
    percent: cfg.percent != null ? String(cfg.percent) : '',
    priceRounding: p.type === 'percent_off' ? priceRoundingOf(cfg) : 'none',
    prices,
    minQuantity: cfg.minQuantity != null ? String(cfg.minQuantity) : '',
    minAmount: cfg.minAmount != null ? String(cfg.minAmount) : '',
    repeat: cfg.repeat === true,
    channels: p.channels.length > 0 ? [...p.channels] : ['pos', 'online'],
    countryIds: p.countriesRestricted ? p.countries.map((c) => c.id) : [],
    branchMode: (p.branches?.length ?? 0) > 0 ? 'some' : 'all',
    branchIds: (p.branches ?? []).map((b) => b.id),
    useOwnWindow: !!(p.startsAt && p.endsAt),
    startsAt: toInputStamp(p.startsAt),
    endsAt: toInputStamp(p.endsAt),
    priority: String(p.priority ?? 0),
    maxPerSale: p.maxPerSale != null ? String(p.maxPerSale) : '',
    pointsMode: p.pointsMode,
    excludesKitBonus: p.excludesKitBonus,
    isActive: p.isActive,
    eligible: p.products
      .filter((x) => x.role === 'eligible')
      .map((x) => ({
        productId: x.productId,
        sku: x.sku,
        name: x.name,
        productActive: x.productActive,
        quantity: '1',
      })),
    gifts: p.products
      .filter((x) => x.role === 'gift')
      .map((x) => ({
        productId: x.productId,
        sku: x.sku,
        name: x.name,
        productActive: x.productActive,
        quantity: String(x.quantity),
      })),
  };
}

export function parseDecimal(raw: string): number | null {
  const s = raw.trim().replace(/,/g, '');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function validatePromotionForm(
  v: PromotionFormValues,
  season: { startsAt: string; endsAt: string; countryCodes: string[] },
): string[] {
  const errors: string[] = [];
  if (v.name.trim().length < 3) errors.push('El nombre debe tener al menos 3 caracteres.');
  if (v.code.trim() && !/^[A-Za-z0-9_-]+$/.test(v.code.trim())) {
    errors.push('El código solo admite letras, números, guion y guion bajo.');
  }
  if (v.channels.length === 0) errors.push('Elige al menos un canal (POS o tienda).');
  errors.push(...validatePromotionBranches(v));
  if (v.eligible.length === 0) {
    errors.push(
      v.type === 'gift_with_purchase'
        ? 'Indica qué productos hay que comprar para recibir el regalo.'
        : 'Agrega al menos un producto a la promoción.',
    );
  }
  switch (v.type) {
    case 'nxm': {
      const buy = parseDecimal(v.buy);
      const pay = parseDecimal(v.pay);
      if (buy == null || !Number.isInteger(buy) || buy < 2)
        errors.push('"Lleva" debe ser un entero de 2 o más.');
      if (pay == null || !Number.isInteger(pay) || pay < 1)
        errors.push('"Paga" debe ser un entero de 1 o más.');
      if (buy != null && pay != null && pay >= buy)
        errors.push('"Paga" debe ser menor que "Lleva" (3x2: lleva 3, paga 2).');
      if (v.combineMode === 'groups') errors.push(...validatePromotionGroups(v));
      break;
    }
    case 'percent_off': {
      const pct = parseDecimal(v.percent);
      if (pct == null || pct <= 0 || pct > 100)
        errors.push('El porcentaje debe ser mayor que 0 y hasta 100.');
      break;
    }
    case 'fixed_price': {
      const codes = v.countryIds.length > 0 ? season.countryCodes : season.countryCodes;
      const filled = codes.filter((c) => (v.prices[c] ?? '').trim() !== '');
      if (filled.length === 0) errors.push('Captura el precio especial de al menos un país.');
      for (const c of filled) {
        const n = parseDecimal(v.prices[c] ?? '');
        if (n == null || n < 0) errors.push(`Precio inválido para ${c}.`);
      }
      break;
    }
    case 'gift_with_purchase': {
      const q = parseDecimal(v.minQuantity);
      const a = parseDecimal(v.minAmount);
      if ((q == null || q <= 0) && (a == null || a <= 0)) {
        errors.push('Indica piezas mínimas o monto mínimo de compra.');
      }
      if (q != null && !Number.isInteger(q)) errors.push('Las piezas mínimas deben ser un entero.');
      if (v.gifts.length === 0) errors.push('Agrega al menos un producto de regalo.');
      for (const g of v.gifts) {
        const n = parseDecimal(g.quantity);
        if (n == null || n <= 0) errors.push(`Cantidad inválida para el regalo ${g.sku}.`);
      }
      break;
    }
  }
  const giftIds = new Set(v.gifts.map((g) => g.productId));
  if (v.eligible.some((e) => giftIds.has(e.productId))) {
    errors.push('Un producto no puede ser elegible y regalo a la vez.');
  }
  if (v.useOwnWindow) {
    const start = normalizeInputStamp(v.startsAt);
    const end = normalizeInputStamp(v.endsAt);
    if (!start || !end)
      errors.push('Captura inicio y fin de la promoción (o usa la ventana de la temporada).');
    else {
      if (end <= start) errors.push('La promoción debe terminar después de que empieza.');
      if (start < toInputStamp(season.startsAt) || end > toInputStamp(season.endsAt)) {
        errors.push(
          `La promoción debe quedar dentro de la temporada (${windowLabel(season.startsAt, season.endsAt)}).`,
        );
      }
    }
  }
  const prio = parseDecimal(v.priority);
  if (prio == null || !Number.isInteger(prio)) errors.push('La prioridad debe ser un entero.');
  if (v.maxPerSale.trim()) {
    const m = parseDecimal(v.maxPerSale);
    if (m == null || !Number.isInteger(m) || m < 1)
      errors.push('El tope por venta debe ser un entero de 1 o más.');
  }
  return errors;
}

export function toPromotionPayload(
  v: PromotionFormValues,
  mode: 'create' | 'edit',
  /** `hadBranches` = la promoción ya estaba limitada a sucursales (para poder quitar el límite). */
  opts: { hadBranches?: boolean } = {},
): CreateSeasonPromotionDto & {
  imageUrl?: string | null;
} {
  let config: Record<string, unknown>;
  switch (v.type) {
    case 'nxm': {
      const groups = v.combineMode === 'groups' ? usableGroups(v) : [];
      config = {
        buy: parseDecimal(v.buy),
        pay: parseDecimal(v.pay),
        sameProductOnly: v.combineMode !== 'all',
        // Sin grupos la config viaja igual que siempre.
        ...(groups.length > 0 ? { groups } : {}),
      };
      break;
    }
    case 'percent_off':
      // `priceRounding` viaja siempre: null apaga "sin centavos" (si no viajara, el API
      // conservaría lo que la promoción tenía guardado).
      config = {
        percent: parseDecimal(v.percent),
        priceRounding: v.priceRounding === 'none' ? null : v.priceRounding,
      };
      break;
    case 'fixed_price': {
      const prices: Record<string, number> = {};
      for (const [code, raw] of Object.entries(v.prices)) {
        const n = parseDecimal(raw);
        if (n != null) prices[code] = n;
      }
      config = { prices };
      break;
    }
    default:
      config = {
        minQuantity: parseDecimal(v.minQuantity),
        minAmount: parseDecimal(v.minAmount),
        repeat: v.repeat,
      };
  }
  const useWindow = v.useOwnWindow && normalizeInputStamp(v.startsAt) && normalizeInputStamp(v.endsAt);
  const branchIds = branchIdsForPayload(v, opts.hadBranches === true);
  const base: CreateSeasonPromotionDto = {
    code: v.code.trim() || null,
    name: v.name.trim(),
    description: v.description.trim() || null,
    type: v.type,
    config,
    channels: [...new Set(v.channels)],
    countryIds: [...new Set(v.countryIds)],
    // Sin límite (ni antes ni ahora) el campo no viaja: el payload queda como siempre.
    ...(branchIds ? { branchIds } : {}),
    startsAt: useWindow ? normalizeInputStamp(v.startsAt) : null,
    endsAt: useWindow ? normalizeInputStamp(v.endsAt) : null,
    priority: parseDecimal(v.priority) ?? 0,
    maxPerSale: v.maxPerSale.trim() ? parseDecimal(v.maxPerSale) : null,
    pointsMode: v.pointsMode,
    excludesKitBonus: v.type === 'fixed_price' || v.type === 'percent_off' ? v.excludesKitBonus : false,
    isActive: v.isActive,
    eligibleProductIds: v.eligible.map((e) => e.productId),
    gifts:
      v.type === 'gift_with_purchase'
        ? v.gifts.map((g) => ({ productId: g.productId, quantity: parseDecimal(g.quantity) ?? 1 }))
        : [],
  };
  return mode === 'edit' ? { ...base, imageUrl: v.imageUrl.trim() || null } : base;
}

// ── Grupos de productos que se combinan en un "lleva N, paga M" ─────────────────────────────

/**
 * Grupos que el motor respeta en una promoción "lleva N, paga M" (misma lectura que el motor del
 * API, `nxmGroups`): solo con piezas idénticas, de 2 o más productos, y cada producto en el
 * PRIMER grupo que lo nombra. Vacío = sin grupos. Tolera configuración vieja o sucia.
 */
export function nxmGroupsOf(promotion: { type?: SeasonalPromoType; config?: unknown }): NxmGroup[] {
  if (promotion.type !== undefined && promotion.type !== 'nxm') return [];
  const cfg = (promotion.config && typeof promotion.config === 'object' ? promotion.config : {}) as Record<string, unknown>;
  if (!cfg.sameProductOnly || !Array.isArray(cfg.groups)) return [];
  const taken = new Set<string>();
  const out: NxmGroup[] = [];
  for (const item of cfg.groups as unknown[]) {
    const g = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const ids: string[] = [];
    for (const raw of Array.isArray(g.productIds) ? g.productIds : []) {
      const id = typeof raw === 'string' ? raw.trim() : '';
      if (id && !taken.has(id) && !ids.includes(id)) ids.push(id);
    }
    if (ids.length < 2) continue;
    ids.forEach((id) => taken.add(id));
    out.push({ name: typeof g.name === 'string' ? g.name.trim() : '', productIds: ids });
  }
  return out;
}

/** Grupos del formulario que sí se guardan: con nombre, y con 2 o más productos que siguen en la promoción. */
function usableGroups(v: Pick<PromotionFormValues, 'groups' | 'eligible'>): NxmGroup[] {
  const eligible = new Set(v.eligible.map((e) => e.productId));
  return v.groups
    .map((g) => ({
      name: g.name.replace(/\s+/g, ' ').trim(),
      productIds: [...new Set(g.productIds)].filter((id) => eligible.has(id)),
    }))
    .filter((g) => g.productIds.length > 1);
}

/** Problemas de los grupos capturados (modo "combinar por grupo"). */
export function validatePromotionGroups(v: Pick<PromotionFormValues, 'groups' | 'eligible'>): string[] {
  const errors: string[] = [];
  const eligible = new Set(v.eligible.map((e) => e.productId));
  const names = new Set<string>();
  const seen = new Map<string, string>();
  let usable = 0;
  v.groups.forEach((g, i) => {
    const name = g.name.replace(/\s+/g, ' ').trim();
    const label = name ? `«${name}»` : `${i + 1}`;
    const ids = [...new Set(g.productIds)].filter((id) => eligible.has(id));
    // Un grupo vacío y sin nombre es una fila sin usar: no estorba.
    if (ids.length === 0 && !name) return;
    if (ids.length < 2) {
      errors.push(`El grupo ${label} necesita al menos 2 productos (o quítalo): uno solo no combina nada.`);
      return;
    }
    usable += 1;
    if (!name) errors.push(`Ponle nombre al grupo ${label} (lo ven el cajero y el comprador).`);
    else if (names.has(name.toLowerCase())) errors.push(`Hay dos grupos con el nombre «${name}».`);
    else names.add(name.toLowerCase());
    for (const id of ids) {
      const other = seen.get(id);
      if (other) {
        const sku = v.eligible.find((e) => e.productId === id)?.sku ?? id;
        errors.push(`El producto ${sku} está en dos grupos (${other} y ${label}): déjalo en uno solo.`);
      } else seen.set(id, label);
    }
  });
  if (usable === 0) {
    errors.push('Arma al menos un grupo con 2 o más productos, o elige «Solo piezas idénticas».');
  }
  return errors;
}

// Medidas con las que termina el nombre de un producto ("625 g", "250 ml", "60 pzas").
const SIZE_UNITS = new Set([
  'g', 'gr', 'grs', 'kg', 'mg', 'ml', 'l', 'lt', 'lts', 'oz', 'pz', 'pza', 'pzas', 'pieza', 'piezas',
  'cap', 'caps', 'capsulas', 'tab', 'tabs', 'tabletas', 'sobre', 'sobres', 'un', 'uds',
]);

/** Palabra sin acentos, sin signos y en minúsculas ("625 g." → "625", "g"). */
const plainWord = (word: string): string =>
  word
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');

/** Nombre partido en palabras + cuántas del final son la presentación ("625 g", "500ml"). */
function splitProductName(name: string): { words: string[]; plain: string[]; size: string } {
  const words = name.trim().split(/\s+/).filter((w) => plainWord(w) !== '');
  const plain = words.map(plainWord);
  let sizeWords = 0;
  const last = plain[plain.length - 1] ?? '';
  const prev = plain[plain.length - 2] ?? '';
  if (/^\d+[a-z]+$/.test(last) && SIZE_UNITS.has(last.replace(/^\d+/, ''))) sizeWords = 1;
  else if (SIZE_UNITS.has(last) && /^\d+$/.test(prev)) sizeWords = 2;
  return {
    words: words.slice(0, words.length - sizeWords),
    plain: plain.slice(0, plain.length - sizeWords),
    size: plain.slice(plain.length - sizeWords).join(''),
  };
}

const commonPrefix = (a: readonly string[], b: readonly string[]): number => {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n += 1;
  return n;
};

/**
 * Propone grupos a partir de los NOMBRES: productos que empiezan con las mismas 2 o más palabras
 * y tienen la misma presentación son sabores de lo mismo ("24 Shake Vainilla 625 g." y "24 Shake
 * Chocolate 625 g" → grupo "24 Shake"). Es una sugerencia para revisar, no una regla: lo que no
 * se parece a nada queda sin grupo. Conserva el orden de la lista.
 */
export function suggestNxmGroups(products: readonly Pick<PromotionProductRow, 'productId' | 'name'>[]): NxmGroup[] {
  const parsed = products.map((p) => ({ id: p.productId, ...splitProductName(p.name) }));
  // Une cada producto con los que comparten presentación y el arranque del nombre.
  const parent = parsed.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < parsed.length; i += 1) {
    for (let j = i + 1; j < parsed.length; j += 1) {
      const a = parsed[i];
      const b = parsed[j];
      if (a.size !== b.size) continue;
      const shared = commonPrefix(a.plain, b.plain);
      // 2 palabras en común, y que a cada uno le quede algo propio (el sabor).
      if (shared >= 2 && shared < a.plain.length && shared < b.plain.length) parent[find(j)] = find(i);
    }
  }
  const clusters = new Map<number, number[]>();
  parsed.forEach((_, i) => {
    const root = find(i);
    clusters.set(root, [...(clusters.get(root) ?? []), i]);
  });
  const groups: NxmGroup[] = [];
  for (const members of clusters.values()) {
    if (members.length < 2) continue;
    const first = parsed[members[0]];
    const shared = members.reduce((n, i) => Math.min(n, commonPrefix(first.plain, parsed[i].plain)), first.plain.length);
    groups.push({
      // El nombre del grupo = lo que comparten, tal como está escrito en el primer producto.
      name: first.words.slice(0, shared).join(' ').replace(/[.,;:]+$/, ''),
      productIds: members.map((i) => parsed[i].id),
    });
  }
  return groups;
}

/** Grupos sugeridos como filas del formulario (llaves nuevas). */
export function suggestedGroupRows(products: readonly Pick<PromotionProductRow, 'productId' | 'name'>[]): PromotionGroupRow[] {
  return suggestNxmGroups(products).map((g, i) => ({ key: `s${i + 1}`, ...g }));
}

/** Llave para una fila nueva que no choque con las que ya hay. */
export function nextGroupKey(groups: readonly PromotionGroupRow[]): string {
  let n = groups.length + 1;
  while (groups.some((g) => g.key === `n${n}`)) n += 1;
  return `n${n}`;
}

/** Pone el producto en ese grupo (y lo saca de cualquier otro: un producto va en un solo grupo). */
export function assignProductToGroup(
  groups: readonly PromotionGroupRow[],
  groupKey: string,
  productId: string,
): PromotionGroupRow[] {
  return groups.map((g) => {
    const without = g.productIds.filter((id) => id !== productId);
    return g.key === groupKey ? { ...g, productIds: [...without, productId] } : { ...g, productIds: without };
  });
}

/** Saca el producto de todos los grupos (queda contando por separado). */
export function removeProductFromGroups(groups: readonly PromotionGroupRow[], productId: string): PromotionGroupRow[] {
  return groups.map((g) => ({ ...g, productIds: g.productIds.filter((id) => id !== productId) }));
}

/** Productos de la promoción que no están en ningún grupo (cuentan por separado). */
export function ungroupedProducts<T extends { productId: string }>(
  eligible: readonly T[],
  groups: readonly Pick<PromotionGroupRow, 'productIds'>[],
): T[] {
  const grouped = new Set(groups.flatMap((g) => g.productIds));
  return eligible.filter((e) => !grouped.has(e.productId));
}

/** Ejemplo en palabras de cómo cuenta el modo elegido, con el "lleva / paga" capturado. */
export function nxmCombineExample(mode: NxmCombineMode, buyRaw: string, payRaw: string): string {
  const buy = parseDecimal(buyRaw);
  const pay = parseDecimal(payRaw);
  const ok = buy != null && pay != null && Number.isInteger(buy) && Number.isInteger(pay) && buy >= 2 && pay >= 1 && pay < buy;
  const n = ok ? buy : 3;
  const free = ok ? buy - pay : 1;
  const gratis = free === 1 ? '1 gratis' : `${free} gratis`;
  if (mode === 'same') {
    return `Cada producto cuenta por separado: ${n} piezas del mismo producto = ${gratis}; piezas de productos distintos no se suman.`;
  }
  if (mode === 'all') {
    return `Se suman las piezas de cualquier producto de la lista: cada ${n} piezas = ${gratis}, y las gratis son las más baratas.`;
  }
  return `Las piezas de un mismo grupo se suman aunque sean de distinto sabor: cada ${n} piezas del grupo = ${gratis} (la más barata). Lo que no está en un grupo cuenta por separado.`;
}

/** Resumen de una promoción para la tabla: "3x2 · 19 productos · POS · Tienda". */
export function promotionSummary(
  p: Pick<SeasonPromotion, 'typeLabel' | 'products' | 'channels'> & Partial<Pick<SeasonPromotion, 'type' | 'config'>>,
): string {
  const eligible = p.products.filter((x) => x.role === 'eligible').length;
  const gifts = p.products.filter((x) => x.role === 'gift').length;
  const parts = [p.typeLabel, `${eligible} producto${eligible === 1 ? '' : 's'}`];
  const groups = nxmGroupsOf(p).length;
  if (groups > 0) parts.push(`${groups} grupo${groups === 1 ? '' : 's'} que se combina${groups === 1 ? '' : 'n'}`);
  if (gifts > 0) parts.push(`${gifts} regalo${gifts === 1 ? '' : 's'}`);
  parts.push(channelsLabel(p.channels));
  return parts.join(' · ');
}

export function formatMoney(n: number, currency = 'MXN'): string {
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency, maximumFractionDigits: 2 }).format(n);
}

// ── Admin: resumen de ventas de cada promoción ────────────────────────────────────────────────

/**
 * Monto con su moneda siempre a la vista: "$130,000.00 MXN", "$1,200.00 USD". El símbolo solo
 * no basta ("$" es peso y también dólar), así que se agrega el código salvo que el formato ya
 * lo traiga ("PAB 500.00"). Siempre con centavos.
 */
export function formatSalesAmount(amount: number, currency: string): string {
  const code = (currency || 'MXN').trim().toUpperCase();
  const digits = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  try {
    const money = new Intl.NumberFormat('es-MX', {
      style: 'currency',
      currency: code,
      currencyDisplay: 'narrowSymbol',
      ...digits,
    }).format(amount);
    return money.includes(code) ? money : `${money} ${code}`;
  } catch {
    // Código que no es una moneda (o navegador sin símbolo corto): el número con el código tal cual.
    return `${new Intl.NumberFormat('es-MX', digits).format(amount)} ${code}`.trim();
  }
}

/** Lo que dice la insignia de ventas de una promoción en el detalle de la temporada. */
export interface PromotionSalesSummary {
  /** false = todavía ninguna venta cobrada la usó. */
  hasSales: boolean;
  /** "64 ventas · $130,000.00 MXN" · "1 venta · $2,000.00 MXN" · "Sin ventas". */
  label: string;
  /** Qué cuenta y qué no (texto de ayuda al pasar el cursor). */
  hint: string;
}

/**
 * Resumen de una promoción: cuántas ventas y pedidos ya cobrados la usaron y cuánto se cobró
 * por sus productos (no el ticket completo). Si se vendió en más de una moneda, cada monto va
 * aparte: no se suman pesos con dólares. Sin el monto (API anterior) queda solo el conteo.
 */
export function promotionSalesSummary(
  p: Pick<SeasonPromotion, 'usageCount' | 'salesAmounts'>,
): PromotionSalesSummary {
  const sales = Math.max(0, Math.floor(Number(p.usageCount) || 0));
  if (sales === 0) {
    return {
      hasSales: false,
      label: 'Sin ventas',
      hint: 'Todavía ninguna venta cobrada usó esta promoción.',
    };
  }
  const count = `${sales.toLocaleString('es-MX')} venta${sales === 1 ? '' : 's'}`;
  const amounts = (p.salesAmounts ?? [])
    .filter((a) => a.amount > 0)
    .map((a) => formatSalesAmount(a.amount, a.currency));
  return {
    hasSales: true,
    label: amounts.length > 0 ? `${count} · ${amounts.join(' + ')}` : count,
    hint:
      'Ventas y pedidos ya cobrados que usaron la promoción, y lo cobrado por sus productos (con IVA). ' +
      'No cuenta lo demás del ticket ni las ventas sin cobrar o canceladas.',
  };
}

// ── Admin: cifras de venta de la temporada (lista y encabezado del detalle) ─────────────────

/** Lo que el admin dice de las ventas de una temporada. */
export interface SeasonSalesSummary {
  /** false = todavía ninguna venta cobrada usó alguna de sus promociones. */
  hasSales: boolean;
  /** "6,758 ventas" · "1 venta" · "Sin ventas". */
  count: string;
  /** Total cobrado de esas ventas, un texto por moneda. Vacío sin ventas o con un API anterior. */
  sold: string[];
  /** Descuento que otorgaron las promociones, un texto por moneda. */
  discount: string[];
  /** Qué cuenta cada cifra (texto de ayuda al pasar el cursor). */
  soldHint: string;
  discountHint: string;
}

/**
 * Cifras de una temporada: cuántas ventas y pedidos ya cobrados usaron alguna de sus promociones,
 * cuánto se cobró por esos tickets (completos) y cuánto descuento dieron las promociones. El
 * descuento NO es venta: por eso cada cifra lleva su nombre (19-nov-2026: la lista mostraba solo
 * el descuento bajo "Ventas" y se leía como lo vendido). Por moneda: no se suman pesos con dólares.
 */
export function seasonSalesSummary(
  s: Pick<PromoSeason, 'usageCount' | 'discountTotal' | 'salesAmounts' | 'discountAmounts'>,
): SeasonSalesSummary {
  const sales = Math.max(0, Math.floor(Number(s.usageCount) || 0));
  const texts = (amounts: SeasonSalesAmount[] | undefined) =>
    (amounts ?? []).filter((a) => a.amount > 0).map((a) => formatSalesAmount(a.amount, a.currency));
  // Un API anterior solo manda el descuento como una suma, sin decir la moneda.
  const discount = s.discountAmounts
    ? texts(s.discountAmounts)
    : s.discountTotal > 0
      ? [formatMoney(s.discountTotal)]
      : [];
  return {
    hasSales: sales > 0,
    count: sales === 0 ? 'Sin ventas' : `${sales.toLocaleString('es-MX')} venta${sales === 1 ? '' : 's'}`,
    sold: sales === 0 ? [] : texts(s.salesAmounts),
    discount: sales === 0 ? [] : discount,
    soldHint:
      'Total cobrado (el ticket completo, con impuestos) de las ventas y pedidos que usaron alguna ' +
      'promoción de la temporada. No cuenta ventas canceladas ni pedidos sin pagar.',
    discountHint:
      'Lo que las promociones dejaron de cobrar en esas ventas: las piezas gratis a su precio y las ' +
      'rebajas. No es venta.',
  };
}

// ── Inicio del panel del distribuidor: tarjeta de la temporada vigente ──────────────────────

/** Lo que la tarjeta dice de una promoción que corre hoy. */
export interface SeasonHighlight {
  id: string;
  typeLabel: string;
  name: string;
  /** true = solo vale en punto de venta (sucursales y Call Center), no en la tienda en línea. */
  storeOnly: boolean;
}

/**
 * Promociones que la tarjeta de temporada lista bajo "Hoy" (las que el API manda son las que
 * corren ahora): primero las que se pueden comprar en la tienda, que es a donde lleva la
 * tarjeta, y después las que solo valen en sucursal. Hasta `max`; `more` = cuántas no caben.
 */
export function seasonHighlights(
  season: Pick<PromoSeason, 'promotions'>,
  max = 3,
): { items: SeasonHighlight[]; more: number } {
  const all = (season.promotions ?? []).map<SeasonHighlight>((p) => ({
    id: p.id,
    typeLabel: p.typeLabel,
    name: p.name,
    storeOnly: !isOnlinePromotion(p),
  }));
  // sort estable: conserva el orden del API dentro de cada grupo.
  const ordered = [...all].sort((a, b) => Number(a.storeOnly) - Number(b.storeOnly));
  const limit = Math.max(0, Math.floor(max));
  return { items: ordered.slice(0, limit), more: Math.max(0, ordered.length - limit) };
}

/** Proporción con la que se reserva el espacio del arte antes de que cargue (3:2, el formato pedido a Marketing). */
export const DEFAULT_ART_RATIO = 3 / 2;
const MIN_ART_RATIO = 3 / 4;
const MAX_ART_RATIO = 2;

/**
 * Proporción (ancho / alto) con la que se pinta el arte de la temporada para que se vea COMPLETO,
 * sin recortar: la de la imagen misma, acotada para que un archivo muy alto o muy ancho no
 * deforme la tarjeta. Medidas inválidas ⇒ la proporción por omisión.
 */
export function artAspectRatio(width: number, height: number): number {
  if (!(width > 0) || !(height > 0) || !Number.isFinite(width / height)) return DEFAULT_ART_RATIO;
  return Math.min(MAX_ART_RATIO, Math.max(MIN_ART_RATIO, width / height));
}

// ── Catálogo de la tienda: insignia y filtro de los productos en promoción ────────────────────

/** Mecánica "lleva N, paga M" de una promoción (3x2 = lleva 3, paga 2, 1 gratis). */
export interface SeasonalNxm {
  buy: number;
  pay: number;
  /** Piezas gratis por cada grupo completo (`buy - pay`). */
  free: number;
  /** true = el grupo se arma con piezas del MISMO producto; false = con cualquiera de la promoción. */
  sameProductOnly: boolean;
}

/**
 * La mecánica "lleva N, paga M" de una promoción, con las mismas guardas que el motor del
 * servidor (N ≥ 2, 1 ≤ M < N). `null` si la promoción es de otro tipo o su configuración no sirve.
 */
export function nxmOffer(promotion: { type?: SeasonalPromoType; config?: unknown }): SeasonalNxm | null {
  if (promotion.type !== 'nxm') return null;
  const cfg = (promotion.config && typeof promotion.config === 'object' ? promotion.config : {}) as Record<string, unknown>;
  const buy = Math.floor(Number(cfg.buy));
  const pay = Math.floor(Number(cfg.pay));
  if (!Number.isFinite(buy) || !Number.isFinite(pay) || buy <= 1 || pay < 1 || pay >= buy) return null;
  return { buy, pay, free: buy - pay, sameProductOnly: !!cfg.sameProductOnly };
}

/** Cómo va una cantidad de piezas frente a un "lleva N, paga M". */
export interface NxmProgress {
  /** Piezas que esa cantidad ya se lleva gratis. */
  freeNow: number;
  /** Piezas que faltan para cerrar el siguiente grupo (0 = la cantidad cierra grupos exactos). */
  missing: number;
  /** Piezas gratis que da cerrar ese grupo. */
  freeNext: number;
  /** Cantidad con la que se cierra el siguiente grupo. */
  targetQuantity: number;
}

/**
 * Con `quantity` piezas: cuántas salen gratis y cuántas faltan para la siguiente gratis. Misma
 * cuenta que el motor del servidor: cada `buy` piezas completas dan `free` gratis.
 * 3x2 → 1 pieza: faltan 2 · 2 piezas: falta 1 · 3 piezas: 1 gratis y no falta nada.
 */
export function nxmProgress(quantity: number, offer: SeasonalNxm): NxmProgress {
  const units = Number.isFinite(quantity) ? Math.max(0, Math.floor(quantity)) : 0;
  const leftover = units % offer.buy;
  const missing = leftover === 0 ? 0 : offer.buy - leftover;
  return {
    freeNow: Math.floor(units / offer.buy) * offer.free,
    missing,
    freeNext: offer.free,
    targetQuantity: units + missing,
  };
}

/** Lo que la tarjeta de un producto dice de la promoción de temporada en la que está hoy. */
export interface SeasonalProductBadge {
  promotionId: string;
  /** "3x2", "6x5", "Precio especial"… (texto del API). */
  label: string;
  /** Nombre de la promoción ("3x2 Buen Fin sábado 14"). */
  name: string;
  seasonName: string;
  /** true = solo vale en punto de venta: la tienda la anuncia, el carrito en línea no la aplica. */
  storeOnly: boolean;
  /** Mecánica "lleva N, paga M" si la promoción es de ese tipo; `null` en las demás. */
  nxm: SeasonalNxm | null;
  /** Tope de veces por compra (en un NxM, grupos); `null` = sin tope. */
  maxPerSale: number | null;
  /** Condiciones de la promoción tal como las capturó Marketing (vigencia, letra chica). */
  description: string | null;
  /**
   * Grupo de productos con los que ESTE se combina en la promoción (sabores del mismo producto):
   * sus piezas cuentan juntas. Sin grupo, el producto cuenta solo: no viene la llave.
   */
  group?: SeasonalProductGroup;
}

/** Grupo de un producto dentro de un "lleva N, paga M", con los nombres para explicarlo. */
export interface SeasonalProductGroup {
  name: string;
  /** Productos del grupo que hoy están en la promoción (incluye al propio producto). */
  productIds: string[];
}

/**
 * Insignia de cada producto que HOY está en una promoción de temporada (las temporadas que
 * manda el API son las que corren ahora; cada promoción trae sus productos). Solo cuentan los
 * productos que se COMPRAN para entrar (rol "elegible"): el regalo de una promoción no lleva
 * insignia. Si un producto está en varias, gana la que se puede comprar en la tienda y, entre
 * iguales, la primera (el API las manda en el orden en que el motor las aplica).
 */
export function seasonalProductBadges(
  seasons: readonly Pick<PromoSeason, 'name' | 'promotions'>[] | null | undefined,
): Map<string, SeasonalProductBadge> {
  const badges = new Map<string, SeasonalProductBadge>();
  for (const season of seasons ?? []) {
    for (const promotion of season.promotions ?? []) {
      const storeOnly = !isOnlinePromotion(promotion);
      // Grupos de la promoción, solo con los productos que hoy participan.
      const eligibleIds = new Set(
        (promotion.products ?? []).filter((x) => x.role === 'eligible' && x.productId).map((x) => x.productId),
      );
      const groups = nxmGroupsOf(promotion)
        .map((g) => ({ name: g.name, productIds: g.productIds.filter((id) => eligibleIds.has(id)) }))
        .filter((g) => g.productIds.length > 1);
      for (const product of promotion.products ?? []) {
        if (product.role !== 'eligible' || !product.productId) continue;
        const current = badges.get(product.productId);
        if (current && !(current.storeOnly && !storeOnly)) continue;
        const group = groups.find((g) => g.productIds.includes(product.productId));
        badges.set(product.productId, {
          promotionId: promotion.id,
          label: promotion.typeLabel,
          name: promotion.name,
          seasonName: season.name,
          storeOnly,
          nxm: nxmOffer(promotion),
          maxPerSale:
            typeof promotion.maxPerSale === 'number' && promotion.maxPerSale > 0 ? Math.floor(promotion.maxPerSale) : null,
          description: promotion.description?.trim() || null,
          ...(group ? { group } : {}),
        });
      }
    }
  }
  return badges;
}

/**
 * Nombre con el que el catálogo ofrece el filtro de temporada: el de la temporada cuando
 * corre una sola ("Buen Fin 2026"); con varias a la vez, `null` (texto genérico).
 */
export function seasonalFilterName(seasons: readonly Pick<PromoSeason, 'name'>[] | null | undefined): string | null {
  const names = [...new Set((seasons ?? []).map((s) => s.name.trim()).filter(Boolean))];
  return names.length === 1 ? names[0] : null;
}

/** ¿Alguna promoción de las que corren ahora se puede comprar en la tienda en línea? */
export function hasOnlinePromotion(season: Pick<PromoSeason, 'promotions'>): boolean {
  return (season.promotions ?? []).some((p) => isOnlinePromotion(p));
}
