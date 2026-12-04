// commission-receipts.service.ts - Pagos de comisiones registrados fuera de los
// lotes de dispersión y su recibo de nómina.
// Backend: /billing/commission-receipts (permiso commissions:validate).
import api from '@/lib/api';
import { saveBlob } from '@/lib/download';
import type {
  CommissionPaymentItem,
  CommissionPaymentsImportResult,
  CommissionPaymentsResult,
  CommissionReceiptStampResult,
  CommissionReceiptsList,
  ImportCommissionPaymentsPayload,
} from '@/types/commission-receipts';

class CommissionReceiptsService {
  /** Comisiones ASIMILADOS del periodo con su pago registrado y su recibo. */
  async list(periodNumber: number): Promise<CommissionReceiptsList> {
    const { data } = await api.get<CommissionReceiptsList>('/billing/commission-receipts', {
      params: { periodNumber },
    });
    return data;
  }

  /** Emite el recibo de nómina de UN pago registrado. El PDF solo se manda por correo con sendEmail. */
  async stamp(paymentId: string, sendEmail = false): Promise<CommissionReceiptStampResult> {
    const { data } = await api.post<CommissionReceiptStampResult>('/billing/commission-receipts/stamp', {
      paymentId,
      ...(sendEmail ? { sendEmail: true } : {}),
    });
    return data;
  }

  /**
   * Registra depósitos ya hechos (uno o varios). Sin `apply` solo devuelve qué
   * pasaría con cada renglón. Los importes los pone el servidor (los calculados).
   */
  async registerPayments(
    periodNumber: number,
    items: CommissionPaymentItem[],
    options: { apply?: boolean; reference?: string } = {},
  ): Promise<CommissionPaymentsResult> {
    const { data } = await api.post<CommissionPaymentsResult>('/billing/commission-receipts/payments', {
      periodNumber,
      items,
      ...(options.apply ? { apply: true } : {}),
      ...(options.reference ? { reference: options.reference } : {}),
    });
    return data;
  }

  /** Carga masiva desde el Excel de Tesorería: vista previa o, con `apply`, registro. */
  async importPayments(payload: ImportCommissionPaymentsPayload): Promise<CommissionPaymentsImportResult> {
    const form = new FormData();
    form.append('file', payload.file);
    form.append('periodNumber', String(payload.periodNumber));
    if (payload.sheet) form.append('sheet', payload.sheet);
    if (payload.paidAt) form.append('paidAt', payload.paidAt);
    if (payload.reference) form.append('reference', payload.reference);
    if (payload.apply) {
      form.append('apply', 'true');
      if (typeof payload.expectedOk === 'number') form.append('expectedOk', String(payload.expectedOk));
    }
    const { data } = await api.post<CommissionPaymentsImportResult>('/billing/commission-receipts/payments/import', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data;
  }

  /** Quita un pago registrado por error (solo sin recibo vigente y sin haber pasado a «Pagada»). */
  async revertPayment(paymentId: string, reason: string): Promise<{ id: string; reverted: true }> {
    const { data } = await api.post<{ id: string; reverted: true }>(`/billing/commission-receipts/payments/${paymentId}/revert`, { reason });
    return data;
  }

  /**
   * Excel con los pagos registrados del periodo y el folio fiscal de cada recibo timbrado
   * (hoja RECIBOS TIMBRADOS; los que siguen sin recibo van en la hoja SIN RECIBO).
   */
  async exportReceipts(periodNumber: number, filename: string): Promise<void> {
    const response = await api.get('/billing/commission-receipts/export', { params: { periodNumber }, responseType: 'blob' });
    saveBlob(response.data as BlobPart, filename, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  }

  async download(invoiceId: string, ext: 'pdf' | 'xml', filename: string): Promise<void> {
    const response = await api.get(`/billing/commission-receipts/${invoiceId}/${ext}`, { responseType: 'blob' });
    saveBlob(response.data as BlobPart, filename, ext === 'pdf' ? 'application/pdf' : 'application/xml');
  }
}

export const commissionReceiptsService = new CommissionReceiptsService();
