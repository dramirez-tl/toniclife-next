// statement-errors.ts — cómo se le dice a Tesorería un error de escritura del estado de cuenta.
// Los dos códigos de «función apagada» (MIGRATION_PENDING, FREE_RECEIPTS_DISABLED) usan el texto de
// la pantalla; los demás, el mensaje del servidor. Un 422 del recibo libre trae además todos los
// motivos en `details.errors`.

import { statementWriteErrorText } from '@/lib/treasury/statement-movements';
import { treasuryErrorBody, treasuryErrorCode, treasuryErrorMessage } from '../treasury-error';

export function statementWriteError(err: unknown, fallback: string): string {
  return statementWriteErrorText(treasuryErrorCode(err), treasuryErrorMessage(err, fallback));
}

/** Motivos adicionales de un rechazo (422 del recibo libre): los mensajes de `details.errors`, sin repetir. */
export function statementErrorIssues(err: unknown): string[] {
  const details = treasuryErrorBody(err)?.details;
  const list =
    details && typeof details === 'object' && Array.isArray((details as { errors?: unknown }).errors)
      ? ((details as { errors: unknown[] }).errors as unknown[])
      : [];
  const messages = list
    .map((item) => (item && typeof item === 'object' ? String((item as { message?: unknown }).message ?? '').trim() : ''))
    .filter(Boolean);
  return Array.from(new Set(messages));
}
