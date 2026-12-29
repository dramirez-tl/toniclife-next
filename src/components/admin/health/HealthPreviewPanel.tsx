'use client';

// HealthPreviewPanel — «Probar un perfil»: se marcan respuestas como lo haría una persona y se
// ve qué recomendaría la evaluación en el país elegido, sin crear ninguna evaluación ni
// guardar nada. Sin IA sale por puntaje (sin costo); con IA se consulta al modelo elegido y
// se muestra cuánto costó y cuánto tardó: sirve para comparar modelos antes de encender.

import { useId, useState } from 'react';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useHealthPreview } from '@/hooks/useHealthCatalog';
import { apiErrorMessage } from '@/lib/api-error';
import { aiErrorText, formatUsd, goalTagLabels, previewAnswers } from '@/lib/health/catalog-admin';
import type {
  HealthEvalStatus,
  HealthPreviewEffort,
  HealthPreviewModel,
  HealthPreviewResult,
  HealthQuestion,
} from '@/types/health-catalog';

const MODEL_LABEL: Record<HealthPreviewModel, string> = { sonnet: 'Sonnet 5.6', opus: 'Opus 5.6' };
const EFFORT_LABEL: Record<HealthPreviewEffort, string> = { low: 'Bajo', medium: 'Medio', high: 'Alto' };
const SOURCE_TEXT: Record<HealthPreviewResult['source'], string> = {
  ai: 'Las 3 opciones las eligió la IA',
  mixed: 'La IA eligió una parte; el resto salió por puntaje',
  fallback: 'Salió por puntaje (sin IA)',
};

const isModel = (value: string | undefined): value is HealthPreviewModel => value === 'opus' || value === 'sonnet';
const isEffort = (value: string | undefined): value is HealthPreviewEffort =>
  value === 'low' || value === 'medium' || value === 'high';

interface Props {
  countryId: string | null;
  countryName: string;
  questions: HealthQuestion[];
  status?: HealthEvalStatus;
}

export function HealthPreviewPanel({ countryId, countryName, questions, status }: Props) {
  const ids = useId();
  const preview = useHealthPreview();
  const [selection, setSelection] = useState<Record<string, string[]>>({});
  const [language, setLanguage] = useState<'es' | 'en'>('es');
  const [useAi, setUseAi] = useState(false);
  const [modelChoice, setModelChoice] = useState<HealthPreviewModel | null>(null);
  const [effortChoice, setEffortChoice] = useState<HealthPreviewEffort | null>(null);
  // Mientras no se elija otro, el modelo y el esfuerzo son los del ambiente.
  const model: HealthPreviewModel = modelChoice ?? (isModel(status?.model) ? status.model : 'sonnet');
  const effort: HealthPreviewEffort = effortChoice ?? (isEffort(status?.effort) ? status.effort : 'low');

  const answers = previewAnswers(selection);
  const tagLabels = goalTagLabels(questions);
  const result = preview.data;

  const setSingle = (key: string, value: string) => setSelection((prev) => ({ ...prev, [key]: [value] }));
  const toggleMultiple = (key: string, value: string, checked: boolean) =>
    setSelection((prev) => {
      const current = prev[key] ?? [];
      return { ...prev, [key]: checked ? [...current.filter((v) => v !== value), value] : current.filter((v) => v !== value) };
    });

  const handleRun = async () => {
    if (!countryId) return;
    try {
      await preview.mutateAsync({
        countryId,
        language,
        answers,
        useAi,
        ...(useAi ? { model, effort } : {}),
      });
    } catch (error) {
      toast.error(apiErrorMessage(error, 'No se pudo probar el perfil'));
    }
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <Card>
        <CardHeader>
          <CardTitle>Respuestas del perfil</CardTitle>
          <CardDescription>
            Marca lo que contestaría la persona. No hace falta contestar todo: lo que quede vacío no cuenta.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          {questions.map((q) => {
            const chosen = selection[q.key] ?? [];
            return (
              <fieldset key={q.key} className="rounded-lg border border-border p-3">
                <legend className="px-1 text-sm font-medium">
                  {q.number}. {q.text.es}
                </legend>
                {q.multiple ? (
                  <div className="space-y-1.5">
                    {q.options.map((o) => {
                      const id = `${ids}-${q.key}-${o.value}`;
                      return (
                        <div key={o.value} className="flex items-center gap-2">
                          <Checkbox
                            id={id}
                            checked={chosen.includes(o.value)}
                            onCheckedChange={(checked) => toggleMultiple(q.key, o.value, checked === true)}
                          />
                          <Label htmlFor={id} className="font-normal">
                            {o.label.es}
                          </Label>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <RadioGroup value={chosen[0] ?? ''} onValueChange={(value) => setSingle(q.key, value)} className="gap-1.5">
                    {q.options.map((o) => {
                      const id = `${ids}-${q.key}-${o.value}`;
                      return (
                        <div key={o.value} className="flex items-center gap-2">
                          <RadioGroupItem id={id} value={o.value} />
                          <Label htmlFor={id} className="font-normal">
                            {o.label.es}
                          </Label>
                        </div>
                      );
                    })}
                  </RadioGroup>
                )}
              </fieldset>
            );
          })}
        </CardContent>
      </Card>

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Cómo probar</CardTitle>
            <CardDescription>País: {countryName || 'sin elegir'}. La prueba no guarda nada.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-lang`}>Idioma de la respuesta</Label>
              <Select value={language} onValueChange={(value) => setLanguage(value === 'en' ? 'en' : 'es')}>
                <SelectTrigger id={`${ids}-lang`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="es">Español</SelectItem>
                  <SelectItem value="en">Inglés</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-start justify-between gap-4 rounded-lg border border-border p-3">
              <div>
                <Label htmlFor={`${ids}-ai`}>Consultar a la IA</Label>
                <p className="text-sm text-muted-foreground">
                  Cada prueba con IA tiene costo. Apagado, sale por puntaje y no cuesta.
                </p>
              </div>
              <Switch id={`${ids}-ai`} checked={useAi} onCheckedChange={setUseAi} />
            </div>

            {useAi && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor={`${ids}-model`}>Modelo</Label>
                  <Select value={model} onValueChange={(value) => isModel(value) && setModelChoice(value)}>
                    <SelectTrigger id={`${ids}-model`} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="sonnet">{MODEL_LABEL.sonnet}</SelectItem>
                      <SelectItem value="opus">{MODEL_LABEL.opus}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`${ids}-effort`}>Esfuerzo</Label>
                  <Select value={effort} onValueChange={(value) => isEffort(value) && setEffortChoice(value)}>
                    <SelectTrigger id={`${ids}-effort`} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">{EFFORT_LABEL.low}</SelectItem>
                      <SelectItem value="medium">{EFFORT_LABEL.medium}</SelectItem>
                      <SelectItem value="high">{EFFORT_LABEL.high}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {status && !status.aiEnabled && (
                  <p className="text-sm text-amber-700 sm:col-span-2">
                    La IA está apagada en este ambiente: la prueba saldrá por puntaje aunque la pidas con IA.
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <Button onClick={handleRun} disabled={!countryId || answers.length === 0 || preview.isPending}>
                {preview.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                {useAi ? 'Probar con IA' : 'Probar perfil'}
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setSelection({});
                  preview.reset();
                }}
                disabled={preview.isPending}
              >
                Limpiar
              </Button>
            </div>
            {answers.length === 0 && (
              <p className="text-sm text-muted-foreground">Marca al menos una respuesta para probar.</p>
            )}
          </CardContent>
        </Card>

        {result && (
          <Card aria-live="polite">
            <CardHeader>
              <CardTitle>Lo que recomendaría</CardTitle>
              <CardDescription>{SOURCE_TEXT[result.source]}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {result.summary && <p className="text-sm">{result.summary}</p>}

              {result.picks.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No salió ningún producto: en este país no hay productos del catálogo que se puedan recomendar.
                </p>
              ) : (
                <ol className="space-y-3">
                  {result.picks.map((pick, index) => (
                    <li key={`${pick.groupKey}-${index}`} className="rounded-lg border border-border p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={pick.tier === 'top' ? 'default' : 'outline'}>
                          {pick.tier === 'top' ? 'Opción principal' : 'También'}
                        </Badge>
                        <Badge variant={pick.source === 'ai' ? 'info' : 'secondary'}>
                          {pick.source === 'ai' ? 'IA' : 'Puntaje'}
                        </Badge>
                      </div>
                      <p className="mt-2 text-sm font-medium">{pick.groupName || pick.productName}</p>
                      <p className="text-xs text-muted-foreground">
                        {pick.productCode} · {pick.productName}
                        {pick.variants > 1 ? ` · ${pick.variants} sabores` : ''}
                      </p>
                      {pick.reason && <p className="mt-2 text-sm">{pick.reason}</p>}
                      {pick.matchedTags.length > 0 && (
                        <p className="mt-2 text-xs text-muted-foreground">
                          Coincide con: {pick.matchedTags.map((tag) => tagLabels.get(tag) ?? tag).join(' · ')}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              )}

              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-border pt-3 text-sm">
                <dt className="text-muted-foreground">Productos que podían salir</dt>
                <dd className="text-right font-medium">
                  {result.catalog.products} en {result.catalog.groups} grupos
                </dd>
                {result.ai.asked && (
                  <>
                    <dt className="text-muted-foreground">Modelo</dt>
                    <dd className="text-right font-medium">{result.ai.model ?? '—'}</dd>
                    <dt className="text-muted-foreground">Costo de la consulta</dt>
                    <dd className="text-right font-medium">{formatUsd(result.ai.costUsd)}</dd>
                    <dt className="text-muted-foreground">Tiempo</dt>
                    <dd className="text-right font-medium">
                      {result.ai.durationMs === null ? '—' : `${(result.ai.durationMs / 1000).toFixed(1)} s`}
                    </dd>
                    <dt className="text-muted-foreground">Grupos enviados a la IA</dt>
                    <dd className="text-right font-medium">{result.catalog.sentToAi}</dd>
                  </>
                )}
              </dl>
              {aiErrorText(result.ai.error) && result.ai.error !== 'not_requested' && (
                <p className="text-sm text-amber-700">{aiErrorText(result.ai.error)}</p>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
