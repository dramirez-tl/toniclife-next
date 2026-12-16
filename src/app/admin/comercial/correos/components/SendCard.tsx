'use client';

// Probar y enviar. La prueba es obligatoria: el servidor no deja lanzar sin ella.

import { useState } from 'react';
import { CheckCircleIcon, PaperAirplaneIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { useLaunchEmailCampaign, useSendEmailCampaignTest } from '@/hooks/useEmailCampaigns';
import { hasAnyPermission } from '@/lib/admin-nav-filter';
import { apiErrorMessage } from '@/lib/api-error';
import {
  CAMPAIGN_SEND_PERMISSION,
  SPEED_OPTIONS,
  centralToIso,
  dateTimeLabel,
  durationLabel,
  formatCount,
  isoToCentralInput,
  minutesToSend,
  parseEmails,
} from '@/lib/email-campaign';
import { useAppSelector } from '@/store/hooks';
import { selectUser, selectUserPermissions } from '@/store/slices/authSlice';
import type { EmailAudiencePreview, EmailCampaignDetail } from '@/types/emailCampaign';

/** Sin el aviso de rebotes conectado el servidor no acepta envíos más grandes. */
const MAX_UNTRACKED = 200;
const MAX_TEST_EMAILS = 5;

export function SendCard({
  campaign,
  audience,
  hourlyLimit,
  onHourlyLimitChange,
  saving,
  unsaved,
  flush,
}: {
  campaign: EmailCampaignDetail;
  audience: EmailAudiencePreview | undefined;
  hourlyLimit: number;
  onHourlyLimitChange: (value: number) => void;
  saving: boolean;
  unsaved: boolean;
  /** Guarda lo que falte antes de probar. */
  flush: () => Promise<void>;
}) {
  const user = useAppSelector(selectUser);
  const canSend = hasAnyPermission(useAppSelector(selectUserPermissions), [CAMPAIGN_SEND_PERMISSION]);
  const [testTo, setTestTo] = useState(user?.email ?? '');
  const [scheduled, setScheduled] = useState('');
  const [confirming, setConfirming] = useState(false);
  const test = useSendEmailCampaignTest(campaign.id);
  const launch = useLaunchEmailCampaign(campaign.id);

  const recipients = parseEmails(testTo);
  const testProblem = recipients.invalid.length
    ? `Revisa: ${recipients.invalid.join(', ')}`
    : recipients.emails.length > MAX_TEST_EMAILS
      ? `Máximo ${MAX_TEST_EMAILS} correos de prueba.`
      : null;
  // "Manda una prueba" es el único pendiente que se resuelve aquí; los demás van en la lista.
  const pending = campaign.testedAt ? campaign.missing : campaign.missing.filter((m) => !/prueba/i.test(m));
  const total = audience?.total ?? 0;
  const minutes = minutesToSend(total, hourlyLimit);
  const overMonth = !!audience && total > audience.monthlyRemaining;
  const needsTracking = !campaign.tracksDelivery && total > MAX_UNTRACKED;
  const blocked =
    !campaign.testedAt || campaign.missing.length > 0 || saving || unsaved || !total || overMonth || needsTracking;

  const sendTest = async () => {
    try {
      await flush();
      const result = await test.mutateAsync(recipients.emails);
      if (result.sentTo.length) toast.success(`Prueba enviada a ${result.sentTo.join(', ')}.`);
      if (result.failed.length) toast.error(`No salió a ${result.failed.map((f) => f.email).join(', ')}.`);
    } catch (error) {
      toast.error(apiErrorMessage(error, 'La prueba no salió. Inténtalo otra vez.'));
    }
  };

  const confirm = async () => {
    try {
      await launch.mutateAsync({ total, scheduledAt: scheduled ? centralToIso(scheduled) : undefined });
      toast.success(scheduled ? 'Envío programado.' : 'El envío ya empezó.');
    } catch (error) {
      toast.error(apiErrorMessage(error, 'No se pudo lanzar el envío. Inténtalo otra vez.'));
    }
  };

  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle>Probar y enviar</CardTitle>
      </CardHeader>
      <CardContent className="@container space-y-5">
        {pending.length > 0 && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
            <p className="font-medium">Falta para poder enviarlo:</p>
            <ul className="mt-1 list-disc pl-5">
              {pending.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="prueba">Enviar prueba a</Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              id="prueba"
              value={testTo}
              placeholder="correo@toniclife.com, otro@toniclife.com"
              aria-invalid={!!testProblem}
              onChange={(e) => setTestTo(e.target.value)}
            />
            <Button
              variant={campaign.testedAt ? 'outline' : 'default'}
              disabled={pending.length > 0 || saving || test.isPending || !!testProblem || !recipients.emails.length}
              onClick={() => void sendTest()}
            >
              {test.isPending ? 'Enviando…' : 'Enviar prueba'}
            </Button>
          </div>
          {testProblem && <p className="text-sm text-destructive">{testProblem}</p>}
          {campaign.testedAt && !unsaved ? (
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <CheckCircleIcon className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
              Probado el {dateTimeLabel(campaign.testedAt)} Si cambias algo, habrá que probarlo otra vez.
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              Hasta {MAX_TEST_EMAILS} correos. Ábrelo en tu celular y toca los botones antes de enviarlo a todos.
            </p>
          )}
        </div>

        <Separator />

        {canSend ? (
          <div className="space-y-4">
            <div className="grid gap-4 @lg:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="velocidad">Velocidad</Label>
                <Select value={String(hourlyLimit)} onValueChange={(v) => onHourlyLimitChange(Number(v))}>
                  <SelectTrigger id="velocidad" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[...new Set([...SPEED_OPTIONS, hourlyLimit])]
                      .sort((a, b) => a - b)
                      .map((n) => (
                        <SelectItem key={n} value={String(n)}>
                          {formatCount(n)} por hora
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
                {total > 0 && (
                  <p className="text-sm text-muted-foreground">Tarda {durationLabel(minutes)} en salir a todos.</p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hora">Empezar el día y hora (opcional)</Label>
                <Input
                  id="hora"
                  type="datetime-local"
                  value={scheduled}
                  min={isoToCentralInput(new Date())}
                  onChange={(e) => setScheduled(e.target.value)}
                />
                <p className="text-sm text-muted-foreground">Hora Centro. Vacío: empieza en cuanto confirmes.</p>
              </div>
            </div>
            {needsTracking && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                Para enviar a más de {MAX_UNTRACKED} personas, Sistemas tiene que conectar el aviso de rebotes. Sin él,
                el envío no se detiene solo si algo sale mal. Las pruebas sí funcionan.
              </p>
            )}
            {overMonth && (
              <p className="text-sm text-destructive">
                Este mes quedan {formatCount(audience.monthlyRemaining)} correos para Comercial. Reduce a quién le llega.
              </p>
            )}
            <Button size="lg" className="w-full sm:w-auto" disabled={blocked || launch.isPending} onClick={() => setConfirming(true)}>
              <PaperAirplaneIcon className="h-5 w-5" aria-hidden />
              {scheduled ? 'Programar' : 'Enviar'} a {formatCount(total)} personas
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Cuando la prueba esté bien, pide a Administración que lo envíe desde esta misma pantalla.
          </p>
        )}
      </CardContent>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              ¿{scheduled ? 'Programar' : 'Enviar'} a {formatCount(total)} personas?
            </AlertDialogTitle>
            <AlertDialogDescription>
              «{campaign.subject}». {scheduled ? `Empieza el ${dateTimeLabel(centralToIso(scheduled))}` : 'Empieza ahora'} y
              tarda {durationLabel(minutes)}. Puedes pausarlo, pero lo que ya salió no se puede recoger.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Todavía no</AlertDialogCancel>
            <AlertDialogAction onClick={() => void confirm()}>{scheduled ? 'Programar' : 'Enviar'}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
