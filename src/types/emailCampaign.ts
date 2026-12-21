// emailCampaign.ts - Comercial › Correos (API /email-campaigns, mig 239).

export type EmailCampaignStatus = 'draft' | 'scheduled' | 'sending' | 'paused' | 'sent' | 'cancelled';

export interface EmailCampaignButton {
  label: string;
  kind: 'file' | 'link';
  url?: string;
  filePath?: string;
  fileName?: string;
  fileSize?: number;
}

export interface EmailCampaignAudience {
  countries: string[];
  /** Distribuidores con compra en los últimos N días. */
  activityDays: number;
  /** Copias internas. */
  extraEmails: string[];
}

export interface EmailCampaignStats {
  total: number;
  pending: number;
  sent: number;
  failed: number;
  /** Quedaron fuera antes de que les tocara: baja, rebote en otro correo o correo sin confirmar. */
  skipped: number;
  /** De esos, los que no tienen su correo confirmado. */
  unconfirmed?: number;
  delivered: number;
  bounced: number;
  complained: number;
  unsubscribed: number;
  clicksByButton: number[];
  clicked: number;
}

export interface EmailCampaign {
  id: string;
  name: string;
  subject: string;
  preheader: string;
  body: string;
  imageUrl: string | null;
  imageAlt: string;
  backgroundColor: string;
  buttons: EmailCampaignButton[];
  audience: EmailCampaignAudience;
  hourlyLimit: number;
  status: EmailCampaignStatus;
  pauseReason: string | null;
  testedAt: string | null;
  scheduledAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Lo que falta para poder enviarlo. Vacío = listo. */
  missing: string[];
  stats: EmailCampaignStats;
}

export interface EmailCampaignDetail extends EmailCampaign {
  previewHtml: string;
  /** Falso mientras Sistemas no conecte el aviso de rebotes de Resend. */
  tracksDelivery: boolean;
}

/** Lo que se edita en un borrador. */
export type EmailCampaignForm = Pick<
  EmailCampaign,
  'name' | 'subject' | 'preheader' | 'body' | 'imageAlt' | 'backgroundColor' | 'buttons' | 'audience' | 'hourlyLimit'
>;

export interface EmailAudiencePreview {
  total: number;
  byCountry: { code: string; total: number }[];
  extra: number;
  /** `unconfirmed`: tienen correo pero no lo han confirmado; solo se les manda a los confirmados. */
  excluded: { noEmail: number; badEmail: number; optedOut: number; unconfirmed?: number };
  monthlyRemaining: number;
}

export interface EmailTestResult {
  sentTo: string[];
  failed: { email: string; error: string }[];
}
