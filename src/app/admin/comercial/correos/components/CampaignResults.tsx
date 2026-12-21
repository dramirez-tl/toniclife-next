'use client';

import { toast } from 'sonner';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useMoveEmailCampaign } from '@/hooks/useEmailCampaigns';
import { apiErrorMessage } from '@/lib/api-error';
import {
  canSendCampaigns,
  STATUS,
  dateTimeLabel,
  durationLabel,
  formatCount,
  leftOut,
  minutesToSend,
  percentLabel,
} from '@/lib/email-campaign';
import { confirmAction } from '@/lib/utils';
import { useAppSelector } from '@/store/hooks';
import { selectUserPermissions, selectUserRoles } from '@/store/slices/authSlice';
import type { EmailCampaignDetail } from '@/types/emailCampaign';
import { CorreosShell } from './CorreosShell';
import { EmailPreview } from './EmailPreview';

const DONE = { pause: 'Envío en pausa.', resume: 'El envío sigue donde se quedó.', cancel: 'Envío cancelado.' };

function when(c: EmailCampaignDetail): string {
  if (c.status === 'scheduled' && c.scheduledAt) return `Empieza el ${dateTimeLabel(c.scheduledAt)}`;
  if (c.finishedAt) return `Terminó el ${dateTimeLabel(c.finishedAt)}`;
  return c.startedAt ? `Empezó el ${dateTimeLabel(c.startedAt)}` : '';
}

function Row({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-right font-semibold tabular-nums">
        {formatCount(value)}
        {note && <span className="ml-2 text-sm font-normal text-muted-foreground">{note}</span>}
      </dd>
    </div>
  );
}

export function CampaignResults({ campaign }: { campaign: EmailCampaignDetail }) {
  const { stats, status } = campaign;
  const canSend = canSendCampaigns(useAppSelector(selectUserRoles), useAppSelector(selectUserPermissions));
  const move = useMoveEmailCampaign(campaign.id);
  const processed = stats.total - stats.pending;
  const out = leftOut(stats);

  const run = async (action: 'pause' | 'resume' | 'cancel') => {
    if (
      action === 'cancel' &&
      !(await confirmAction(`¿Cancelar el envío? ${formatCount(stats.pending)} personas ya no lo recibirán.`))
    )
      return;
    try {
      await move.mutateAsync(action);
      toast.success(DONE[action]);
    } catch (error) {
      toast.error(apiErrorMessage(error, 'No se pudo. Inténtalo otra vez.'));
    }
  };

  return (
    <CorreosShell
      back
      title={campaign.name}
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          <Badge variant={STATUS[status].variant} className={status === 'cancelled' ? 'text-white' : undefined}>
            {STATUS[status].label}
          </Badge>
          {when(campaign)}
        </span>
      }
      actions={
        canSend && ['sending', 'scheduled', 'paused'].includes(status) ? (
          <div className="flex flex-wrap gap-2">
            {status === 'paused' ? (
              <Button variant="secondary" disabled={move.isPending} onClick={() => void run('resume')}>
                Seguir enviando
              </Button>
            ) : (
              <Button variant="secondary" disabled={move.isPending} onClick={() => void run('pause')}>
                Pausar
              </Button>
            )}
            <Button variant="destructive" disabled={move.isPending} onClick={() => void run('cancel')}>
              Cancelar envío
            </Button>
          </div>
        ) : undefined
      }
    >
      <div className="grid items-start gap-6 xl:grid-cols-2 2xl:grid-cols-[minmax(0,1fr)_minmax(0,44rem)]">
        <div className="space-y-6">
          {status === 'paused' && campaign.pauseReason && (
            <Alert>
              <AlertTitle>El envío está en pausa</AlertTitle>
              <AlertDescription>{campaign.pauseReason}</AlertDescription>
            </Alert>
          )}
          <Card className="gap-4">
            <CardHeader>
              <CardTitle>Envío</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold tabular-nums">
                {formatCount(stats.sent)} de {formatCount(stats.total)} enviados
              </p>
              <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary transition-[width]"
                  style={{ width: `${stats.total ? (processed * 100) / stats.total : 0}%` }}
                />
              </div>
              {status === 'paused' && stats.pending > 0 && (
                <p className="mt-2 text-sm text-muted-foreground">
                  Faltan {formatCount(stats.pending)} personas. Al seguir, solo se les envía a quienes ya confirmaron su
                  correo; los demás quedan fuera.
                </p>
              )}
              {status === 'sending' && stats.pending > 0 && (
                <p className="mt-2 text-sm text-muted-foreground">
                  Faltan {formatCount(stats.pending)} personas, unos{' '}
                  {durationLabel(minutesToSend(stats.pending, campaign.hourlyLimit))}.
                </p>
              )}
              <dl className="mt-4 divide-y divide-border">
                {campaign.tracksDelivery && (
                  <>
                    <Row label="Llegaron" value={stats.delivered} note={percentLabel(stats.delivered, stats.sent)} />
                    <Row label="Rebotaron" value={stats.bounced} note={percentLabel(stats.bounced, stats.sent)} />
                    <Row label="Lo marcaron como no deseado" value={stats.complained} />
                  </>
                )}
                {stats.failed > 0 && <Row label="No se pudieron enviar" value={stats.failed} />}
                {out.unconfirmed > 0 && <Row label="No se les envió: no han confirmado su correo" value={out.unconfirmed} />}
                {out.optedOut > 0 && (
                  <Row label="Se dieron de baja o su correo rebotó antes de que les tocara" value={out.optedOut} />
                )}
                <Row label="Pidieron no recibir más" value={stats.unsubscribed} />
              </dl>
              {!campaign.tracksDelivery && (
                <p className="mt-2 text-sm text-muted-foreground">
                  No se sabe cuántos llegaron o rebotaron: falta conectar el aviso de rebotes (Sistemas).
                </p>
              )}
            </CardContent>
          </Card>

          <Card className="gap-4">
            <CardHeader>
              <CardTitle>Botones</CardTitle>
              <CardDescription>
                {formatCount(stats.clicked)} {stats.clicked === 1 ? 'persona tocó' : 'personas tocaron'} al menos uno (
                {percentLabel(stats.clicked, stats.sent)} de los enviados). Algunos antivirus abren los enlaces solos y
                también cuentan.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="divide-y divide-border">
                {campaign.buttons.map((b, i) => (
                  <Row
                    key={i}
                    label={b.label}
                    value={stats.clicksByButton[i] ?? 0}
                    note={percentLabel(stats.clicksByButton[i] ?? 0, stats.sent)}
                  />
                ))}
              </dl>
            </CardContent>
          </Card>
        </div>
        <EmailPreview subject={campaign.subject} html={campaign.previewHtml} />
      </div>
    </CorreosShell>
  );
}
