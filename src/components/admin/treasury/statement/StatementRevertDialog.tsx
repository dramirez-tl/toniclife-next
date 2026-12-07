'use client';

// StatementRevertDialog — pide el motivo antes de revertir un movimiento manual o un recibo libre
// del estado de cuenta. El motivo es obligatorio (de 5 a 300 caracteres, como lo exige el servidor)
// y queda guardado con quién lo revirtió. Si el servidor rechaza, el diálogo se queda abierto con
// el mensaje.

import { useState, type ReactNode } from 'react';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { STATEMENT_REASON_MAX, revertReasonError } from '@/lib/treasury/statement-movements';

interface StatementRevertDialogProps {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  isPending: boolean;
  /** Mensaje del servidor cuando no se pudo revertir. */
  error: string | null;
  onClose: () => void;
  onConfirm: (reason: string) => void | Promise<void>;
}

export function StatementRevertDialog({
  open,
  title,
  description,
  confirmLabel = 'Revertir',
  isPending,
  error,
  onClose,
  onConfirm,
}: StatementRevertDialogProps) {
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const problem = revertReasonError(reason);

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setReason('');
          setTouched(false);
          onClose();
        }
      }}
      title={title}
      description={description}
      confirmLabel={confirmLabel}
      destructive
      isPending={isPending}
      // No se deshabilita: al confirmar sin motivo se marca el campo y se dice qué falta.
      onConfirm={() => {
        setTouched(true);
        if (problem) return;
        return onConfirm(reason.trim());
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="statement-revert-reason">¿Por qué se revierte?</Label>
        <Textarea
          id="statement-revert-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          onBlur={() => setTouched(true)}
          maxLength={STATEMENT_REASON_MAX}
          rows={3}
          disabled={isPending}
          placeholder="Ej. se capturó dos veces"
          aria-invalid={touched && !!problem}
        />
        {touched && problem ? <p className="text-xs text-destructive">{problem}</p> : null}
        {error ? (
          <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    </ConfirmDialog>
  );
}

export default StatementRevertDialog;
