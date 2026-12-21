'use client';

import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { apiErrorMessage } from '@/lib/api-error';
import { ACTIVITY_OPTIONS, COUNTRY_OPTIONS, excludedLines, formatCount, parseEmails } from '@/lib/email-campaign';
import type { EmailAudiencePreview, EmailCampaignAudience } from '@/types/emailCampaign';

const countryLabel = (code: string) => COUNTRY_OPTIONS.find((c) => c.code === code)?.label ?? code;

export function AudienceCard({
  audience,
  preview,
  error,
  counting,
  onChange,
}: {
  audience: EmailCampaignAudience;
  preview: EmailAudiencePreview | undefined;
  error: unknown;
  counting: boolean;
  onChange: (audience: EmailCampaignAudience) => void;
}) {
  const [extras, setExtras] = useState(audience.extraEmails.join(', '));
  const { invalid } = parseEmails(extras);
  const excluded = preview ? excludedLines(preview) : [];

  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle>A quién le llega</CardTitle>
        <CardDescription>
          Distribuidores activos que ya confirmaron su correo, según dónde están y cuándo compraron.
        </CardDescription>
      </CardHeader>
      <CardContent className="@container space-y-5">
        <div className="rounded-lg bg-muted/60 p-4" aria-live="polite">
          {preview ? (
            <div className={counting ? 'opacity-60' : undefined}>
              <p className="text-2xl font-bold tabular-nums">{formatCount(preview.total)} personas</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {[
                  ...preview.byCountry.map((c) => `${countryLabel(c.code)} ${formatCount(c.total)}`),
                  ...(preview.extra ? [`copias ${formatCount(preview.extra)}`] : []),
                ].join(' · ')}
              </p>
              {excluded.length > 0 && (
                <p className="mt-2 text-sm text-muted-foreground">No les llega a: {excluded.join(', ')}.</p>
              )}
            </div>
          ) : error ? (
            <p className="text-sm text-destructive">{apiErrorMessage(error, 'No se pudo contar a cuántas personas les llega.')}</p>
          ) : (
            <Skeleton className="h-14 w-full" />
          )}
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">País</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {COUNTRY_OPTIONS.map(({ code, label }) => (
              <Label key={code} className="font-normal">
                <Checkbox
                  checked={audience.countries.includes(code)}
                  onCheckedChange={(checked) =>
                    onChange({
                      ...audience,
                      countries: checked
                        ? [...audience.countries, code]
                        : audience.countries.filter((c) => c !== code),
                    })
                  }
                />
                {label}
              </Label>
            ))}
          </div>
          {audience.countries.length === 0 && <p className="text-sm text-destructive">Elige al menos un país.</p>}
        </fieldset>

        <div className="grid gap-5 @lg:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="actividad">Compras</Label>
            <Select
              value={String(audience.activityDays)}
              onValueChange={(days) => onChange({ ...audience, activityDays: Number(days) })}
            >
              <SelectTrigger id="actividad" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ACTIVITY_OPTIONS.map(({ days, label }) => (
                  <SelectItem key={days} value={String(days)}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {audience.activityDays > 90 && (
              <p className="text-sm text-amber-800 dark:text-amber-300">
                Entre más antigua la compra, más correos que ya no existen. Con 90 días hay menos riesgo.
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="copias">También enviar copia a</Label>
            <Input
              id="copias"
              value={extras}
              placeholder="correo@toniclife.com, otro@toniclife.com"
              aria-invalid={invalid.length > 0}
              onChange={(e) => {
                setExtras(e.target.value);
                onChange({ ...audience, extraEmails: parseEmails(e.target.value).emails });
              }}
            />
            {invalid.length > 0 && <p className="text-sm text-destructive">Revisa: {invalid.join(', ')}</p>}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
