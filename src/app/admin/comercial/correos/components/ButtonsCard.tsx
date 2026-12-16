'use client';

import { useRef, useState } from 'react';
import { ArrowDownTrayIcon, LinkIcon, TrashIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiErrorMessage } from '@/lib/api-error';
import { FILE_ACCEPT, MAX_BUTTONS, buttonFile, fileSizeLabel } from '@/lib/email-campaign';
import { emailCampaignsService } from '@/services/emailCampaigns.service';
import type { EmailCampaignButton } from '@/types/emailCampaign';

export function ButtonsCard({
  campaignId,
  buttons,
  onChange,
}: {
  campaignId: string;
  buttons: EmailCampaignButton[];
  /** Con función: una subida puede terminar después de otros cambios. */
  onChange: (change: (buttons: EmailCampaignButton[]) => EmailCampaignButton[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  /** Botón al que se le cambia el archivo; null = botón nuevo. */
  const replacing = useRef<number | null>(null);
  const [upload, setUpload] = useState<{ name: string; percent: number } | null>(null);

  const pick = (index: number | null) => {
    replacing.current = index;
    input.current?.click();
  };

  const uploadFile = async (file: File) => {
    const type = buttonFile(file);
    if ('error' in type) {
      toast.error(type.error);
      return;
    }
    const index = replacing.current;
    setUpload({ name: file.name, percent: 0 });
    try {
      const saved = await emailCampaignsService.uploadFile(campaignId, file, type.mimeType, (percent) =>
        setUpload({ name: file.name, percent }),
      );
      onChange((current) =>
        index === null
          ? [...current, { kind: 'file', label: type.label, ...saved }]
          : current.map((b, i) => (i === index ? { ...b, ...saved } : b)),
      );
    } catch (error) {
      toast.error(apiErrorMessage(error, 'No se pudo subir el archivo. Inténtalo otra vez.'));
    } finally {
      setUpload(null);
    }
  };

  const edit = (index: number, change: Partial<EmailCampaignButton>) =>
    onChange((current) => current.map((b, i) => (i === index ? { ...b, ...change } : b)));

  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle>Botones</CardTitle>
        <CardDescription>
          Van debajo de la imagen. Cada uno descarga un archivo o abre una página. Máximo {MAX_BUTTONS}.
        </CardDescription>
      </CardHeader>
      <CardContent className="@container space-y-4">
        <input
          ref={input}
          type="file"
          accept={FILE_ACCEPT}
          className="hidden"
          aria-label="Archivo para descargar"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void uploadFile(file);
          }}
        />
        {buttons.map((button, index) => (
          <div key={index} className="grid gap-3 rounded-lg border border-border p-4 @lg:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`boton-${index}`}>Texto del botón</Label>
              <Input
                id={`boton-${index}`}
                value={button.label}
                maxLength={40}
                onChange={(e) => edit(index, { label: e.target.value })}
              />
            </div>
            {button.kind === 'file' ? (
              <div className="min-w-0 space-y-1.5">
                <p className="text-sm font-medium">Archivo que descarga</p>
                <p className="truncate text-sm text-muted-foreground" title={button.fileName}>
                  {button.fileName}
                  {button.fileSize ? ` (${fileSizeLabel(button.fileSize)})` : ''}
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor={`enlace-${index}`}>Página que abre</Label>
                <Input
                  id={`enlace-${index}`}
                  type="url"
                  value={button.url ?? ''}
                  maxLength={500}
                  placeholder="https://"
                  onChange={(e) => edit(index, { url: e.target.value })}
                />
              </div>
            )}
            <div className="flex flex-wrap gap-2 @lg:col-span-2">
              {button.kind === 'file' && (
                <Button variant="outline" size="sm" disabled={!!upload} onClick={() => pick(index)}>
                  Cambiar archivo
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                disabled={!!upload}
                onClick={() => onChange((current) => current.filter((_, i) => i !== index))}
              >
                <TrashIcon className="h-4 w-4" aria-hidden />
                Quitar
              </Button>
            </div>
          </div>
        ))}

        {upload && (
          <div role="status" className="space-y-1.5 text-sm">
            <p className="truncate">
              Subiendo {upload.name}: {upload.percent} %
            </p>
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-primary transition-[width]" style={{ width: `${upload.percent}%` }} />
            </div>
          </div>
        )}

        {buttons.length < MAX_BUTTONS && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={!!upload} onClick={() => pick(null)}>
              <ArrowDownTrayIcon className="h-4 w-4" aria-hidden />
              Agregar archivo para descargar
            </Button>
            <Button
              variant="outline"
              disabled={!!upload}
              onClick={() => onChange((current) => [...current, { kind: 'link', label: 'Ver más', url: '' }])}
            >
              <LinkIcon className="h-4 w-4" aria-hidden />
              Agregar enlace
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
