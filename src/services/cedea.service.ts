// cedea.service.ts - "Mi CEDEA" (mig 180) y Tesorería › CEDEAS (2-nov-2026).
// GET /reports/cedea/earnings (alcance por sucursal: dueños de CEDEA y CEDEAS
// Supervisor solo reciben sus sucursales), GET /reports/cedea/payouts (Tesorería:
// todas las CEDEAS con contrato y factura estimada), export CSV y PUT del
// contrato (dueño = el "ID" del CEDEA, porcentaje, régimen). Periodo =
// commission_periods (por id o número), nunca mes calendario.
// Desde el 30-nov-2026 también el pago y el recibo de nómina del bono CEDEA
// (/reports/cedea/receipts, mig 224): solo contratos ASIMILADOS en pesos.

import api from '@/lib/api';
import { saveBlob } from '@/lib/download';
import type {
  CedeaContract,
  CedeaEarningsQuery,
  CedeaEarningsResponse,
  CedeaPaymentInput,
  CedeaPaymentResult,
  CedeaReceiptStampResult,
  CedeaReceiptsList,
  UpsertCedeaContractInput,
} from '@/types/cedea';

function params(query: CedeaEarningsQuery): Record<string, string | number> {
  return {
    ...(query.periodNumber ? { periodNumber: query.periodNumber } : {}),
    ...(query.periodId ? { periodId: query.periodId } : {}),
    ...(query.branchId ? { branchId: query.branchId } : {}),
  };
}

export const cedeaService = {
  async getEarnings(query: CedeaEarningsQuery = {}): Promise<CedeaEarningsResponse> {
    const response = await api.get<CedeaEarningsResponse>('/reports/cedea/earnings', {
      params: params(query),
    });
    return response.data;
  },

  /** Tesorería › CEDEAS: todas las CEDEAS del periodo con contrato y factura estimada. */
  async getPayouts(query: CedeaEarningsQuery = {}): Promise<CedeaEarningsResponse> {
    const response = await api.get<CedeaEarningsResponse>('/reports/cedea/payouts', {
      params: params(query),
    });
    return response.data;
  },

  /** CSV del bono CEDEA del periodo (blob + nombre sugerido por el API). */
  async exportPayouts(
    query: CedeaEarningsQuery = {},
  ): Promise<{ blob: Blob; disposition: string | null }> {
    const res = await api.get<Blob>('/reports/cedea/payouts/export', {
      params: params(query),
      responseType: 'blob',
    });
    const disposition = (res.headers?.['content-disposition'] as string | undefined) ?? null;
    return { blob: res.data, disposition };
  },

  /** Captura o actualiza el contrato vigente de una sucursal CEDEA. */
  async upsertContract(branchId: string, input: UpsertCedeaContractInput): Promise<CedeaContract> {
    const response = await api.put<CedeaContract>(`/reports/cedea/contracts/${branchId}`, input);
    return response.data;
  },

  /** Pagos registrados del bono CEDEA en el periodo, con el estatus de su recibo. */
  async getReceipts(periodNumber: number): Promise<CedeaReceiptsList> {
    const response = await api.get<CedeaReceiptsList>('/reports/cedea/receipts', { params: { periodNumber } });
    return response.data;
  },

  /** Vista previa (sin `apply`) o registro del depósito del bono de una CEDEA. */
  async registerPayment(input: CedeaPaymentInput): Promise<CedeaPaymentResult> {
    const response = await api.post<CedeaPaymentResult>('/reports/cedea/receipts/payments', input);
    return response.data;
  },

  /** Revierte un pago registrado (solo sin recibo vigente). */
  async revertPayment(paymentId: string, reason: string): Promise<{ id: string; reverted: true }> {
    const response = await api.post<{ id: string; reverted: true }>(
      `/reports/cedea/receipts/payments/${paymentId}/revert`,
      { reason },
    );
    return response.data;
  },

  /** Timbra el recibo de nómina de un pago registrado. */
  async stampReceipt(paymentId: string, sendEmail = false): Promise<CedeaReceiptStampResult> {
    const response = await api.post<CedeaReceiptStampResult>('/reports/cedea/receipts/stamp', { paymentId, sendEmail });
    return response.data;
  },

  /** PDF o XML del recibo de nómina. */
  async downloadReceiptFile(invoiceId: string, ext: 'pdf' | 'xml', filename: string): Promise<void> {
    const response = await api.get(`/reports/cedea/receipts/${invoiceId}/${ext}`, { responseType: 'blob' });
    saveBlob(response.data as BlobPart, filename, ext === 'pdf' ? 'application/pdf' : 'application/xml');
  },
};

export default cedeaService;
