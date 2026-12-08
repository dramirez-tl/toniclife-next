'use client';

// useDistributorCountry — el país del distribuidor para su ficha (encabezado y
// «Información Personal»).
//
// Sistemas (Diego, 8-dic-2026): «aquí no veo de qué país es». La ficha recibía
// `countryId` (customers.country_id) y no lo mostraba en ningún lado; el país solo
// se veía al entrar a «Editar». El nombre sale del catálogo de países activos, el
// mismo que usa la tarjeta «País» de Editar Distribuidor.

import { useActiveCountries } from '@/hooks/useConfig';
import type { Country } from '@/types/config';

/** «México · MXN» (la moneda del país, si el catálogo la trae). */
export function countryLabel(country: Pick<Country, 'name' | 'currencyCode'>): string {
  return country.currencyCode ? `${country.name} · ${country.currencyCode}` : country.name;
}

/**
 * Texto del país para la ficha: su nombre con moneda; «Sin país asignado» si la
 * cuenta no tiene; «…» mientras carga el catálogo; y «No disponible» si su país no
 * está en el catálogo de activos (o el catálogo no se pudo leer).
 */
export function countryText(
  countryId: string | null | undefined,
  countries: readonly Pick<Country, 'id' | 'name' | 'currencyCode'>[] | undefined,
  loading: boolean,
): string {
  if (!countryId) return 'Sin país asignado';
  const country = (countries ?? []).find((c) => c.id === countryId);
  if (country) return countryLabel(country);
  return loading ? '…' : 'No disponible';
}

export function useDistributorCountry(countryId: string | null | undefined): {
  /** País encontrado en el catálogo; null si no tiene, no está o aún carga. */
  country: Country | null;
  /** Texto listo para mostrar (ver countryText). */
  text: string;
} {
  const { data, isLoading } = useActiveCountries();
  const countries = Array.isArray(data) ? data : undefined;
  const country = countryId ? (countries ?? []).find((c) => c.id === countryId) ?? null : null;
  return { country, text: countryText(countryId, countries, isLoading) };
}
