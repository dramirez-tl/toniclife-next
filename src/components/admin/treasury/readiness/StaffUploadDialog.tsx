'use client';

// StaffUploadDialog — Tesorería sube un documento a nombre del distribuidor (Sistemas, 29-nov-2026:
// "a veces los tienen porque andan en el chat con el distribuidor y les piden de favor actualizarlos
// desde esta parte"). Mismo archivo que subiría él: foto (se reduce sola) o PDF, hasta 10 MB.
// Queda como versión nueva PENDIENTE de validar; en la bitácora queda quién lo subió.

import { useState } from 'react';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { FileUpload } from '@/components/ui/FileUpload';
import { useUploadReadinessDocument } from '@/hooks/useTreasuryReadiness';
import { prepareUploadFile } from '@/lib/files/prepare-upload';
import type { PaymentDocumentKey } from '@/types/treasury-readiness';
import { treasuryErrorMessage } from '../treasury-error';
import { DOCUMENT_LONG_LABELS } from './readiness-labels';

/** El mismo tope que valida el servidor. */
const MAX_MB = 10;

interface StaffUploadDialogProps {
  customerId: string;
  /** "#1700001 · Nombre" para que quede claro de quién es el documento. */
  customerLabel: string;
  document: PaymentDocumentKey;
  /** Ya hay uno subido: este lo sustituye (el anterior se conserva en el historial). */
  replacing: boolean;
  onClose: () => void;
  onUploaded: (document: PaymentDocumentKey) => void;
}

export function StaffUploadDialog({
  customerId,
  customerLabel,
  document,
  replacing,
  onClose,
  onUploaded,
}: StaffUploadDialogProps) {
  const upload = useUploadReadinessDocument();
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const name = DOCUMENT_LONG_LABELS[document];

  const submit = async () => {
    if (!file || upload.isPending) return;
    setProgress(0);
    try {
      await upload.mutateAsync({ customerId, document, file, onProgress: setProgress });
      toast.success(`${name}: documento subido. Queda pendiente de validar.`);
      onUploaded(document);
    } catch (err) {
      toast.error(treasuryErrorMessage(err, 'No se pudo subir el documento'));
    } finally {
      setProgress(null);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !upload.isPending && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogTitle>
          {replacing ? 'Subir otro: ' : 'Subir: '}
          {name}
        </DialogTitle>
        <DialogDescription>
          {customerLabel}. Súbelo solo si el distribuidor te lo mandó. Queda como pendiente de validar y en la bitácora
          queda que lo subiste tú.
          {replacing ? ' El archivo anterior se conserva en el historial.' : ''}
        </DialogDescription>

        <FileUpload
          label={name}
          name={`staff-upload-${document}`}
          onChange={setFile}
          inputAccept="image/*,application/pdf"
          prepare={prepareUploadFile}
          maxSizeMB={MAX_MB}
          progress={progress}
          disabled={upload.isPending}
          hideStatus
        />
        <p className="text-xs text-muted-foreground">
          Foto (JPG o PNG) o PDF, hasta {MAX_MB} MB. Que se lea completo y sin recortes; una foto pesada se reduce sola.
        </p>

        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={upload.isPending}>
            Cancelar
          </Button>
          <Button type="button" onClick={() => void submit()} disabled={!file || upload.isPending}>
            {upload.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden />}
            {upload.isPending ? 'Subiendo…' : 'Subir documento'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default StaffUploadDialog;
