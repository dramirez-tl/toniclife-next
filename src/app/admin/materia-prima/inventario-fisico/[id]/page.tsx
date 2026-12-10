'use client';

// Materia Prima › Inventario físico › ficha de un inventario.
//
// En captura: se suben los renglones contados (plantilla de Excel o a mano), se
// revisa contra la existencia de ese momento y, con permiso, se aplica: ahí es
// cuando las existencias quedan como se contó (un movimiento de ajuste). Aplicado
// o cancelado, la ficha es solo de consulta.

import { Suspense, useCallback, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftIcon,
  ArrowPathIcon,
  CheckBadgeIcon,
  ClipboardDocumentCheckIcon,
  DocumentMagnifyingGlassIcon,
  ExclamationTriangleIcon,
  NoSymbolIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { rawMaterialKeys, useApplyRawCount, useCancelRawCount, useRawCount } from '@/hooks/useRawMaterials';
import { rawMaterialsService } from '@/services/rawMaterials.service';
import { formatDay, formatInstant, rawErrorCode, rawErrorMessage } from '@/lib/raw-materials';
import type { RawCountDetail, RawCountLine } from '@/types/raw-materials';
import {
  RawMaterialsScreen,
  RawNotice,
  type RawScreenContext,
} from '@/components/raw-materials/RawMaterialsScreen';
import { MovementDetailDialog } from '@/components/raw-materials/MovementDetailDialog';
import {
  COUNTS_PATH,
  COUNT_SCOPE_LABELS,
  CountStatusPill,
} from '@/components/raw-materials/CountBits';
import { CountExcelImport } from '@/components/raw-materials/CountExcelImport';
import {
  COUNT_MANUAL_ANCHOR,
  CountManualLine,
  type CountLineSeed,
} from '@/components/raw-materials/CountManualLine';
import { CountLinesTable } from '@/components/raw-materials/CountLinesTable';

const formatNumber = (n: number) => n.toLocaleString('es-MX');
const plural = (n: number, one: string, many: string) => `${formatNumber(n)} ${n === 1 ? one : many}`;

const httpStatus = (err: unknown): number | undefined =>
  (err as { response?: { status?: number } } | null)?.response?.status;

export default function InventarioFisicoFichaPage() {
  return (
    <Suspense>
      <RawMaterialsScreen
        title="Inventario físico"
        subtitle="Captura el conteo, revisa las diferencias y aplícalo"
        icon={ClipboardDocumentCheckIcon}
        showWarehouse={false}
      >
        {(ctx) => <CountDetail ctx={ctx} />}
      </RawMaterialsScreen>
    </Suspense>
  );
}

function CountDetail({ ctx }: { ctx: RawScreenContext }) {
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === 'string' ? params.id : null;
  const { data: count, isLoading, error, refetch, isFetching } = useRawCount(id);

  const refresh = useCallback(async () => {
    const result = await refetch();
    if (result.error) {
      toast.error(rawErrorMessage(result.error, 'No se pudo actualizar. Revisa tu conexión y vuelve a intentar.'));
    }
  }, [refetch]);

  if (!count) {
    if (isLoading) return <DetailSkeleton />;
    return <CountLoadError error={error} onRetry={refresh} retrying={isFetching} />;
  }

  // key: otro inventario u otro estado = la ficha empieza en limpio (sin
  // diálogos abiertos ni filtros de la vista anterior).
  return (
    <CountView
      key={`${count.id}-${count.status}`}
      ctx={ctx}
      count={count}
      isRefreshing={isFetching}
      onRefresh={refresh}
    />
  );
}

// ---------------------------------------------------------------------------
// Ficha
// ---------------------------------------------------------------------------

function CountView({
  ctx,
  count,
  isRefreshing,
  onRefresh,
}: {
  ctx: RawScreenContext;
  count: RawCountDetail;
  isRefreshing: boolean;
  onRefresh: () => Promise<void>;
}) {
  const queryClient = useQueryClient();
  const [seed, setSeed] = useState<CountLineSeed | null>(null);
  const [loadingEditId, setLoadingEditId] = useState<string | null>(null);
  const [applyOpen, setApplyOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [movementId, setMovementId] = useState<string | null>(null);

  const isDraft = count.status === 'draft';
  const isApplied = count.status === 'applied';
  const isCancelled = count.status === 'cancelled';
  const canCapture = isDraft && ctx.can.move;
  const currencyCode = ctx.warehouses.find((w) => w.id === count.warehouseId)?.currencyCode ?? '';

  /** Guarda en caché lo que devolvió aplicar o cancelar, para no ver un instante el estado anterior. */
  const showResult = (result: RawCountDetail) => {
    queryClient.setQueryData(rawMaterialKeys.count(result.id), result);
  };

  // Corregir un renglón: hace falta saber si el insumo lleva caducidad, y eso
  // no viene en el renglón; se pide la ficha del insumo y se abre el formulario.
  const startEdit = useCallback(
    async (line: RawCountLine) => {
      const lineId = line.id;
      if (!lineId) return;
      setLoadingEditId(lineId);
      try {
        const item = await queryClient.fetchQuery({
          queryKey: rawMaterialKeys.item(line.rawMaterialId),
          queryFn: () => rawMaterialsService.getItem(line.rawMaterialId),
          staleTime: 60 * 1000,
        });
        setSeed({
          key: `${lineId}-${Date.now()}`,
          lineId,
          item: {
            id: item.id,
            code: item.code,
            name: item.name,
            kind: item.kind,
            unit: item.unit,
            unitConfirmed: item.unitConfirmed,
            tracksExpiration: item.tracksExpiration,
          },
          lotNumber: line.lotNumber,
          expirationDate: line.expirationDate,
          countedQuantity: line.countedQuantity,
          unitCost: line.unitCost,
          notes: line.notes,
        });
        document.getElementById(COUNT_MANUAL_ANCHOR)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (err) {
        toast.error(rawErrorMessage(err, 'No se pudo abrir el renglón para corregirlo'));
      } finally {
        setLoadingEditId(null);
      }
    },
    [queryClient],
  );

  return (
    <div className="space-y-6">
      <CountHeader
        ctx={ctx}
        count={count}
        isRefreshing={isRefreshing}
        onRefresh={onRefresh}
        onCancel={isDraft && ctx.can.move ? () => setCancelOpen(true) : null}
      />

      {isDraft && count.scope === 'full' && (
        <div className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4">
          <ExclamationTriangleIcon className="mt-0.5 h-6 w-6 shrink-0 text-amber-700" />
          <div className="text-sm text-amber-900">
            <p className="font-semibold">Este inventario es COMPLETO: se cuenta todo el almacén.</p>
            <p className="mt-0.5">
              Al aplicarlo, todo lote con existencia que no esté en el conteo quedará en cero.{' '}
              {count.totals.uncountedLots > 0
                ? `En este momento ${count.totals.uncountedLots === 1 ? 'hay 1 lote' : `hay ${formatNumber(count.totals.uncountedLots)} lotes`} con existencia sin contar (abajo, filtro «Sin contar»).`
                : 'En este momento no hay lotes con existencia sin contar.'}
            </p>
          </div>
        </div>
      )}

      {isApplied && <AppliedCard count={count} onOpenMovement={setMovementId} />}

      {isCancelled && (
        <div className="flex items-start gap-3 rounded-lg border border-gray-300 bg-gray-100 p-4">
          <NoSymbolIcon className="mt-0.5 h-6 w-6 shrink-0 text-gray-600" />
          <div className="text-sm text-gray-800">
            <p className="font-semibold">Este inventario se canceló{count.cancelledAt ? ` el ${formatInstant(count.cancelledAt)}` : ''}.</p>
            <p className="mt-0.5">
              Lo capturado no cambió ninguna existencia y ya no se puede aplicar. Para contar de nuevo, abre un
              inventario nuevo desde la lista.
            </p>
          </div>
        </div>
      )}

      {isDraft &&
        (canCapture ? (
          <>
            <CountExcelImport
              countId={count.id}
              warehouseId={count.warehouseId}
              capturedLines={count.totals.lines}
            />
            <CountManualLine
              countId={count.id}
              warehouseId={count.warehouseId}
              currencyCode={currencyCode}
              today={ctx.today}
              captured={count.lines}
              seed={seed}
              onSeedDone={() => setSeed(null)}
            />
          </>
        ) : (
          <RawNotice
            title="Tu usuario puede consultar este inventario, pero no capturarlo"
            text="La captura la hace el personal del almacén. Si te toca capturar, pide a Sistemas que te dé ese permiso."
          />
        ))}

      <CountLinesTable
        count={count}
        currencyCode={currencyCode}
        today={ctx.today}
        canEdit={canCapture}
        onEdit={startEdit}
        editingLineId={seed?.lineId ?? null}
        loadingEditId={loadingEditId}
        isRefreshing={isRefreshing}
        onRefresh={onRefresh}
      />

      {isDraft && <ApplyPanel count={count} canApply={ctx.can.adjust} onApply={() => setApplyOpen(true)} />}

      {applyOpen && (
        <ApplyDialog
          count={count}
          onClose={() => setApplyOpen(false)}
          onRefresh={onRefresh}
          onApplied={showResult}
        />
      )}
      {cancelOpen && (
        <CancelDialog count={count} onClose={() => setCancelOpen(false)} onRefresh={onRefresh} onCancelled={showResult} />
      )}

      <MovementDetailDialog
        movementId={movementId}
        onClose={() => setMovementId(null)}
        canCancel={false}
        wasteLabels={ctx.wasteLabels}
        onOpenMovement={setMovementId}
      />
    </div>
  );
}

function CountHeader({
  ctx,
  count,
  isRefreshing,
  onRefresh,
  onCancel,
}: {
  ctx: RawScreenContext;
  count: RawCountDetail;
  isRefreshing: boolean;
  onRefresh: () => Promise<void>;
  /** null = no se puede cancelar (ya no está en captura o falta permiso). */
  onCancel: (() => void) | null;
}) {
  const otherWarehouse = count.warehouseId !== ctx.warehouse.id;
  const scopeText =
    count.status === 'draft'
      ? count.scope === 'full'
        ? 'Se cuenta todo el almacén.'
        : 'Solo se ajustan los lotes que se capturen; lo demás no se toca.'
      : count.status === 'applied'
        ? count.scope === 'full'
          ? 'Se contó todo el almacén: los lotes que no estaban en el conteo quedaron en cero.'
          : 'Solo se ajustaron los lotes capturados.'
        : null;

  return (
    <div className="space-y-3">
      <Link
        href={COUNTS_PATH}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
      >
        <ArrowLeftIcon className="h-4 w-4" />
        Volver a la lista de inventarios
      </Link>

      <Card className="py-0">
        <CardContent className="space-y-4 p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm text-gray-600">Inventario físico</p>
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="font-mono text-2xl font-bold text-gray-900">{count.folio}</h2>
                <CountStatusPill status={count.status} />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={onRefresh} disabled={isRefreshing}>
                <ArrowPathIcon className={isRefreshing ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} />
                Actualizar
              </Button>
              {onCancel && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={onCancel}
                  className="border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800"
                >
                  <XMarkIcon className="h-4 w-4" />
                  Cancelar inventario
                </Button>
              )}
            </div>
          </div>

          <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">
            <HeaderFact label="Almacén">
              <span className="font-medium text-gray-900">{count.warehouseName}</span>
              {otherWarehouse && (
                <span className="mt-0.5 block text-xs text-amber-800">
                  No es el almacén que tienes elegido ({ctx.warehouse.name}).
                </span>
              )}
            </HeaderFact>
            <HeaderFact label="Alcance">
              <span className="font-medium text-gray-900">{COUNT_SCOPE_LABELS[count.scope]}</span>
              {scopeText && <span className="mt-0.5 block text-xs text-gray-600">{scopeText}</span>}
            </HeaderFact>
            <HeaderFact label="Fecha del conteo">
              <span className="font-medium text-gray-900">{formatDay(count.countedOn)}</span>
            </HeaderFact>
            <HeaderFact label="Lo abrió">
              <span className="font-medium text-gray-900">{count.createdByName ?? 'Sin dato'}</span>
              <span className="mt-0.5 block text-xs text-gray-600">{formatInstant(count.createdAt)}</span>
            </HeaderFact>
          </dl>

          {count.notes && (
            <div className="rounded-md border border-border bg-gray-50 p-3">
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500">Notas</p>
              <p className="mt-0.5 whitespace-pre-line break-words text-sm text-gray-800">{count.notes}</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function HeaderFact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</dt>
      <dd className="mt-0.5 text-sm">{children}</dd>
    </div>
  );
}

function AppliedCard({
  count,
  onOpenMovement,
}: {
  count: RawCountDetail;
  onOpenMovement: (id: string) => void;
}) {
  const movement = count.movement;
  return (
    <Card className="border-emerald-200 py-0">
      <CardContent className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100">
            <CheckBadgeIcon className="h-5 w-5 text-emerald-700" />
          </div>
          <div className="min-w-0 text-sm">
            <p className="text-base font-semibold text-gray-900">Inventario aplicado</p>
            <p className="text-gray-700">
              Lo aplicó {count.appliedByName ?? 'un usuario sin nombre registrado'}
              {count.appliedAt ? ` el ${formatInstant(count.appliedAt)}` : ''}. Las existencias quedaron como se contó.
            </p>
            <p className="mt-1 text-gray-600">
              Un inventario aplicado ya no se edita ni se cancela: si algo quedó mal, se corrige con otro inventario
              físico.
            </p>
          </div>
        </div>
        {movement ? (
          <Button type="button" variant="outline" onClick={() => onOpenMovement(movement.id)} className="shrink-0">
            <DocumentMagnifyingGlassIcon className="h-5 w-5" />
            Ver el movimiento de ajuste {movement.folio}
          </Button>
        ) : (
          <p className="shrink-0 rounded-md bg-gray-100 px-3 py-2 text-sm text-gray-700">
            No hubo diferencias: no se generó movimiento de ajuste.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Aplicar
// ---------------------------------------------------------------------------

function ApplyPanel({
  count,
  canApply,
  onApply,
}: {
  count: RawCountDetail;
  canApply: boolean;
  onApply: () => void;
}) {
  const empty = count.totals.lines === 0;
  return (
    <Card className="py-0">
      <CardContent className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-gray-900">Aplicar el inventario</h2>
          <p className="max-w-[80ch] text-sm text-gray-600">
            Al aplicar, las existencias del almacén quedan como se contó y se guarda un movimiento de ajuste con las
            diferencias. Hazlo cuando la captura esté completa y revisada: no se puede deshacer.
          </p>
          {empty ? (
            <p className="mt-2 text-sm font-medium text-amber-800">
              Todavía no hay renglones capturados: no hay nada que aplicar.
            </p>
          ) : (
            !canApply && (
              <p className="mt-2 text-sm font-medium text-gray-800">
                Tu usuario captura el conteo, pero aplicarlo le toca a Sistemas o a administración. Avísales cuando
                esté completo y revisado.
              </p>
            )
          )}
        </div>
        {canApply && (
          <Button type="button" size="lg" onClick={onApply} disabled={empty} className="shrink-0">
            <CheckBadgeIcon className="h-5 w-5" />
            Aplicar inventario
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function ApplyDialog({
  count,
  onClose,
  onRefresh,
  onApplied,
}: {
  count: RawCountDetail;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onApplied: (result: RawCountDetail) => void;
}) {
  const applyCount = useApplyRawCount();
  const [typed, setTyped] = useState('');
  const { totals } = count;
  const isFull = count.scope === 'full';
  const folioMatches = typed.trim().toUpperCase() === count.folio.trim().toUpperCase();
  const busy = applyCount.isPending;

  const confirm = async () => {
    if (!folioMatches || totals.lines === 0) return;
    try {
      const result = await applyCount.mutateAsync({ id: count.id, expectedAdjustments: totals.adjustments });
      toast.success(
        totals.adjustments === 0
          ? `Inventario ${count.folio} aplicado: no hubo diferencias.`
          : `Inventario ${count.folio} aplicado: ${plural(totals.adjustments, 'lote ajustado', 'lotes ajustados')}.`,
      );
      onClose();
      onApplied(result);
    } catch (err) {
      if (rawErrorCode(err) === 'RAW_MATERIAL_COUNT_CHANGED') {
        toast.warning(
          'Las existencias o el conteo cambiaron mientras revisabas. No se aplicó nada: revisa de nuevo las diferencias y vuelve a aplicar.',
          { duration: 10000 },
        );
        onClose();
        void onRefresh();
        return;
      }
      toast.error(rawErrorMessage(err, 'No se pudo aplicar el inventario'));
      // 409 = el inventario ya no está como se ve aquí (aplicado, cancelado…).
      if (httpStatus(err) === 409) {
        onClose();
        void onRefresh();
      }
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Aplicar el inventario {count.folio}</DialogTitle>
          <DialogDescription>
            Las existencias de {count.warehouseName} quedarán como se contó.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 text-sm">
          {totals.adjustments === 0 ? (
            <p className="rounded-md border border-border bg-gray-50 p-3 text-gray-800">
              Lo contado coincide con lo que dice el sistema ({plural(totals.lines, 'renglón capturado', 'renglones capturados')}
              ). No se moverá ninguna existencia; el inventario quedará registrado como aplicado.
            </p>
          ) : (
            <ul className="space-y-1.5 rounded-md border border-border bg-gray-50 p-3 text-gray-800">
              <li>
                <strong>{plural(totals.adjustments, 'lote cambia', 'lotes cambian')} de existencia.</strong>
              </li>
              <li className="text-emerald-800">
                {plural(totals.increases, 'sube', 'suben')}
                {totals.newLots > 0
                  ? ` (${totals.newLots === 1 ? '1 es lote nuevo' : `${formatNumber(totals.newLots)} son lotes nuevos`} que se da${totals.newLots === 1 ? '' : 'n'} de alta)`
                  : ''}
                .
              </li>
              <li className="text-red-800">
                {plural(totals.decreases, 'baja', 'bajan')}
                {isFull && totals.uncountedLots > 0
                  ? ` (${totals.uncountedLots === 1 ? '1 es un lote sin contar que queda' : `${formatNumber(totals.uncountedLots)} son lotes sin contar que quedan`} en cero)`
                  : ''}
                .
              </li>
              <li className="text-gray-600">
                {plural(totals.matches, 'renglón coincide y no cambia', 'renglones coinciden y no cambian')}.
              </li>
            </ul>
          )}

          {isFull && totals.uncountedLots > 0 && (
            <p className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-900">
              <ExclamationTriangleIcon className="mt-0.5 h-5 w-5 shrink-0" />
              <span>
                Inventario completo: {plural(totals.uncountedLots, 'lote', 'lotes')} con existencia que no se{' '}
                {totals.uncountedLots === 1 ? 'contó quedará' : 'contaron quedarán'} en CERO. Si alguno sí está en el
                almacén, cierra esta ventana y captúralo antes de aplicar.
              </span>
            </p>
          )}

          <p className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-red-800">
            <ExclamationTriangleIcon className="mt-0.5 h-5 w-5 shrink-0" />
            <span>
              Esto no se puede deshacer. Si después hay que corregir algo, se hace con otro inventario físico.
            </span>
          </p>

          <div className="space-y-1.5">
            <Label htmlFor="mp-count-apply-folio">
              Para confirmar, escribe el folio del inventario: <span className="font-mono">{count.folio}</span>
            </Label>
            <Input
              id="mp-count-apply-folio"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              disabled={busy}
              placeholder={count.folio}
              className="font-mono uppercase placeholder:normal-case"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && folioMatches && !busy) void confirm();
              }}
            />
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Todavía no
          </Button>
          <Button type="button" onClick={confirm} disabled={!folioMatches || busy || totals.lines === 0}>
            {busy && <ArrowPathIcon className="h-4 w-4 animate-spin" />}
            {busy ? 'Aplicando…' : 'Aplicar inventario'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Cancelar
// ---------------------------------------------------------------------------

function CancelDialog({
  count,
  onClose,
  onRefresh,
  onCancelled,
}: {
  count: RawCountDetail;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onCancelled: (result: RawCountDetail) => void;
}) {
  const cancelCount = useCancelRawCount();
  const busy = cancelCount.isPending;

  const confirm = async () => {
    try {
      const result = await cancelCount.mutateAsync(count.id);
      toast.success(`Inventario ${count.folio} cancelado. No se movió ninguna existencia.`);
      onClose();
      onCancelled(result);
    } catch (err) {
      toast.error(rawErrorMessage(err, 'No se pudo cancelar el inventario'));
      if (httpStatus(err) === 409) {
        onClose();
        void onRefresh();
      }
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>¿Cancelar el inventario {count.folio}?</DialogTitle>
          <DialogDescription>
            {count.totals.lines > 0
              ? `Se descarta lo capturado (${plural(count.totals.lines, 'renglón', 'renglones')}).`
              : 'Todavía no tiene renglones capturados.'}{' '}
            No se mueve ninguna existencia.
          </DialogDescription>
        </DialogHeader>
        <p className="text-sm text-gray-700">
          Un inventario cancelado no se puede reabrir: para contar de nuevo se abre otro desde la lista.
        </p>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Seguir capturando
          </Button>
          <Button type="button" variant="destructive" onClick={confirm} disabled={busy}>
            {busy && <ArrowPathIcon className="h-4 w-4 animate-spin" />}
            {busy ? 'Cancelando…' : 'Cancelar inventario'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Carga y error
// ---------------------------------------------------------------------------

function CountLoadError({
  error,
  onRetry,
  retrying,
}: {
  error: unknown;
  onRetry: () => Promise<void>;
  retrying: boolean;
}) {
  const status = httpStatus(error);
  // 400 = el enlace no trae un identificador válido; para quien lo abre es lo mismo que «no existe».
  const notFound = !error || status === 404 || status === 400;
  const forbidden = status === 403;

  return (
    <div className="space-y-4">
      <RawNotice
        title={
          notFound
            ? 'No existe ese inventario'
            : forbidden
              ? 'No puedes ver este inventario'
              : 'No se pudo abrir el inventario'
        }
        text={
          notFound
            ? 'Puede que el enlace esté incompleto o mal copiado. Búscalo en la lista de inventarios.'
            : forbidden
              ? rawErrorMessage(error, 'Es de un almacén que tu usuario no tiene asignado. Si lo necesitas, pídelo a Sistemas.')
              : rawErrorMessage(error, 'Revisa tu conexión y vuelve a intentar. Si sigue igual, avisa a Sistemas.')
        }
      />
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline">
          <Link href={COUNTS_PATH}>
            <ArrowLeftIcon className="h-4 w-4" />
            Ir a la lista de inventarios
          </Link>
        </Button>
        {!notFound && !forbidden && (
          <Button type="button" onClick={onRetry} disabled={retrying}>
            <ArrowPathIcon className={retrying ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} />
            Volver a intentar
          </Button>
        )}
      </div>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Cargando el inventario">
      <Skeleton className="h-5 w-56" />
      <Skeleton className="h-40 w-full" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-24 w-full" />
        ))}
      </div>
      <Skeleton className="h-80 w-full" />
    </div>
  );
}
