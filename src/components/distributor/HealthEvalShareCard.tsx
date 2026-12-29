'use client';

// HealthEvalShareCard — Tarjeta «Evaluación de salud» de la oficina virtual.
//
// El distribuidor elige el país de la liga, la copia, la manda por WhatsApp o descarga su QR:
//   {sitio}/{idioma}-{país}/salud/{su número}
// Quien la contesta ve «Te atiende: Nombre A.» y la evaluación queda a su nombre.
//
// Solo aparece con la evaluación nueva encendida en el API (`GET /quiz/config`). El QR se
// dibuja aquí mismo (lib/qr): el número del distribuidor no viaja a ningún servicio externo.

import { useMemo, useState, useSyncExternalStore } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { ArrowDownTrayIcon, ClipboardDocumentIcon, HeartIcon, ShareIcon } from '@heroicons/react/24/outline';
import { downloadQrPng, QrCode } from '@/components/health/QrCode';
import {
  Button,
  Card,
  CardContent,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui';
import { useQuizConfig } from '@/hooks/useQuiz';
import { buildLocale, COUNTRIES, type CountryCode, type LanguageCode } from '@/i18n/config';
import { whatsappShareUrl } from '@/lib/health/results';
import { healthEvalUrl, normalizeSponsorNumber } from '@/lib/health/sponsor';

interface ShareOption {
  locale: string;
  country: CountryCode;
  language: LanguageCode;
}

// Una liga por país; Estados Unidos, además, en inglés.
const SHARE_OPTIONS: ShareOption[] = COUNTRIES.flatMap((c): ShareOption[] => {
  const spanish: ShareOption = { locale: buildLocale('es', c.code), country: c.code, language: 'es' };
  return c.code === 'US'
    ? [spanish, { locale: buildLocale('en', c.code), country: c.code, language: 'en' }]
    : [spanish];
});

/** Liga que se ofrece al abrir la tarjeta: la del país de la cuenta (Frontera = México). */
function defaultShareLocale(accountCountry?: string | null): string {
  const code = (accountCountry || '').toUpperCase();
  return (SHARE_OPTIONS.find((o) => o.country === code) ?? SHARE_OPTIONS[0]).locale;
}

const subscribeToNothing = () => () => {};
const readOrigin = () => window.location.origin;
const readNoOrigin = () => '';

export function HealthEvalShareCard({
  sponsorNumber,
  accountCountry,
}: {
  /** Número del distribuidor (el que viaja en la liga). */
  sponsorNumber?: string | null;
  /** País de la cuenta: decide la liga que sale elegida. */
  accountCountry?: string | null;
}) {
  const t = useTranslations('distributor.dashboard.healthShare');
  const english = useLocale().startsWith('en');
  const healthEnabled = useQuizConfig().data?.healthEnabled === true;
  const origin = useSyncExternalStore(subscribeToNothing, readOrigin, readNoOrigin);
  const number = normalizeSponsorNumber(sponsorNumber);

  // Mientras no elija, manda el país de la cuenta (que puede llegar después de pintar).
  const [chosenLocale, setChosenLocale] = useState<string | null>(null);
  const shareLocale = chosenLocale ?? defaultShareLocale(accountCountry);
  const option = SHARE_OPTIONS.find((o) => o.locale === shareLocale) ?? SHARE_OPTIONS[0];

  const link = useMemo(
    () =>
      origin && number
        ? healthEvalUrl({ origin, language: option.language, country: option.country, sponsorNumber: number })
        : '',
    [origin, number, option],
  );

  if (!healthEnabled || !number) return null;

  const optionLabel = (o: ShareOption) => {
    const meta = COUNTRIES.find((c) => c.code === o.country);
    const name = (english ? meta?.nameEn : meta?.name) ?? o.country;
    if (o.country !== 'US') return name;
    return `${name} · ${o.language === 'en' ? 'English' : 'Español'}`;
  };

  const handleCopy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      toast.success(t('linkCopied'));
    } catch {
      toast.error(t('copyError'));
    }
  };

  const handleWhatsApp = () => {
    if (!link) return;
    window.open(whatsappShareUrl(t('whatsappText', { link })), '_blank', 'noopener');
  };

  const handleQr = () => {
    if (link && downloadQrPng(link, `qr-evaluacion-salud-${number}-${option.locale}.png`)) {
      toast.success(t('qrDownloaded'));
    } else {
      toast.error(t('qrError'));
    }
  };

  return (
    <Card className="overflow-hidden border-0 p-0 shadow-md">
      <div className="bg-gradient-to-br from-[#3E667D] to-[#0A4B94] px-5 py-5 text-white">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15">
            <HeartIcon className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <h3 className="text-lg font-bold leading-tight">{t('title')}</h3>
            <p className="text-sm text-white/80">{t('body')}</p>
          </div>
        </div>
      </div>

      <CardContent className="p-5">
        <div className="space-y-1.5">
          <Label htmlFor="health-share-country">{t('country')}</Label>
          <Select value={option.locale} onValueChange={setChosenLocale}>
            <SelectTrigger id="health-share-country" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SHARE_OPTIONS.map((o) => (
                <SelectItem key={o.locale} value={o.locale}>
                  {optionLabel(o)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="mt-4 flex items-center gap-4 rounded-xl border border-border bg-muted/40 p-3">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{t('yourLink')}</p>
            <p className="mt-0.5 break-all text-sm font-medium text-primary">{link || '—'}</p>
          </div>
          {link && (
            <QrCode value={link} label={t('qrAlt')} className="h-20 w-20 shrink-0 rounded-md bg-white p-1" />
          )}
        </div>

        <Button
          size="lg"
          onClick={handleWhatsApp}
          disabled={!link}
          className="mt-4 w-full bg-[#15803d] text-white hover:bg-[#166534]"
        >
          <ShareIcon className="h-5 w-5" />
          {t('whatsapp')}
        </Button>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={handleCopy} disabled={!link}>
            <ClipboardDocumentIcon className="h-4 w-4" />
            {t('copyLink')}
          </Button>
          <Button variant="outline" onClick={handleQr} disabled={!link}>
            <ArrowDownTrayIcon className="h-4 w-4" />
            {t('qr')}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
