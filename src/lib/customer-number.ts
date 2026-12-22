/**
 * Número de distribuidor tal como se captura en un filtro: solo dígitos.
 *
 * Todos los números de cliente son numéricos (el más largo tiene 7 dígitos, dic-2026); el tope deja
 * margen para que crezcan. Lo que se pega con espacios o texto alrededor («ID 134712 ») queda limpio.
 */
export const CUSTOMER_NUMBER_MAX_DIGITS = 10;

export function customerNumberDigits(raw: string | null | undefined): string {
  return (raw ?? '').replace(/\D/g, '').slice(0, CUSTOMER_NUMBER_MAX_DIGITS);
}
