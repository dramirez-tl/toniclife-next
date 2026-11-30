// usePayrollReceiver.ts - Datos del recibo de nómina de un distribuidor
// (consultar y completar desde Tesorería).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { payrollReceiverService } from '@/services/payroll-receiver.service';
import type { PayrollReceiverInput, ReceiverContactInput } from '@/types/payroll-receiver';

export const payrollReceiverKeys = {
  all: ['payroll-receiver'] as const,
  detail: (customerId: string) => [...payrollReceiverKeys.all, customerId] as const,
};

export function usePayrollReceiver(customerId: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: payrollReceiverKeys.detail(customerId ?? ''),
    queryFn: () => payrollReceiverService.get(customerId!),
    enabled: !!customerId && enabled,
    // Datos fiscales: siempre lo último, nunca lo que quedó en memoria.
    staleTime: 0,
    gcTime: 0,
  });
}

/**
 * Guardar. Refresca lo que depende de esos datos: el reporte de bonos (la
 * columna "Comprobante" deja de decir "Faltan datos"), los recibos de comisiones
 * y los del bono CEDEA (Tesorería › CEDEAS).
 */
export function useUpdatePayrollReceiver() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ customerId, input }: { customerId: string; input: PayrollReceiverInput }) =>
      payrollReceiverService.update(customerId, input),
    onSuccess: (data, { customerId }) => {
      queryClient.setQueryData(payrollReceiverKeys.detail(customerId), data);
      void queryClient.invalidateQueries({ queryKey: ['reports', 'kit-bonuses'] });
      void queryClient.invalidateQueries({ queryKey: ['commission-receipts'] });
      void queryClient.invalidateQueries({ queryKey: ['cedea', 'receipts'] });
    },
  });
}

/**
 * Guardar el correo, el teléfono y la lada. Refresca también la revisión de «Régimen y documentos»
 * (que enseña el correo y el teléfono) y la ficha del distribuidor.
 */
export function useUpdateReceiverContact() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ customerId, input }: { customerId: string; input: ReceiverContactInput }) =>
      payrollReceiverService.updateContact(customerId, input),
    onSuccess: (data, { customerId }) => {
      queryClient.setQueryData(payrollReceiverKeys.detail(customerId), data);
      void queryClient.invalidateQueries({ queryKey: ['treasury-readiness', 'detail', customerId] });
      void queryClient.invalidateQueries({ queryKey: ['customer', customerId] });
    },
  });
}
