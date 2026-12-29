'use client';

// Admin › Evaluación de salud — catálogo de salud (mig 245 del API, permiso quiz:manage).
//
// Dirección (28-dic-2026) pidió volver a mostrar la Evaluación de salud y que recomiende
// 3 productos DIFERENTES. La evaluación solo recomienda lo que está en este catálogo
// (nunca souvenirs) y solo UN producto por grupo de sabores (nunca tres sabores iguales).
// Aquí Marketing mantiene esa lista: qué se recomienda, en qué grupo va cada producto y
// para qué objetivos sirve; y se prueba un perfil para ver qué saldría.
//
// Pantalla con tabla → todo el ancho (regla de separación lateral del admin).

import { Suspense, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ArrowDownTrayIcon, ArrowUpTrayIcon, HeartIcon, MagnifyingGlassIcon, PlusIcon } from '@heroicons/react/24/outline';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { HealthCatalogAddDialog } from '@/components/admin/health/HealthCatalogAddDialog';
import {
  HealthCatalogEditDialog,
  NEW_CATALOG_VALUES,
  type HealthCatalogEditTarget,
} from '@/components/admin/health/HealthCatalogEditDialog';
import { HealthCatalogImportDialog } from '@/components/admin/health/HealthCatalogImportDialog';
import { HealthCatalogTable } from '@/components/admin/health/HealthCatalogTable';
import { HealthPreviewPanel } from '@/components/admin/health/HealthPreviewPanel';
import { buildCsv, downloadCsv, fileDateStamp } from '@/components/admin/products/lib/csv';
import { PermissionGuard } from '@/components/auth';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useActiveCountries } from '@/hooks/useConfig';
import {
  useHealthCatalog,
  useHealthEvalStatus,
  useHealthQuestions,
  useRemoveHealthCatalogItem,
} from '@/hooks/useHealthCatalog';
import { apiErrorMessage } from '@/lib/api-error';
import {
  catalogInputFromRow,
  catalogSummary,
  filterCatalogRows,
  formatUsd,
  goalTagLabels,
  isHealthPending,
  MIN_ELIGIBLE_GROUPS,
} from '@/lib/health/catalog-admin';
import { catalogSheetHeaders, catalogSheetRows } from '@/lib/health/catalog-sheet';
import type { HealthCatalogRow, HealthEvalStatus, HealthProductOption } from '@/types/health-catalog';

export default function EvaluacionSaludPage() {
  return (
    <PermissionGuard permissions={['quiz:manage']}>
      <Suspense fallback={<PageSkeleton />}>
        <EvaluacionSaludContent />
      </Suspense>
    </PermissionGuard>
  );
}

function PageSkeleton() {
  return (
    <div className="space-y-4 px-4 py-8 sm:px-6 lg:px-8">
      <Skeleton className="h-10 w-72" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="space-y-1">
        <p className="font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{children}</p>
      </CardContent>
    </Card>
  );
}

function StatusTile({ label, value, detail }: { label: string; value: React.ReactNode; detail: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <div className="mt-1 text-lg font-semibold">{value}</div>
      <p className="mt-1 text-sm text-muted-foreground">{detail}</p>
    </div>
  );
}

const MODEL_NAME: Record<string, string> = { sonnet: 'Sonnet 5.6', opus: 'Opus 5.6' };
const EFFORT_NAME: Record<string, string> = { low: 'bajo', medium: 'medio', high: 'alto' };

function StatusTiles({ status }: { status: HealthEvalStatus }) {
  const spend = status.spendToday;
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <StatusTile
        label="Evaluación de salud"
        value={
          <Badge variant={status.healthEnabled ? 'success' : 'secondary'}>
            {status.healthEnabled ? 'Encendida' : 'Apagada'}
          </Badge>
        }
        detail={
          status.healthEnabled
            ? 'El sitio muestra la evaluación nueva en /salud y la liga de cada distribuidor.'
            : 'El sitio sigue mostrando el quiz anterior. El catálogo se puede preparar desde ahora.'
        }
      />
      <StatusTile
        label="Inteligencia artificial"
        value={
          <Badge variant={status.aiEnabled ? 'success' : 'secondary'}>{status.aiEnabled ? 'Encendida' : 'Apagada'}</Badge>
        }
        detail={
          status.aiEnabled
            ? `Modelo ${MODEL_NAME[status.model] ?? status.model}, esfuerzo ${EFFORT_NAME[status.effort] ?? status.effort}. Si tarda más de ${Math.round(status.timeoutMs / 1000)} s, sale por puntaje.`
            : 'Las recomendaciones salen por puntaje (los objetivos marcados en cada producto).'
        }
      />
      <StatusTile
        label="Gasto de IA de hoy"
        value={spend ? formatUsd(spend.usd) : '—'}
        detail={
          spend
            ? `${spend.sessions} ${spend.sessions === 1 ? 'evaluación' : 'evaluaciones'} con IA. Tope diario: ${formatUsd(spend.budgetUsd)}; al llegar, el resto del día sale por puntaje.`
            : 'Sin datos todavía.'
        }
      />
    </div>
  );
}

function EvaluacionSaludContent() {
  const status = useHealthEvalStatus();
  const questionsQuery = useHealthQuestions();
  const countriesQuery = useActiveCountries();
  const remove = useRemoveHealthCatalogItem();

  const countries = useMemo(() => countriesQuery.data ?? [], [countriesQuery.data]);
  const [chosenCountryId, setChosenCountryId] = useState<string | null>(null);
  // Mientras no se elija otro, México (o el primero que haya).
  const countryId = chosenCountryId ?? countries.find((c) => c.code === 'MX')?.id ?? countries[0]?.id ?? null;
  const country = countries.find((c) => c.id === countryId);

  const migrationPending = status.data?.migrationApplied === false;
  const catalog = useHealthCatalog(countryId, !migrationPending);
  const pending = migrationPending || isHealthPending(catalog.error);

  const questions = useMemo(() => questionsQuery.data ?? [], [questionsQuery.data]);
  const tagLabels = useMemo(() => goalTagLabels(questions), [questions]);
  const rows = useMemo(() => catalog.data ?? [], [catalog.data]);
  const summary = useMemo(() => catalogSummary(rows), [rows]);
  const groups = useMemo(() => {
    const byKey = new Map<string, string | null>();
    for (const r of rows) if (!byKey.get(r.groupKey)) byKey.set(r.groupKey, r.groupName);
    return [...byKey.entries()].map(([key, name]) => ({ key, name })).sort((a, b) => a.key.localeCompare(b.key));
  }, [rows]);

  const [search, setSearch] = useState('');
  const visibleRows = useMemo(() => filterCatalogRows(rows, search), [rows, search]);

  const [addOpen, setAddOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editing, setEditing] = useState<HealthCatalogEditTarget | null>(null);
  const [removing, setRemoving] = useState<HealthCatalogRow | null>(null);

  const handlePick = (product: HealthProductOption) => {
    setAddOpen(false);
    setEditing({
      productId: product.productId,
      code: product.code,
      name: product.name,
      isNew: true,
      values: { ...NEW_CATALOG_VALUES, goalTags: [] },
    });
  };

  const handleEdit = (row: HealthCatalogRow) =>
    setEditing({
      productId: row.productId,
      code: row.code,
      name: row.name,
      isNew: false,
      values: catalogInputFromRow(row),
    });

  const handleRemove = async () => {
    if (!removing) return;
    try {
      await remove.mutateAsync(removing.productId);
      toast.success(`${removing.code} ya no está en el catálogo de salud`);
      setRemoving(null);
    } catch (error) {
      toast.error(apiErrorMessage(error, 'No se pudo quitar el producto'));
    }
  };

  const handleDownload = () => {
    downloadCsv(buildCsv(catalogSheetHeaders(), catalogSheetRows(rows)), `catalogo-salud-${fileDateStamp()}.csv`);
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-gray-50">
      <div className="bg-gradient-to-r from-[#3E667D] to-[#0A4B94] text-white">
        <div className="px-4 py-6 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <HeartIcon className="h-8 w-8 shrink-0" />
            <h1 className="text-2xl font-bold sm:text-3xl">Evaluación de salud</h1>
          </div>
          <p className="mt-1 text-sm text-white/80 sm:text-base">
            Qué productos recomienda la evaluación, en qué grupo de sabores va cada uno y para qué objetivos sirve.
          </p>
        </div>
      </div>

      <div className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        {status.isPending ? (
          <Skeleton className="h-28 w-full" />
        ) : status.isError ? (
          <Notice title="No se pudo consultar el estado de la evaluación">
            {apiErrorMessage(status.error, 'Intenta de nuevo en un momento.')}
          </Notice>
        ) : (
          <StatusTiles status={status.data} />
        )}

        {pending ? (
          <Notice title="Falta preparar la base de datos">
            El catálogo de salud necesita la migración 245, que aplica Sistemas. Mientras tanto el sitio sigue con
            el quiz anterior y aquí no hay nada que capturar.
          </Notice>
        ) : (
          <Tabs defaultValue="catalogo">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <TabsList>
                <TabsTrigger value="catalogo">Catálogo</TabsTrigger>
                <TabsTrigger value="probar">Probar un perfil</TabsTrigger>
              </TabsList>
              <div className="w-full space-y-1.5 sm:w-64">
                <Label htmlFor="health-country">País</Label>
                <Select value={countryId ?? ''} onValueChange={setChosenCountryId} disabled={countries.length === 0}>
                  <SelectTrigger id="health-country" className="w-full bg-card">
                    <SelectValue placeholder={countriesQuery.isPending ? 'Cargando…' : 'Elige un país'} />
                  </SelectTrigger>
                  <SelectContent>
                    {countries.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <TabsContent value="catalogo" className="mt-4">
              <Card>
                <CardHeader>
                  <CardTitle>Catálogo de salud</CardTitle>
                  <CardDescription>
                    La lista es la misma para todos los países; el precio, la diferencia y las existencias son de{' '}
                    {country?.name ?? 'el país elegido'}.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="relative w-full sm:w-80">
                      <Label htmlFor="health-search" className="sr-only">
                        Buscar en el catálogo
                      </Label>
                      <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        id="health-search"
                        value={search}
                        placeholder="Buscar por clave, nombre, grupo o sabor"
                        className="pl-9"
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" onClick={handleDownload} disabled={rows.length === 0}>
                        <ArrowDownTrayIcon className="h-4 w-4" />
                        Descargar
                      </Button>
                      <Button variant="outline" onClick={() => setImportOpen(true)} disabled={questions.length === 0}>
                        <ArrowUpTrayIcon className="h-4 w-4" />
                        Cargar lista
                      </Button>
                      <Button onClick={() => setAddOpen(true)} disabled={questions.length === 0}>
                        <PlusIcon className="h-4 w-4" />
                        Agregar producto
                      </Button>
                    </div>
                  </div>

                  {catalog.isPending ? (
                    <div className="space-y-2">
                      <Skeleton className="h-10 w-full" />
                      <Skeleton className="h-10 w-full" />
                      <Skeleton className="h-10 w-full" />
                    </div>
                  ) : catalog.isError ? (
                    <p className="text-sm text-destructive">
                      {apiErrorMessage(catalog.error, 'No se pudo consultar el catálogo de salud')}
                    </p>
                  ) : rows.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-border p-8 text-center">
                      <p className="font-medium">El catálogo está vacío</p>
                      <p className="mx-auto mt-1 max-w-xl text-sm text-muted-foreground">
                        Mientras esté vacío la evaluación no tiene qué recomendar. Carga la lista que marcó Marketing
                        o agrega los productos uno por uno.
                      </p>
                    </div>
                  ) : (
                    <>
                      <p className="text-sm text-muted-foreground" aria-live="polite">
                        {summary.products} {summary.products === 1 ? 'producto' : 'productos'} en el catálogo;{' '}
                        {summary.eligible} se {summary.eligible === 1 ? 'puede' : 'pueden'} recomendar hoy en{' '}
                        {country?.name ?? 'este país'}, en {summary.eligibleGroups}{' '}
                        {summary.eligibleGroups === 1 ? 'grupo' : 'grupos'}.
                      </p>
                      {summary.eligibleGroups < MIN_ELIGIBLE_GROUPS && (
                        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800" role="alert">
                          Hacen falta al menos {MIN_ELIGIBLE_GROUPS} grupos distintos que se puedan recomendar para que
                          la evaluación dé sus 3 opciones en este país.
                        </p>
                      )}
                      {visibleRows.length === 0 ? (
                        <p className="text-sm text-muted-foreground">Ningún producto coincide con la búsqueda.</p>
                      ) : (
                        <HealthCatalogTable
                          rows={visibleRows}
                          tagLabels={tagLabels}
                          onEdit={handleEdit}
                          onRemove={setRemoving}
                        />
                      )}
                    </>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="probar" className="mt-4">
              {questionsQuery.isPending ? (
                <Skeleton className="h-64 w-full" />
              ) : questionsQuery.isError ? (
                <Notice title="No se pudieron consultar las preguntas">
                  {apiErrorMessage(questionsQuery.error, 'Intenta de nuevo en un momento.')}
                </Notice>
              ) : (
                <HealthPreviewPanel
                  countryId={countryId}
                  countryName={country?.name ?? ''}
                  questions={questions}
                  status={status.data}
                />
              )}
            </TabsContent>
          </Tabs>
        )}
      </div>

      <HealthCatalogAddDialog open={addOpen} onOpenChange={setAddOpen} onPick={handlePick} />
      <HealthCatalogImportDialog open={importOpen} onOpenChange={setImportOpen} questions={questions} />
      <HealthCatalogEditDialog target={editing} onClose={() => setEditing(null)} questions={questions} groups={groups} />
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(null)}
        title="Quitar del catálogo de salud"
        description={
          removing
            ? `${removing.code} · ${removing.name} dejará de recomendarse en la evaluación. El producto no se toca: sigue igual en la tienda y en caja.`
            : undefined
        }
        confirmLabel="Quitar"
        destructive
        isPending={remove.isPending}
        onConfirm={handleRemove}
      />
    </div>
  );
}
