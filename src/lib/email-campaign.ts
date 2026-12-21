// email-campaign.ts - Reglas puras de la pantalla Comercial › Correos.

import { hasAnyPermission } from '@/lib/admin-nav-filter';
import { CDMX_TZ } from '@/lib/api-error';
import type {
  EmailAudiencePreview,
  EmailCampaign,
  EmailCampaignForm,
  EmailCampaignStats,
  EmailCampaignStatus,
} from '@/types/emailCampaign';

export const CAMPAIGN_SEND_PERMISSION = 'email_campaigns:send';

/**
 * Quién ve «Enviar», «Seguir enviando», «Pausar» y «Cancelar envío». El rol super_admin
 * pasa siempre, igual que en el API y en el resto del panel, aunque no traiga el permiso.
 */
export function canSendCampaigns(roles: readonly string[], permissions: string[]): boolean {
  return roles.includes('super_admin') || hasAnyPermission(permissions, [CAMPAIGN_SEND_PERMISSION]);
}
export const MAX_BUTTONS = 3;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_FILE_BYTES = 150 * 1024 * 1024;

export const COUNTRY_OPTIONS = [
  { code: 'MX', label: 'México' },
  { code: 'FN', label: 'Frontera' },
  { code: 'US', label: 'Estados Unidos' },
  { code: 'CO', label: 'Colombia' },
  { code: 'GT', label: 'Guatemala' },
] as const;

export const ACTIVITY_OPTIONS = [
  { days: 30, label: 'Compró en los últimos 30 días' },
  { days: 90, label: 'Compró en los últimos 90 días' },
  { days: 180, label: 'Compró en los últimos 6 meses' },
  { days: 365, label: 'Compró en el último año' },
] as const;

export const SPEED_OPTIONS = [600, 1500, 3000, 6000] as const;

export const STATUS: Record<
  EmailCampaignStatus,
  { label: string; variant: 'secondary' | 'info' | 'warning' | 'success' | 'outline' }
> = {
  draft: { label: 'Borrador', variant: 'secondary' },
  scheduled: { label: 'Programado', variant: 'info' },
  sending: { label: 'Enviándose', variant: 'info' },
  paused: { label: 'En pausa', variant: 'warning' },
  sent: { label: 'Enviado', variant: 'success' },
  cancelled: { label: 'Cancelado', variant: 'outline' },
};

/** Tipos que acepta el API para un botón de descarga, con el texto que se propone para el botón. */
const FILE_TYPES: Record<string, { mimeType: string; label: string }> = {
  pdf: { mimeType: 'application/pdf', label: 'Descargar PDF' },
  pptx: {
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    label: 'Descargar PowerPoint',
  },
  ppt: { mimeType: 'application/vnd.ms-powerpoint', label: 'Descargar PowerPoint' },
  docx: {
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    label: 'Descargar Word',
  },
  xlsx: { mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', label: 'Descargar Excel' },
  zip: { mimeType: 'application/zip', label: 'Descargar archivos' },
  jpg: { mimeType: 'image/jpeg', label: 'Descargar imagen' },
  jpeg: { mimeType: 'image/jpeg', label: 'Descargar imagen' },
  png: { mimeType: 'image/png', label: 'Descargar imagen' },
  mp4: { mimeType: 'video/mp4', label: 'Descargar video' },
};

export const FILE_ACCEPT = Object.keys(FILE_TYPES)
  .map((ext) => `.${ext}`)
  .join(',');

/** Por la extensión: Windows sin Office reporta los .pptx sin tipo. */
export function buttonFile(file: { name: string; size: number }): { mimeType: string; label: string } | { error: string } {
  const type = FILE_TYPES[file.name.split('.').pop()?.toLowerCase() ?? ''];
  if (!type) return { error: 'Ese tipo de archivo no se puede descargar desde un correo. Usa PDF, PowerPoint, Word, Excel, imagen, video MP4 o ZIP.' };
  if (file.size === 0) return { error: 'El archivo está vacío.' };
  if (file.size > MAX_FILE_BYTES) return { error: 'El archivo pesa más de 150 MB.' };
  return type;
}

export const fileSizeLabel = (bytes: number): string =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

export const formOf = (c: EmailCampaign): EmailCampaignForm => ({
  name: c.name,
  subject: c.subject,
  preheader: c.preheader,
  body: c.body,
  imageAlt: c.imageAlt,
  backgroundColor: c.backgroundColor,
  buttons: c.buttons,
  audience: c.audience,
  hourlyLimit: c.hourlyLimit,
});

/** Igual para el servidor: él recorta los espacios y pasa los correos a minúsculas. */
export const formKey = (f: EmailCampaignForm): string =>
  JSON.stringify([
    f.name.trim(),
    f.subject.trim(),
    f.preheader.trim(),
    f.body.trim(),
    f.imageAlt.trim(),
    f.backgroundColor.toUpperCase(),
    f.buttons.map((b) => [
      b.kind,
      b.label.trim(),
      b.kind === 'link' ? (b.url ?? '').trim() : '',
      b.kind === 'file' ? (b.filePath ?? '') : '',
      b.kind === 'file' ? (b.fileName ?? '') : '',
    ]),
    [...f.audience.countries].sort(),
    f.audience.activityDays,
    f.audience.extraEmails.map((e) => e.trim().toLowerCase()),
    f.hourlyLimit,
  ]);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** "a@x.mx, b@x.mx" → lista sin repetidos, y los que no parecen correo. */
export function parseEmails(text: string): { emails: string[]; invalid: string[] } {
  const all = [...new Set(text.toLowerCase().split(/[\s,;]+/).filter(Boolean))];
  return { emails: all.filter((e) => EMAIL_RE.test(e)), invalid: all.filter((e) => !EMAIL_RE.test(e)) };
}

/** Por qué no se puede guardar todavía (el servidor lo rechazaría). */
export function formProblem(f: EmailCampaignForm): string | null {
  if (!f.name.trim()) return 'Ponle un nombre al correo.';
  if (!f.audience.countries.length) return 'Elige al menos un país.';
  const link = f.buttons.find((b) => b.kind === 'link' && b.url?.trim() && !/^https:\/\/[^\s.]+\.\S+$/i.test(b.url.trim()));
  if (link) return 'El enlace del botón debe empezar con https://';
  return null;
}

/** Minutos que tarda en salir: un grupo por minuto, máximo 100 (igual que el API). */
export const minutesToSend = (total: number, hourlyLimit: number): number =>
  Math.ceil(total / Math.min(100, Math.max(1, Math.floor(hourlyLimit / 60))));

export function durationLabel(minutes: number): string {
  if (minutes < 60) return `${Math.max(1, minutes)} min`;
  const hours = Math.floor(minutes / 60);
  const rest = Math.round((minutes % 60) / 5) * 5;
  if (rest === 60) return `${hours + 1} h`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

/** El campo de fecha se llena en hora Centro (UTC-6 todo el año), sin importar la de la computadora. */
export const centralToIso = (local: string): string => new Date(`${local}:00-06:00`).toISOString();
export const isoToCentralInput = (date: Date): string =>
  new Date(date.getTime() - 6 * 3_600_000).toISOString().slice(0, 16);

export const dateTimeLabel = (iso: string): string =>
  new Date(iso).toLocaleString('es-MX', {
    timeZone: CDMX_TZ,
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });

export const formatCount = (n: number): string => n.toLocaleString('es-MX');

export function percentLabel(part: number, total: number): string {
  if (!total) return '0 %';
  const value = (part * 100) / total;
  return `${value > 0 && value < 10 ? value.toFixed(1) : Math.round(value)} %`;
}

/** "No se enviará a…": quién queda fuera y por qué. Solo las razones con alguien. */
export function excludedLines(a: EmailAudiencePreview): string[] {
  return [
    a.excluded.unconfirmed && `${formatCount(a.excluded.unconfirmed)} que no han confirmado su correo`,
    a.excluded.noEmail && `${formatCount(a.excluded.noEmail)} sin correo registrado`,
    a.excluded.badEmail && `${formatCount(a.excluded.badEmail)} con un correo mal escrito o que no existe`,
    a.excluded.optedOut && `${formatCount(a.excluded.optedOut)} que pidieron no recibirlos o cuyo correo rebotó`,
  ].filter((line): line is string => !!line);
}

/**
 * Los que quedaron fuera de un envío antes de que les tocara, separados por motivo: a quien no ha
 * confirmado su correo no se le manda; los demás se dieron de baja o su correo rebotó en otro envío.
 */
export function leftOut(stats: Pick<EmailCampaignStats, 'skipped' | 'unconfirmed'>): { unconfirmed: number; optedOut: number } {
  const unconfirmed = Math.min(stats.unconfirmed ?? 0, stats.skipped);
  return { unconfirmed, optedOut: stats.skipped - unconfirmed };
}

/** La vista previa carga la imagen de esta misma web, no de la publicada. */
export const localPreview = (html: string): string => html.replace(/https?:\/\/[^"'\s/]+\/api\/correo\//g, '/api/correo/');
