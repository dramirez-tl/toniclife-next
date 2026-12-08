// distributor-statement.service.ts - Estado de cuenta del distribuidor (Tesorería).
// Backend: /mlm/statements/*  (permiso commissions:validate).
// Etapa 1: consulta. Etapa 2: movimientos manuales. Etapa 3: recibo libre («timbrado libre»).
import api from '@/lib/api';
import { saveBlob } from '@/lib/download';
import type {
  CreateStatementEntryInput,
  DistributorStatement,
  DistributorStatementQuery,
  FreeReceiptInput,
  FreeReceiptIsrCalculation,
  FreeReceiptPreview,
  FreeReceiptStampResult,
  StatementFreeReceipt,
  StatementManualEntry,
} from '@/types/distributor-statement';

const base = (customerId: string) => `/mlm/statements/${encodeURIComponent(customerId)}`;
const receiptBase = (receiptId: string) => `/mlm/statements/free-receipts/${encodeURIComponent(receiptId)}`;

class DistributorStatementService {
  /**
   * Lo que el sistema tiene registrado del distribuidor: comisiones por periodo, bonos de
   * inscripción (en el rango `bonusFrom`–`bonusTo`; sin rango, el que decide el servidor) y
   * bono CEDEA, con sus pagos, comprobantes y totales por moneda; más los movimientos
   * manuales y los recibos libres de Tesorería.
   */
  async get(customerId: string, query: DistributorStatementQuery = {}): Promise<DistributorStatement> {
    const { data } = await api.get<DistributorStatement>(base(customerId), {
      params: {
        ...(query.bonusFrom ? { bonusFrom: query.bonusFrom } : {}),
        ...(query.bonusTo ? { bonusTo: query.bonusTo } : {}),
      },
    });
    return data;
  }

  // ── Etapa 2: movimientos manuales ─────────────────────────────────────────

  /** Backend: POST /mlm/statements/:customerId/entries */
  async createEntry(customerId: string, input: CreateStatementEntryInput): Promise<StatementManualEntry> {
    const { data } = await api.post<StatementManualEntry>(`${base(customerId)}/entries`, input);
    return data;
  }

  /** Backend: POST /mlm/statements/:customerId/entries/:entryId/revert */
  async revertEntry(customerId: string, entryId: string, reason: string): Promise<StatementManualEntry> {
    const { data } = await api.post<StatementManualEntry>(
      `${base(customerId)}/entries/${encodeURIComponent(entryId)}/revert`,
      { reason },
    );
    return data;
  }

  // ── Etapa 3: recibo libre ─────────────────────────────────────────────────

  /**
   * De dónde sale el ISR de la tarifa de asimilados para un subtotal (solo lectura).
   * Backend: GET /mlm/statements/free-receipts/isr-calculation?subtotal=
   */
  async freeReceiptIsrCalculation(subtotal: number): Promise<FreeReceiptIsrCalculation> {
    const { data } = await api.get<FreeReceiptIsrCalculation>('/mlm/statements/free-receipts/isr-calculation', {
      params: { subtotal },
    });
    return data;
  }

  /** Vista previa (no escribe). Backend: POST /mlm/statements/:customerId/free-receipts/preview */
  async previewFreeReceipt(customerId: string, input: FreeReceiptInput): Promise<FreeReceiptPreview> {
    const { data } = await api.post<FreeReceiptPreview>(`${base(customerId)}/free-receipts/preview`, input);
    return data;
  }

  /** Registra el recibo libre y marca lo que cubre. Backend: POST /mlm/statements/:customerId/free-receipts */
  async createFreeReceipt(customerId: string, input: FreeReceiptInput): Promise<StatementFreeReceipt> {
    const { data } = await api.post<StatementFreeReceipt>(`${base(customerId)}/free-receipts`, input);
    return data;
  }

  /** Timbra el recibo de nómina de un recibo libre ya registrado. */
  async stampFreeReceipt(receiptId: string, sendEmail: boolean): Promise<FreeReceiptStampResult> {
    const { data } = await api.post<FreeReceiptStampResult>(`${receiptBase(receiptId)}/stamp`, { sendEmail });
    return data;
  }

  /** Revierte un recibo libre sin recibo vigente: lo que cubría vuelve a como estaba. */
  async revertFreeReceipt(receiptId: string, reason: string): Promise<StatementFreeReceipt> {
    const { data } = await api.post<StatementFreeReceipt>(`${receiptBase(receiptId)}/revert`, { reason });
    return data;
  }

  /** Descarga el PDF o el XML del recibo timbrado. */
  async downloadFreeReceipt(receiptId: string, ext: 'pdf' | 'xml', filename: string): Promise<void> {
    const response = await api.get(`${receiptBase(receiptId)}/${ext}`, { responseType: 'blob' });
    saveBlob(response.data as BlobPart, filename, ext === 'pdf' ? 'application/pdf' : 'application/xml');
  }
}

export const distributorStatementService = new DistributorStatementService();
