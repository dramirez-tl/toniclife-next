// lib/health/results.ts — Cómo se leen los resultados de la Evaluación de salud en pantalla.
//
// El API manda una lista de recomendaciones: las 3 opciones (`tier: 'top'`), cada una de un
// producto DISTINTO, y «también te puede interesar» (`tier: 'also'`). Cada recomendación trae
// los sabores del mismo producto (`variants`); la persona elige el sabor en la tarjeta.
// Funciones puras: la pantalla solo pinta lo que sale de aquí.

import type { HealthVariant, ProductRecommendation, QuizResult } from '@/types/quiz';

export const HEALTH_TOP_COUNT = 3;
export const HEALTH_ALSO_MAX = 3;

export interface HealthPick {
  /** Identidad del producto sin sabor (grupo). */
  key: string;
  /** Nombre a mostrar: el del grupo (sin sabor) o el del producto. */
  title: string;
  reason: string;
  categoryName?: string;
  source?: 'ai' | 'fallback';
  /** Sabores disponibles; siempre al menos el producto recomendado. */
  variants: HealthVariant[];
  /** El sabor que eligió el motor (el que se muestra de entrada). */
  defaultProductId: string;
}

function ownVariant(rec: ProductRecommendation): HealthVariant {
  return {
    productId: rec.productId,
    productSlug: rec.productSlug,
    productName: rec.productName,
    variantLabel: rec.variantLabel,
    productImage: rec.productImage,
    price: Number(rec.price),
    currencyCode: rec.currencyCode || 'MXN',
    canBuy: rec.canBuy === true,
  };
}

export function toPick(rec: ProductRecommendation): HealthPick {
  const listed = (rec.variants ?? []).filter((v) => v && v.productId);
  // El producto recomendado siempre está entre sus sabores, aunque el API no lo repita.
  const variants = listed.some((v) => v.productId === rec.productId) ? listed : [ownVariant(rec), ...listed];
  return {
    key: rec.groupKey || rec.productId,
    title: (rec.groupName || rec.productName || '').trim(),
    reason: (rec.reason || '').trim(),
    categoryName: rec.categoryName,
    source: rec.source,
    variants: variants.map((v) => ({ ...v, price: Number(v.price), canBuy: v.canBuy === true })),
    defaultProductId: rec.productId,
  };
}

/**
 * Las 3 opciones y los «también». Nunca dos tarjetas del mismo producto: si el API repitiera
 * un grupo, la segunda se descarta (el arreglo de «tres sabores iguales» también se cuida aquí).
 */
export function splitPicks(recommendations: ProductRecommendation[] | undefined): {
  top: HealthPick[];
  also: HealthPick[];
} {
  const recs = recommendations ?? [];
  const tiered = recs.some((r) => r.tier === 'top' || r.tier === 'also');
  const seen = new Set<string>();
  const top: HealthPick[] = [];
  const also: HealthPick[] = [];
  recs.forEach((rec, index) => {
    const pick = toPick(rec);
    if (seen.has(pick.key)) return;
    const isTop = tiered ? rec.tier === 'top' : index < HEALTH_TOP_COUNT;
    if (isTop && top.length < HEALTH_TOP_COUNT) {
      seen.add(pick.key);
      top.push(pick);
    } else if (also.length < HEALTH_ALSO_MAX) {
      seen.add(pick.key);
      also.push(pick);
    }
  });
  return { top, also };
}

/** El sabor elegido en la tarjeta (o el que propuso el motor). */
export function selectedVariant(pick: HealthPick, selectedProductId?: string | null): HealthVariant {
  return (
    pick.variants.find((v) => v.productId === selectedProductId) ??
    pick.variants.find((v) => v.productId === pick.defaultProductId) ??
    pick.variants[0]
  );
}

/** Texto de un producto para la lista que se comparte: «24 Shake (Vainilla)». */
export function pickLine(pick: HealthPick, variant: HealthVariant): string {
  const label = (variant.variantLabel || '').trim();
  if (pick.variants.length > 1 && label && !pick.title.toLowerCase().includes(label.toLowerCase())) {
    return `${pick.title} (${label})`;
  }
  return pick.variants.length > 1 ? pick.title : variant.productName || pick.title;
}

/**
 * «Modo recomendación»: quien mira no puede comprar NINGUNA de las opciones (la venta al
 * público sigue apagada). Se muestran con su precio y «Pídelos con tu distribuidor».
 */
export function isRecommendationMode(picks: HealthPick[], selection: Record<string, string | undefined>): boolean {
  return picks.length > 0 && picks.every((pick) => !selectedVariant(pick, selection[pick.key]).canBuy);
}

/** El análisis sigue corriendo: la pantalla espera en «Analizando». */
export function isAnalyzing(result: Pick<QuizResult, 'analysisStatus'> | null | undefined): boolean {
  return result?.analysisStatus === 'analyzing';
}

/** Número para `wa.me` no hay (no se expone el teléfono del distribuidor): se abre el selector de contacto. */
export function whatsappShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
