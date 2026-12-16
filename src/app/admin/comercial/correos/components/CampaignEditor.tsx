'use client';

// Borrador: se guarda solo mientras se escribe y la vista previa se actualiza con cada guardado.

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { PhotoIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  useDeleteEmailCampaign,
  useEmailAudience,
  useUpdateEmailCampaign,
  useUploadEmailCampaignImage,
} from '@/hooks/useEmailCampaigns';
import { apiErrorMessage } from '@/lib/api-error';
import { MAX_IMAGE_BYTES, formKey, formOf, formProblem } from '@/lib/email-campaign';
import { confirmAction } from '@/lib/utils';
import type { EmailCampaignDetail, EmailCampaignForm } from '@/types/emailCampaign';
import { AudienceCard } from './AudienceCard';
import { ButtonsCard } from './ButtonsCard';
import { CORREOS_PATH, CorreosShell } from './CorreosShell';
import { EmailPreview } from './EmailPreview';
import { SendCard } from './SendCard';

const SAVE_DELAY_MS = 700;

export function CampaignEditor({ campaign }: { campaign: EmailCampaignDetail }) {
  const router = useRouter();
  const [form, setForm] = useState(() => formOf(campaign));
  /** Versión que el servidor rechazó: no se reintenta hasta que cambie algo. */
  const [rejected, setRejected] = useState<string | null>(null);
  const { mutate, mutateAsync, isPending: saving } = useUpdateEmailCampaign(campaign.id);
  const image = useUploadEmailCampaignImage(campaign.id);
  const remove = useDeleteEmailCampaign();
  const fileInput = useRef<HTMLInputElement>(null);

  const key = formKey(form);
  const unsaved = key !== formKey(formOf(campaign));
  const problem = formProblem(form);
  const audience = useEmailAudience(campaign.id, JSON.stringify(campaign.audience), true);

  const set = (change: Partial<EmailCampaignForm>) => setForm((f) => ({ ...f, ...change }));

  useEffect(() => {
    if (!unsaved || problem || saving || image.isPending || key === rejected) return;
    const timer = setTimeout(
      () =>
        mutate(form, {
          onError: (error) => {
            setRejected(key);
            toast.error(apiErrorMessage(error, 'No se pudo guardar. Revisa tu conexión.'));
          },
        }),
      SAVE_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [form, image.isPending, key, mutate, problem, rejected, saving, unsaved]);

  // Salir de la pantalla antes de que se guarde no debe perder lo último que se escribió.
  const last = useRef<EmailCampaignForm | null>(null);
  useEffect(() => {
    last.current = unsaved && !problem && key !== rejected ? form : null;
  }, [form, key, problem, rejected, unsaved]);
  useEffect(
    () => () => {
      if (last.current) mutate(last.current);
    },
    [mutate],
  );

  const flush = async () => {
    if (problem) throw new Error(problem);
    if (unsaved) await mutateAsync(form);
  };

  const uploadImage = async (file: File) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('La imagen debe ser JPG, PNG o WebP.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      toast.error('La imagen pesa más de 10 MB.');
      return;
    }
    try {
      const updated = await image.mutateAsync(file);
      // El fondo toma el color de la orilla de abajo de la imagen nueva.
      set({ backgroundColor: updated.backgroundColor });
    } catch (error) {
      toast.error(apiErrorMessage(error, 'No se pudo subir la imagen. Inténtalo otra vez.'));
    }
  };

  const deleteDraft = async () => {
    if (!(await confirmAction('¿Eliminar este borrador? No se puede recuperar.'))) return;
    last.current = null;
    try {
      await remove.mutateAsync(campaign.id);
      router.push(CORREOS_PATH);
    } catch (error) {
      toast.error(apiErrorMessage(error, 'No se pudo eliminar. Inténtalo otra vez.'));
    }
  };

  const saveStatus = () => {
    if (problem) return problem;
    if (key === rejected) return 'No se guardó el último cambio';
    return unsaved || saving ? 'Guardando…' : 'Guardado';
  };

  return (
    <CorreosShell back title={form.name || 'Sin nombre'} subtitle={<span role="status">{saveStatus()}</span>}>
      <div className="grid items-start gap-6 xl:grid-cols-2 2xl:grid-cols-[minmax(0,1fr)_minmax(0,44rem)]">
        <div className="space-y-6">
          <Card className="gap-4">
            <CardHeader>
              <CardTitle>Contenido</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-1.5">
                <Label htmlFor="asunto">Asunto</Label>
                <Input
                  id="asunto"
                  value={form.subject}
                  maxLength={150}
                  placeholder="{nombre}, ya está lista la nueva presentación"
                  onChange={(e) => set({ subject: e.target.value })}
                />
                <p className="text-sm text-muted-foreground">
                  Escribe {'{nombre}'} donde quieras que aparezca el nombre de cada persona.
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="avance">Texto junto al asunto (opcional)</Label>
                <Input
                  id="avance"
                  value={form.preheader}
                  maxLength={150}
                  placeholder="Lo que se lee en la bandeja antes de abrir el correo"
                  onChange={(e) => set({ preheader: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <p className="text-sm font-medium">Imagen</p>
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    variant="outline"
                    disabled={image.isPending || saving}
                    onClick={() => fileInput.current?.click()}
                  >
                    <PhotoIcon className="h-4 w-4" aria-hidden />
                    {image.isPending ? 'Subiendo…' : campaign.imageUrl ? 'Cambiar imagen' : 'Subir imagen'}
                  </Button>
                  <Label htmlFor="fondo" className="font-normal">
                    Color de fondo
                    <input
                      id="fondo"
                      type="color"
                      value={form.backgroundColor}
                      onChange={(e) => set({ backgroundColor: e.target.value.toUpperCase() })}
                      className="h-9 w-12 cursor-pointer rounded-md border border-input bg-transparent p-1"
                    />
                  </Label>
                </div>
                <p className="text-sm text-muted-foreground">
                  JPG, PNG o WebP de hasta 10 MB, sin botones dibujados: los botones se agregan abajo. El fondo toma el
                  color con el que termina la imagen.
                </p>
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  aria-label="Imagen del correo"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) void uploadImage(file);
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="alt">Qué dice la imagen</Label>
                <Input id="alt" value={form.imageAlt} maxLength={300} onChange={(e) => set({ imageAlt: e.target.value })} />
                <p className="text-sm text-muted-foreground">
                  Se lee mientras el correo no muestra las imágenes; Outlook las bloquea hasta que la persona las acepta.
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="texto">Texto debajo de la imagen (opcional)</Label>
                <Textarea
                  id="texto"
                  rows={4}
                  value={form.body}
                  maxLength={2000}
                  onChange={(e) => set({ body: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="nombre">Nombre para identificarlo aquí</Label>
                <Input id="nombre" value={form.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} />
              </div>
            </CardContent>
          </Card>

          <ButtonsCard
            campaignId={campaign.id}
            buttons={form.buttons}
            onChange={(change) => setForm((f) => ({ ...f, buttons: change(f.buttons) }))}
          />
          <AudienceCard
            audience={form.audience}
            preview={audience.data}
            error={audience.error}
            counting={audience.isFetching || unsaved}
            onChange={(next) => set({ audience: next })}
          />
          <SendCard
            campaign={campaign}
            audience={audience.isPlaceholderData ? undefined : audience.data}
            hourlyLimit={form.hourlyLimit}
            onHourlyLimitChange={(hourlyLimit) => set({ hourlyLimit })}
            saving={saving || image.isPending}
            unsaved={unsaved}
            flush={flush}
          />
          <Button variant="ghost" className="text-destructive" disabled={remove.isPending} onClick={() => void deleteDraft()}>
            Eliminar borrador
          </Button>
        </div>

        <EmailPreview subject={form.subject} html={campaign.previewHtml} />
      </div>
    </CorreosShell>
  );
}
