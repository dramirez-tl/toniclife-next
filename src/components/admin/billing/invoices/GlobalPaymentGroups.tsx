'use client';

// GlobalPaymentGroups — Factura global POR FORMA DE PAGO (Contabilidad,
// 20-oct-2026, mig 164). La vista previa trae un grupo por forma de pago
// (efectivo, tarjeta, transferencia…); cada grupo se emite como su propia
// global con el previewHash del grupo. Se pueden desmarcar tickets: los
// desmarcados quedan "por facturar" y pueden entrar a otra global del mismo
// día y forma. Los tickets que ya están en una global viva no aparecen aquí
// (salen como excluidos "ya está en otra global").

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { ExclamationTriangleIcon, GlobeAltIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { useCreateGlobalInvoice } from '@/hooks/useBilling';
import { posKeys, useUpdateSalePaymentMethod } from '@/hooks/usePos';
import { posService } from '@/services/pos.service';
import { useAppSelector, selectUserPermissions, selectUserRoles } from '@/store';
import { Input } from '@/components/ui/input';
import { bulkFailures, canCorrectPaymentMethod, cleanReason, reasonIsEnough } from '@/lib/pos/payment-changes';
import { apiErrorMessage } from '@/lib/branches/branch-cash-register';
import { EditPaymentModal } from '@/components/admin/pos/EditPaymentModal';
import { isBillingErrorCode, isBillingFlowDisabled } from '@/lib/billing-error';
import { formatCurrency, getPaymentFormName, type GlobalConceptMode, type GlobalPreview, type GlobalPreviewGroup } from '@/types/billing';
import { InvoiceStatusBadge } from './InvoiceBadges';
import { globalBlockerLabel } from './labels';
import { formatIsoDate } from './useBranchTimezone';

type IncludedRow = GlobalPreview['included'][number];

/** Destinos del modo "Reasignar forma de pago": método del POS => grupo (c_FormaPago) al que pasa el ticket. */
const MOVE_TARGETS: Array<{ method: string; label: string; form: string }> = [
  { method: 'cash', label: 'Efectivo', form: '01' },
  { method: 'card', label: 'Tarjeta de débito', form: '28' },
  { method: 'credit', label: 'Tarjeta de crédito', form: '04' },
  { method: 'transfer', label: 'Transferencia', form: '03' },
  { method: 'deposit', label: 'Depósito', form: '03' },
  { method: 'mercado_pago', label: 'Mercado Pago', form: '06' },
  { method: 'undefined', label: 'Por definir', form: '99' },
];

interface GlobalPaymentGroupsProps {
  preview: GlobalPreview;
  branchId: string;
  date: string;
  conceptMode: GlobalConceptMode;
  canManage: boolean;
  flowDisabled: boolean;
  /** Tras emitir (o ante CFDI_GLOBAL_PREVIEW_STALE): volver a pedir la vista previa. */
  onRefresh: () => void;
  onFlowDisabled: () => void;
  onDiscard: (invoiceId: string) => void;
}

export function GlobalPaymentGroups({
  preview,
  branchId,
  date,
  conceptMode,
  canManage,
  flowDisabled,
  onRefresh,
  onFlowDisabled,
  onDiscard,
}: GlobalPaymentGroupsProps) {
  const create = useCreateGlobalInvoice();
  // Tickets desmarcados por forma de pago (ids). Se reinicia al cambiar la vista previa.
  const [excludedByForm, setExcludedByForm] = useState<Record<string, string[]>>({});
  const [confirmForm, setConfirmForm] = useState<string | null>(null);
  const [showItems, setShowItems] = useState<Record<string, boolean>>({});
  // Método de pago del CFDI global (Contabilidad, 3-nov-2026): PUE con la forma
  // real del grupo, o PPD con forma 99 como lo emitía el sistema anterior. Se
  // pregunta en cada emisión y siempre arranca en PUE.
  const [globalMethod, setGlobalMethod] = useState<'PUE' | 'PPD'>('PUE');

  // Definir la forma de pago de UN ticket del grupo 99 (modal compartido con
  // Reportes › Ventas); al guardar, la vista previa se vuelve a pedir y el
  // ticket aparece en el grupo de esa forma de pago.
  const [defining, setDefining] = useState<{ id: string; folio: string } | null>(null);
  const updatePayment = useUpdateSalePaymentMethod();
  const queryClient = useQueryClient();

  // Modo "Reasignar forma de pago" (Diego, 3-nov-2026): se marcan tickets de
  // cualquier grupo (y de "Por definir") y se mueven en bloque a otra forma de
  // pago o a "Por definir". Mientras está activo, las casillas son de
  // reasignación (no de emisión) y los botones de emitir se apagan.
  const [moveMode, setMoveMode] = useState(false);
  const [moveSel, setMoveSel] = useState<string[]>([]);
  const [moveTarget, setMoveTarget] = useState<string>('cash');
  const [moving, setMoving] = useState(false);
  // Motivo del cambio (obligatorio desde el 27-nov-2026): uno solo para todo el bloque.
  const [moveReason, setMoveReason] = useState('');
  const folioOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const g of preview.groups) for (const r of g.included) m.set(r.id, r.folio);
    for (const r of preview.excluded) m.set(r.id, r.folio);
    return m;
  }, [preview]);
  // Solo tickets POS (kind pos_sale) se pueden mover: el cambio de método es de
  // pos_sales y los pedidos web no lo tienen. La selección se poda contra la
  // vista previa vigente (un ticket que se facturó o entró a una global
  // mientras tanto deja de contar).
  const movableIds = useMemo(() => {
    const s = new Set<string>();
    for (const g of preview.groups) for (const r of g.included) if (r.kind === 'pos_sale') s.add(r.id);
    return s;
  }, [preview]);
  const moveSelLive = moveSel.filter((id) => movableIds.has(id));
  const hasOrders = preview.groups.some((g) => g.included.some((r) => r.kind === 'order'));
  const setMoveSelFor = (ids: readonly string[], keys: string[]) => {
    const scope = new Set(ids);
    const keep = new Set(keys);
    setMoveSel((prev) => [...prev.filter((id) => !scope.has(id)), ...ids.filter((id) => keep.has(id) && movableIds.has(id))]);
  };
  const exitMoveMode = () => {
    setMoveMode(false);
    setMoveSel([]);
    setMoveReason('');
  };
  const applyMove = async () => {
    const target = MOVE_TARGETS.find((t) => t.method === moveTarget);
    const ids = moveSelLive;
    if (!target || ids.length === 0 || !reasonIsEnough(moveReason)) return;
    setMoving(true);
    let failed: string[] = [];
    let failedIds: string[] = [];
    let ok = 0;
    let mixed = 0;
    // Un solo envío con un solo motivo (y un solo aviso a Sistemas y Contabilidad).
    // El API valida cada ticket por separado (facturado, pago mixto...) y regresa
    // lo que no se pudo mover sin detener el resto. En pago mixto solo redefine la
    // parte "Por definir" y la cabecera queda mixed: su grupo lo decide el cobro
    // mayor, no el destino elegido.
    try {
      const result = await posService.bulkSalePaymentMethod(ids, target.method, cleanReason(moveReason));
      ok = result.changed;
      mixed = result.results.filter((r) => r.ok && r.paymentMethod === 'mixed' && target.method !== 'mixed').length;
      failed = bulkFailures(result, (id) => folioOf.get(id) ?? id);
      failedIds = result.results.filter((r) => !r.ok).map((r) => r.saleId);
    } catch (err) {
      setMoving(false);
      toast.error(apiErrorMessage(err, 'No se pudieron mover los tickets'), { duration: 10000 });
      return;
    }
    setMoving(false);
    void queryClient.invalidateQueries({ queryKey: posKeys.sales() });
    void queryClient.invalidateQueries({ queryKey: ['billing'] });
    onRefresh();
    if (ok > 0) {
      toast.success(
        mixed > 0
          ? `${ok} ticket(s) actualizados a ${target.label}; ${mixed} con pago mixto: su grupo lo decide el cobro mayor`
          : `${ok} ticket(s) movido(s) a ${target.label}${target.method === 'undefined' ? '' : ` (grupo ${target.form})`}`,
      );
    }
    if (failed.length > 0) {
      toast.error(`${failed.length} ticket(s) no se movieron: ${failed.join(' · ')}`, { duration: 12000 });
      setMoveSel(failedIds);
    } else {
      exitMoveMode();
    }
  };
  const moveBar = moveMode ? (
    <Card className="border-[#3E667D]/40 bg-[#3E667D]/5">
      <CardContent className="space-y-2 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium text-gray-900">
            Reasignar forma de pago · {moveSelLive.length} ticket{moveSelLive.length === 1 ? '' : 's'} seleccionado{moveSelLive.length === 1 ? '' : 's'}
          </p>
          <Button variant="ghost" size="sm" onClick={exitMoveMode} disabled={moving}>
            Cancelar
          </Button>
        </div>
        <p className="text-xs text-gray-600">
          Marca tickets de cualquier grupo (o de &quot;Por definir&quot;) y elige a dónde moverlos. El cambio se guarda en la venta y el ticket pasa al grupo de esa forma de pago (si tiene pago mixto, al grupo de su cobro mayor).
          {hasOrders ? ' Los pedidos web no se mueven desde aquí.' : ''}
        </p>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Mover a">
          <span className="text-xs font-medium text-gray-700">Mover a:</span>
          {MOVE_TARGETS.map((t) => (
            <Button
              key={t.method}
              type="button"
              size="sm"
              variant="outline"
              aria-pressed={moveTarget === t.method}
              onClick={() => setMoveTarget(t.method)}
              className={moveTarget === t.method ? 'border-[#3E667D] bg-[#3E667D]/10 text-[#3E667D] hover:bg-[#3E667D]/10' : ''}
            >
              {t.label}{t.method === 'undefined' ? '' : ` · ${t.form}`}
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={moveReason}
            onChange={(e) => setMoveReason(e.target.value.slice(0, 500))}
            placeholder="Motivo del cambio (obligatorio, mínimo 10 caracteres)"
            aria-label="Motivo del cambio"
            className="h-9 min-w-[260px] flex-1 bg-white"
          />
          <Button
            size="sm"
            disabled={moveSelLive.length === 0 || moving || !reasonIsEnough(moveReason)}
            onClick={() => void applyMove()}
          >
            {moving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}
            Mover {moveSelLive.length > 0 ? moveSelLive.length : ''}
          </Button>
        </div>
      </CardContent>
    </Card>
  ) : null;
  const userRoles = useAppSelector(selectUserRoles);
  // Por el permiso pos:payment_method o los roles que ya lo hacían (el API valida igual).
  // Y solo para quien opera la facturación: con solo billing:read (consulta, 14-dic-2026)
  // esta pantalla no cambia nada, aunque el rol pueda corregir cobros en Reportes › Ventas.
  const userPermissions = useAppSelector(selectUserPermissions);
  const canDefinePayment = canManage && canCorrectPaymentMethod(userRoles, userPermissions);
  const definingModal = defining ? (
    <EditPaymentModal
      sale={{ id: defining.id, saleNumber: defining.folio, paymentMethod: 'undefined' }}
      hint="Al guardar, el ticket entra al grupo de la forma de pago elegida."
      isPending={updatePayment.isPending}
      onClose={() => setDefining(null)}
      onConfirm={(paymentMethod, reason, payments) =>
        updatePayment.mutate(
          { id: defining.id, paymentMethod, reason, payments },
          {
            onSuccess: () => {
              toast.success(`${defining.folio}: cobro definido; ya aparece en su forma de pago`);
              setDefining(null);
              onRefresh();
            },
            onError: (err) => {
              toast.error(apiErrorMessage(err, 'No se pudo definir la forma de pago'), { duration: 8000 });
            },
          },
        )
      }
    />
  ) : null;

  const dayBlocked = preview.blockers.some((b) => !preview.groups.some((g) => g.blockers.includes(b)));

  const columns: DataTableColumn<IncludedRow>[] = useMemo(
    () => [
      { key: 'folio', header: 'Folio', render: (r) => <span className="font-mono text-sm">{r.folio}<span className="ml-1 text-xs text-gray-500">{r.kind === 'order' ? 'pedido' : 'ticket'}</span></span> },
      { key: 'time', header: 'Hora', render: (r) => <span className="text-sm">{r.time}</span> },
      { key: 'customer', header: 'Cliente', render: (r) => <span className="text-sm text-gray-700">{r.customerName ?? 'Público en general'}</span> },
      { key: 'subtotal', header: 'Base', headerClassName: 'text-right', cellClassName: 'text-right', render: (r) => formatCurrency(r.subtotal) },
      { key: 'tax', header: 'IVA', headerClassName: 'text-right', cellClassName: 'text-right', render: (r) => formatCurrency(r.taxAmount) },
      { key: 'total', header: 'Total', headerClassName: 'text-right', cellClassName: 'text-right', render: (r) => <span className="font-medium">{formatCurrency(r.total)}</span> },
    ],
    [],
  );

  // Grupo 99 ("Por definir"): acción por fila para capturar la forma de pago real.
  const columns99: DataTableColumn<IncludedRow>[] = [
    ...columns,
    {
      key: 'define',
      header: '',
      cellClassName: 'text-right',
      render: (r) => (
        <Button
          size="sm"
          variant="outline"
          disabled={!canDefinePayment || moveMode || updatePayment.isPending}
          title={canDefinePayment ? undefined : 'Solo admin o Contabilidad pueden definir el cobro'}
          onClick={() => setDefining({ id: r.id, folio: r.folio })}
        >
          Definir forma de pago
        </Button>
      ),
    },
  ];

  const selectedOf = (g: GlobalPreviewGroup) => {
    const excluded = new Set(excludedByForm[g.paymentForm] ?? []);
    return g.included.filter((r) => !excluded.has(r.id));
  };

  const emit = async (g: GlobalPreviewGroup) => {
    const excludedIds = excludedByForm[g.paymentForm] ?? [];
    try {
      await create.mutateAsync({
        branchId,
        date,
        conceptMode,
        previewHash: g.previewHash,
        paymentForm: g.paymentForm,
        paymentMethod: globalMethod,
        ...(excludedIds.length > 0 ? { excludedIds } : {}),
      });
      setConfirmForm(null);
      setExcludedByForm((prev) => ({ ...prev, [g.paymentForm]: [] }));
      onRefresh();
    } catch (err) {
      setConfirmForm(null);
      if (isBillingFlowDisabled(err)) onFlowDisabled();
      if (isBillingErrorCode(err, 'CFDI_GLOBAL_PREVIEW_STALE')) {
        toast.info('Las ventas del día cambiaron desde la vista previa: se volvió a generar.');
        onRefresh();
      }
    }
  };

  const confirmGroup = preview.groups.find((g) => g.paymentForm === confirmForm) ?? null;
  const confirmSelected = confirmGroup ? selectedOf(confirmGroup) : [];
  const confirmTotal = confirmSelected.reduce((s, r) => s + r.total, 0);

  if (preview.groups.length === 0) {
    return (
      <div className="space-y-4">
        {moveBar}
        {definingModal}
        <Card>
          <CardContent className="p-6 text-sm text-gray-500">
            No hay ventas por globalizar este día (revisa los excluidos: ya facturadas, en $0, a crédito, cashback, promoción o dólares, o ya dentro de una global).
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-gray-900">
          Globales por forma de pago ({preview.groups.length})
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs text-gray-500">
            Una factura global por cada forma de pago. Desmarca un ticket para dejarlo por facturar (podrá entrar a otra global del mismo día).
          </p>
          {canDefinePayment && !moveMode && (
            <Button variant="outline" size="sm" onClick={() => setMoveMode(true)}>Reasignar forma de pago</Button>
          )}
        </div>
      </div>

      {moveBar}
      {definingModal}

      {preview.groups.map((g) => {
        const selected = selectedOf(g);
        const selectedKeys = selected.map((r) => r.id);
        const selectedTotal = selected.reduce((s, r) => s + r.total, 0);
        const liveExisting = g.existing.filter((e) => !['error', 'cancelled'].includes(e.providerStatus));
        const canEmit = canManage && !flowDisabled && g.canStamp && !dayBlocked && selected.length > 0 && !create.isPending && !moveMode;
        const items = showItems[g.paymentForm] ?? false;
        const porDefinir = g.paymentForm === '99';
        return (
          <Card key={g.paymentForm} className={porDefinir ? 'border-amber-300 bg-amber-50/40' : 'border-[#3E667D]/20'}>
            <CardContent className="space-y-4 p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-gray-900">
                    {g.paymentForm} · {getPaymentFormName(g.paymentForm)}
                  </h3>
                  {porDefinir && (
                    <p className="mt-1 text-xs text-amber-800">
                      Cobros sin forma de pago definida. Se emiten en una global <strong>PPD con forma 99</strong>, como en el sistema anterior; o, con &quot;Reasignar forma de pago&quot; / &quot;Definir forma de pago&quot;, pasan al grupo de la forma con la que realmente se cobraron.
                    </p>
                  )}
                  <p className="text-sm text-gray-600">
                    {g.included.length} documento(s) · base {formatCurrency(g.totals.subtotal)} · IVA {formatCurrency(g.totals.taxes)} ·{' '}
                    <span className="font-medium text-gray-900">total {formatCurrency(g.totals.total)}</span>
                    {selected.length !== g.included.length && (
                      <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-800">
                        se emitirán {selected.length} por {formatCurrency(selectedTotal)}
                      </span>
                    )}
                  </p>
                  {g.totals.byRate.length > 0 && (
                    <p className="text-xs text-gray-500">
                      {g.totals.byRate.map((r) => `${r.factor === 'Exento' ? 'Exento' : `${Math.round(r.rate * 100)}%`}: base ${formatCurrency(r.base)} · IVA ${formatCurrency(r.tax)}`).join(' · ')}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => setShowItems((s) => ({ ...s, [g.paymentForm]: !items }))}>
                    {items ? 'Ocultar conceptos' : `Conceptos (${g.items.length})`}
                  </Button>
                  <Button size="sm" disabled={!canEmit} onClick={() => { setGlobalMethod(g.paymentForm === '99' ? 'PPD' : 'PUE'); setConfirmForm(g.paymentForm); }}>
                    {create.isPending && confirmForm === g.paymentForm ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <GlobeAltIcon className="mr-1 h-4 w-4" aria-hidden />}
                    Emitir global {g.paymentForm}
                  </Button>
                </div>
              </div>

              {liveExisting.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900" role="status">
                  <span>Este día ya tiene global de esta forma de pago:</span>
                  {liveExisting.map((e) => (
                    <span key={e.invoiceId} className="inline-flex items-center gap-1">
                      <Link href={`/admin/facturacion/${e.invoiceId}`} className="font-mono underline-offset-2 hover:underline">{e.folioDisplay}</Link>
                      <InvoiceStatusBadge status={e.providerStatus} />
                      {typeof e.ticketCount === 'number' ? <span className="text-xs">({e.ticketCount} tickets · {formatCurrency(e.total ?? 0)})</span> : null}
                      {canManage && !e.satUuid && (e.providerStatus === 'error' || e.providerStatus === 'pending') && (
                        <Button size="sm" variant="ghost" className="h-7 text-red-600" onClick={() => onDiscard(e.invoiceId)}>Descartar intento</Button>
                      )}
                    </span>
                  ))}
                  <span className="text-xs text-blue-800/80">Los tickets de esas globales ya no aparecen abajo; lo que se lista sigue sin declarar.</span>
                </div>
              )}

              {g.blockers.length > 0 && (
                <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800" role="alert">
                  <div className="mb-1 flex items-center gap-2 font-semibold"><ExclamationTriangleIcon className="h-5 w-5" aria-hidden /> Esta global no pasaría la validación fiscal</div>
                  <ul className="list-disc space-y-1 pl-5">
                    {g.blockers.map((b, i) => (
                      <li key={i}><span className="font-medium">{globalBlockerLabel(b.code)}</span>{b.folio ? ` · ${b.folio}` : ''} — {b.message}</li>
                    ))}
                  </ul>
                </div>
              )}

              <DataTable
                columns={porDefinir ? columns99 : columns}
                data={g.included}
                getRowKey={(r) => r.id}
                enableRowSelection={moveMode ? canDefinePayment : canManage}
                rowSelectionMode="multiple"
                selectedRowKeys={moveMode ? moveSelLive.filter((id) => g.included.some((r) => r.id === id)) : selectedKeys}
                onSelectedRowKeysChange={(keys) => {
                  if (moveMode) {
                    // Solo tickets POS: los pedidos web no tienen cambio de método.
                    setMoveSelFor(g.included.filter((r) => r.kind === 'pos_sale').map((r) => r.id), keys);
                    return;
                  }
                  const keep = new Set(keys);
                  setExcludedByForm((prev) => ({
                    ...prev,
                    [g.paymentForm]: g.included.filter((r) => !keep.has(r.id)).map((r) => r.id),
                  }));
                }}
                emptyMessage="Ningún documento en esta forma de pago."
                minWidthClassName="min-w-[720px]"
              />

              {items && (
                <div className="max-h-80 overflow-auto rounded-lg border">
                  <table className="w-full min-w-[640px] text-sm">
                    <thead className="sticky top-0 bg-white text-left text-xs text-gray-500">
                      <tr><th className="px-2 py-1">#</th><th className="px-2 py-1">Clave / unidad</th><th className="px-2 py-1">No. identificación</th><th className="px-2 py-1">Descripción</th><th className="px-2 py-1 text-right">Cant.</th><th className="px-2 py-1 text-right">Importe</th><th className="px-2 py-1 text-right">IVA</th><th className="px-2 py-1 text-right">Total</th></tr>
                    </thead>
                    <tbody>
                      {g.items.map((it) => (
                        <tr key={it.lineNumber} className="border-t">
                          <td className="px-2 py-1">{it.lineNumber}</td>
                          <td className="px-2 py-1 font-mono text-xs">{it.satProductCode} / {it.satUnitCode}</td>
                          <td className="px-2 py-1 font-mono text-xs">{it.identificationNumber ?? '—'}</td>
                          <td className="px-2 py-1">{it.description}</td>
                          <td className="px-2 py-1 text-right">{it.quantity}</td>
                          <td className="px-2 py-1 text-right">{formatCurrency(it.amount)}</td>
                          <td className="px-2 py-1 text-right">{formatCurrency(it.taxes.reduce((s, t) => s + t.amount, 0))}</td>
                          <td className="px-2 py-1 text-right font-medium">{formatCurrency(it.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="px-2 py-1 text-xs text-gray-400">Conceptos calculados con todos los tickets del grupo; al desmarcar tickets el CFDI se arma solo con los seleccionados.</p>
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}

      {confirmGroup && (
        <ConfirmDialog
          open={!!confirmGroup}
          onOpenChange={(open) => {
            if (!open) setConfirmForm(null);
          }}
          title={`Emitir factura global · ${confirmGroup.paymentForm} ${getPaymentFormName(confirmGroup.paymentForm)}`}
          description="Es un CFDI ante el SAT: una vez timbrado solo se puede cancelar, no borrar."
          confirmLabel="Timbrar global"
          confirmText="EMITIR"
          cancelLabel="Volver"
          isPending={create.isPending}
          onConfirm={() => emit(confirmGroup)}
        >
          <p>
            Se timbrará <strong>1 CFDI</strong> con <strong>{confirmSelected.length}</strong> documento(s) por{' '}
            <strong>{formatCurrency(confirmTotal)}</strong> a <strong>PÚBLICO EN GENERAL</strong>, tickets cobrados por{' '}
            <strong>{confirmGroup.paymentForm} · {getPaymentFormName(confirmGroup.paymentForm)}</strong>, para{' '}
            <strong>{preview.branch.name}</strong> del <strong>{formatIsoDate(preview.localDate)}</strong> ({conceptMode === 'ticket' ? 'un concepto por ticket' : 'agrupada por producto'}).
          </p>
          <div className="mt-3 space-y-1">
            <p className="text-sm font-medium text-gray-900">Método de pago del CFDI</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Método de pago de la factura global">
              {(['PUE', 'PPD'] as const).map((pm) => (
                <Button
                  key={pm}
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-pressed={globalMethod === pm}
                  disabled={confirmGroup.paymentForm === '99' && pm === 'PUE'}
                  onClick={() => setGlobalMethod(pm)}
                  className={globalMethod === pm ? 'border-emerald-600 bg-emerald-50 text-emerald-800 hover:bg-emerald-50' : ''}
                >
                  {pm === 'PUE' ? 'PUE · una sola exhibición' : 'PPD · parcialidades o diferido'}
                </Button>
              ))}
            </div>
            <p className="text-xs text-gray-600">
              {confirmGroup.paymentForm === '99'
                ? 'Cobros "Por definir": la global solo puede ser PPD con forma de pago 99 (como en el sistema anterior). Si prefieres PUE, primero define la forma de pago real de los tickets.'
                : globalMethod === 'PPD'
                  ? 'El CFDI saldrá con forma de pago 99 · Por definir y método PPD, como lo emitía el sistema anterior. La guía del SAT marca PUE para la global: úsalo solo si Contabilidad lo decide.'
                  : `El CFDI saldrá con forma de pago ${confirmGroup.paymentForm} · ${getPaymentFormName(confirmGroup.paymentForm)} y método PUE (pago en una sola exhibición).`}
            </p>
          </div>
          {confirmSelected.length !== confirmGroup.included.length && (
            <p className="mt-2 text-xs text-amber-800">
              {confirmGroup.included.length - confirmSelected.length} ticket(s) desmarcado(s) quedan por facturar: podrás emitirles otra global de esta forma de pago o facturarlos nominativamente.
            </p>
          )}
          <p className="mt-2 text-xs text-gray-500">Si la selección del día cambió desde la vista previa, el API la rechazará y se recargará la vista previa.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
