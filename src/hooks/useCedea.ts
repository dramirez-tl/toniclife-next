// useCedea.ts - datos de "Mi CEDEA" (mig 180) y Tesorería › CEDEAS (2-nov-2026).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { cedeaService } from '@/services/cedea.service';
import { payrollReceiverKeys } from '@/hooks/usePayrollReceiver';
import type { CedeaEarningsQuery, CedeaPaymentInput, UpsertCedeaContractInput } from '@/types/cedea';

export const cedeaKeys = {
  all: ['cedea'] as const,
  earnings: (query: CedeaEarningsQuery) => [...cedeaKeys.all, 'earnings', query] as const,
  payouts: (query: CedeaEarningsQuery) => [...cedeaKeys.all, 'payouts', query] as const,
  receipts: (periodNumber: number) => [...cedeaKeys.all, 'receipts', periodNumber] as const,
};

/** Ventas, IVA, ventas netas, ganancia estimada y promociones del periodo (en curso o el pedido). */
export function useCedeaEarnings(query: CedeaEarningsQuery = {}) {
  return useQuery({
    queryKey: cedeaKeys.earnings(query),
    queryFn: () => cedeaService.getEarnings(query),
    staleTime: 60 * 1000,
  });
}

/** Tesorería › CEDEAS: bono por CEDEA del periodo (contrato + factura estimada). */
export function useCedeaPayouts(query: CedeaEarningsQuery = {}, enabled = true) {
  return useQuery({
    queryKey: cedeaKeys.payouts(query),
    queryFn: () => cedeaService.getPayouts(query),
    enabled,
    staleTime: 60 * 1000,
  });
}

/** Captura/actualiza el contrato CEDEA de una sucursal e invalida Mi CEDEA y CEDEAS. */
export function useUpsertCedeaContract() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ branchId, input }: { branchId: string; input: UpsertCedeaContractInput }) =>
      cedeaService.upsertContract(branchId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: cedeaKeys.all });
    },
  });
}

/** Pagos registrados del bono CEDEA en el periodo y el estatus de su recibo de nómina. */
export function useCedeaReceipts(periodNumber: number | null | undefined, enabled = true) {
  return useQuery({
    queryKey: cedeaKeys.receipts(periodNumber ?? 0),
    queryFn: () => cedeaService.getReceipts(periodNumber as number),
    enabled: enabled && !!periodNumber,
    staleTime: 30 * 1000,
  });
}

/** Vista previa del depósito (ISR y neto): no escribe nada, no invalida nada. */
export function usePreviewCedeaPayment() {
  return useMutation({
    mutationFn: (input: Omit<CedeaPaymentInput, 'apply'>) => cedeaService.registerPayment({ ...input, apply: false }),
  });
}

/** Registra el depósito del bono de una CEDEA. */
export function useRegisterCedeaPayment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Omit<CedeaPaymentInput, 'apply'>) => cedeaService.registerPayment({ ...input, apply: true }),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: cedeaKeys.receipts(result.period.periodNumber) });
    },
  });
}

/** Revierte un pago registrado (solo sin recibo vigente). */
export function useRevertCedeaPayment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ paymentId, reason }: { paymentId: string; reason: string }) =>
      cedeaService.revertPayment(paymentId, reason),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [...cedeaKeys.all, 'receipts'] });
    },
  });
}

/**
 * Timbra el recibo de un pago. Timbrado o rechazado, la lista cambia (folio o
 * motivo del rechazo), y el panel de datos del dueño vuelve a pedir lo suyo.
 */
export function useStampCedeaReceipt() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ paymentId, sendEmail }: { paymentId: string; sendEmail?: boolean }) =>
      cedeaService.stampReceipt(paymentId, sendEmail === true),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: [...cedeaKeys.all, 'receipts'] });
      void queryClient.invalidateQueries({ queryKey: payrollReceiverKeys.all });
    },
  });
}
