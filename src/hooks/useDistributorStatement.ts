// useDistributorStatement.ts - Estado de cuenta del distribuidor (ficha del admin ›
// pestaña Estado de cuenta). Consulta: una llamada por distribuidor y rango de bonos.
// Escrituras (etapas 2 y 3): movimientos manuales y recibos libres; todas vuelven a
// pedir el estado de cuenta de ese distribuidor.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { distributorStatementService } from '@/services/distributor-statement.service';
import type {
  CreateStatementEntryInput,
  DistributorStatementQuery,
  FreeReceiptInput,
} from '@/types/distributor-statement';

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

/** Tras cualquier escritura se vuelve a pedir el estado de cuenta del distribuidor (totales incluidos). */
function useStatementRefresh(customerId: string) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: distributorStatementKeys.customer(customerId) });
}

// ── Etapa 2: movimientos manuales ───────────────────────────────────────────

export function useCreateStatementEntry(customerId: string) {
  const refresh = useStatementRefresh(customerId);
  return useMutation({
    mutationFn: (input: CreateStatementEntryInput) => distributorStatementService.createEntry(customerId, input),
    onSuccess: () => refresh(),
  });
}

export function useRevertStatementEntry(customerId: string) {
  const refresh = useStatementRefresh(customerId);
  return useMutation({
    mutationFn: ({ entryId, reason }: { entryId: string; reason: string }) =>
      distributorStatementService.revertEntry(customerId, entryId, reason),
    onSuccess: () => refresh(),
  });
}

// ── Etapa 3: recibo libre ───────────────────────────────────────────────────

/**
 * Cómo sale el ISR de la tarifa para un subtotal: se muestra mientras se captura el recibo libre.
 * La tarifa no cambia entre capturas, así que cada importe se guarda un buen rato.
 */
export function useFreeReceiptIsrCalculation(subtotal: number | null) {
  return useQuery({
    queryKey: [...distributorStatementKeys.all, 'isr-calculation', subtotal] as const,
    queryFn: () => distributorStatementService.freeReceiptIsrCalculation(subtotal!),
    enabled: subtotal !== null && subtotal > 0,
    staleTime: 10 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    retry: false,
  });
}

/** Vista previa: no escribe, así que no refresca nada. */
export function usePreviewFreeReceipt(customerId: string) {
  return useMutation({
    mutationFn: (input: FreeReceiptInput) => distributorStatementService.previewFreeReceipt(customerId, input),
  });
}

export function useCreateFreeReceipt(customerId: string) {
  const refresh = useStatementRefresh(customerId);
  return useMutation({
    mutationFn: (input: FreeReceiptInput) => distributorStatementService.createFreeReceipt(customerId, input),
    onSuccess: () => refresh(),
  });
}

export function useStampFreeReceipt(customerId: string) {
  const refresh = useStatementRefresh(customerId);
  return useMutation({
    mutationFn: ({ receiptId, sendEmail }: { receiptId: string; sendEmail: boolean }) =>
      distributorStatementService.stampFreeReceipt(receiptId, sendEmail),
    // También al fallar: un rechazo del SAT deja el recibo «rechazado» y hay que verlo.
    onSettled: () => refresh(),
  });
}

export function useRevertFreeReceipt(customerId: string) {
  const refresh = useStatementRefresh(customerId);
  return useMutation({
    mutationFn: ({ receiptId, reason }: { receiptId: string; reason: string }) =>
      distributorStatementService.revertFreeReceipt(receiptId, reason),
    onSuccess: () => refresh(),
  });
}
