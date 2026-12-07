// useDistributorStatement.ts - Estado de cuenta del distribuidor (ficha del admin ›
// pestaña Estado de cuenta). Solo consulta: una llamada por distribuidor y rango de bonos.
import { useQuery } from '@tanstack/react-query';
import { distributorStatementService } from '@/services/distributor-statement.service';
import type { DistributorStatementQuery } from '@/types/distributor-statement';

export const distributorStatementKeys = {
  all: ['distributor-statement'] as const,
  customer: (customerId: string) => [...distributorStatementKeys.all, customerId] as const,
  detail: (customerId: string, query: DistributorStatementQuery) =>
    [...distributorStatementKeys.customer(customerId), query.bonusFrom ?? null, query.bonusTo ?? null] as const,
};

/**
 * `enabled` lo decide quien lo usa: la pestaña solo lo enciende cuando está abierta y la
 * sesión tiene el permiso de Tesorería (así no se pide nada para quien no la ve).
 */
export function useDistributorStatement(customerId: string | undefined, query: DistributorStatementQuery = {}, enabled = true) {
  return useQuery({
    queryKey: distributorStatementKeys.detail(customerId ?? '', query),
    queryFn: () => distributorStatementService.get(customerId!, query),
    enabled: enabled && !!customerId,
    staleTime: 30 * 1000,
    gcTime: 5 * 60 * 1000,
    retry: false,
  });
}
