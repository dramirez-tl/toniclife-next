'use client';

// Materia Prima › Traspasos › Nuevo: manda insumos del almacén elegido a otro
// almacén de materia prima. Se elige el lote exacto de cada partida (no salen
// lotes retenidos ni caducados). Al enviar, la existencia sale del origen y el
// traspaso queda «en camino» hasta que el destino lo recibe.

import { Suspense, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowsRightLeftIcon,
  InformationCircleIcon,
  PlusIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useCreateRawTransfer, useRawLots } from '@/hooks/useRawMaterials';
import {
  captureUnits,
  formatDay,
  formatQuantity,
  isIsoDay,
  parseAmount,
  quantityProblem,
  rawErrorMessage,
  toBase,
} from '@/lib/raw-materials';
import type { RawLot, RawMaterialLookup, RawTransferInput } from '@/types/raw-materials';
import {
  RAW_BASE,
  RawMaterialsScreen,
  RawNotice,
  type RawScreenContext,
} from '@/components/raw-materials/RawMaterialsScreen';
import { Qty, QuantityField } from '@/components/raw-materials/RawBits';
import { RawItemPicker } from '@/components/raw-materials/RawPickers';

/** Partidas que acepta un solo traspaso (tope del API). */
const MAX_LINES = 300;

export default function MateriaPrimaNuevoTraspasoPage() {
  return (
    <Suspense>
      <RawMaterialsScreen
        title="Nuevo traspaso"
        subtitle="Envío de materia prima del almacén elegido a otro almacén de materia prima"
        icon={ArrowsRightLeftIcon}
        actions={() => (
          <Link href={`${RAW_BASE}/traspasos`}>
            <Button type="button" variant="secondary">
              Volver a traspasos
            </Button>
          </Link>
        )}
      >
        {(ctx) =>
          ctx.can.move ? (
            // La llave reinicia la captura al cambiar de almacén: las partidas
            // son lotes del origen.
            <TransferForm key={ctx.warehouse.id} ctx={ctx} />
          ) : (
            <RawNotice
              title="Tu usuario no puede enviar traspasos"
              text="Puedes consultar los traspasos, pero para enviar uno hace falta el permiso de capturar movimientos de materia prima. Pídelo a Sistemas."
            />
          )
        }
      </RawMaterialsScreen>
    </Suspense>
  );
}

interface LineDraft {
  key: number;
  item: RawMaterialLookup | null;
  /** Lote elegido (como estaba al elegirlo; el API vuelve a validar al enviar). */
  lot: RawLot | null;
  /** Lo que escribió el usuario, en la unidad de captura. */
  qty: string;
  /** kg, g, L, ml o pza. */
  captureUnit: string;
}

const emptyLine = (key: number): LineDraft => ({ key, item: null, lot: null, qty: '', captureUnit: '' });

interface LineCheck {
  /** Cantidad en unidad base (null si no es un número). */
  base: number | null;
  lotProblem: string | null;
  qtyProblem: string | null;
}

/**
 * Revisa una partida que ya tiene insumo. `expiryReference` es la fecha de
 * envío: si se cambia después de elegir el lote, el lote puede dejar de servir.
 */
function checkLine(line: LineDraft, repeatedLot: boolean, expiryReference: string): LineCheck {
  if (!line.item) return { base: null, lotProblem: null, qtyProblem: null };
  const unit = line.item.unit;
  const factor = captureUnits(unit).find((u) => u.value === line.captureUnit)?.factor ?? 1;
  const amount = parseAmount(line.qty);
  const base = amount === null ? null : toBase(amount, factor);
  let qtyProblem = quantityProblem(base, unit);
  if (!qtyProblem && line.lot && base !== null && base > line.lot.quantity) {
    qtyProblem = `En ese lote hay ${formatQuantity(line.lot.quantity, unit)}.`;
  }
  const blocker = line.lot ? lotBlocker(line.lot, expiryReference, repeatedLot) : null;
  const lotProblem = !line.lot
    ? 'Elige el lote.'
    : blocker === 'retenido'
      ? 'Ese lote está retenido: no se puede traspasar.'
      : blocker === 'caducado'
        ? `Ese lote caducó el ${formatDay(line.lot.expirationDate)}: no sale con esa fecha de envío.`
        : blocker
          ? 'Ese lote ya está en otra partida: júntalas en una sola.'
          : null;
  return { base, lotProblem, qtyProblem };
}

function TransferForm({ ctx }: { ctx: RawScreenContext }) {
  const { warehouse, today } = ctx;
  const router = useRouter();
  const createTransfer = useCreateRawTransfer();

  const destinations = ctx.destinations.filter((d) => d.id !== warehouse.id);
  const [destinationId, setDestinationId] = useState(destinations.length === 1 ? destinations[0].id : '');
  const [shippedOn, setShippedOn] = useState(today);
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<LineDraft[]>([emptyLine(0)]);
  const nextKey = useRef(1);
  const [attempted, setAttempted] = useState(false);
  const [confirming, setConfirming] = useState(false);

  if (destinations.length === 0) {
    return (
      <RawNotice
        title="No hay otro almacén de materia prima a dónde enviar"
        text="Los traspasos van de un almacén de materia prima a otro, y ahora solo hay uno activo. Si falta dar de alta un almacén, avisa a Sistemas."
      />
    );
  }

  const destination = destinations.find((d) => d.id === destinationId) ?? null;

  const dateProblem = !isIsoDay(shippedOn)
    ? 'Elige la fecha de envío.'
    : shippedOn > today
      ? 'La fecha de envío no puede ser posterior a hoy.'
      : null;
  // Fecha contra la que el API decide si un lote ya caducó.
  const expiryReference = dateProblem ? today : shippedOn;

  const filled = lines.filter((l) => l.item !== null);
  const lotCount = new Map<string, number>();
  for (const l of filled) if (l.lot) lotCount.set(l.lot.id, (lotCount.get(l.lot.id) ?? 0) + 1);
  const checks = new Map<number, LineCheck>(
    filled.map((l) => [l.key, checkLine(l, !!l.lot && (lotCount.get(l.lot.id) ?? 0) > 1, expiryReference)]),
  );
  const linesOk = filled.length > 0 && filled.every((l) => {
    const c = checks.get(l.key);
    return !!c && !c.lotProblem && !c.qtyProblem;
  });
  const usedLotIds = new Set(lotCount.keys());

  const updateLine = (key: number, patch: Partial<LineDraft>) =>
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const addLine = () => {
    if (lines.length >= MAX_LINES) return;
    const key = nextKey.current;
    nextKey.current += 1;
    setLines((prev) => [...prev, emptyLine(key)]);
  };

  const removeLine = (key: number) => {
    // Siempre queda un renglón para capturar: quitar el único lo deja en blanco.
    if (lines.length <= 1) {
      const fresh = nextKey.current;
      nextKey.current += 1;
      setLines([emptyLine(fresh)]);
      return;
    }
    setLines((prev) => prev.filter((l) => l.key !== key));
  };

  const review = () => {
    setAttempted(true);
    if (!destination) {
      toast.error('Elige a qué almacén se envía');
      return;
    }
    if (dateProblem) {
      toast.error(dateProblem);
      return;
    }
    if (filled.length === 0) {
      toast.error('Agrega al menos una partida: elige el insumo, su lote y la cantidad');
      return;
    }
    if (!linesOk) {
      toast.error('Revisa las partidas marcadas en rojo');
      return;
    }
    setConfirming(true);
  };

  const send = async () => {
    if (!destination || dateProblem || !linesOk) return;
    const dto: RawTransferInput = {
      originWarehouseId: warehouse.id,
      destinationWarehouseId: destination.id,
      shippedOn,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      lines: filled.flatMap((l) => {
        const base = checks.get(l.key)?.base;
        return l.item && l.lot && base ? [{ rawMaterialId: l.item.id, lotId: l.lot.id, quantity: base }] : [];
      }),
    };
    try {
      const transfer = await createTransfer.mutateAsync(dto);
      toast.success(`Traspaso ${transfer.folio} enviado a ${destination.name}: va en camino`);
      router.push(`${RAW_BASE}/traspasos`);
    } catch (err) {
      setConfirming(false);
      toast.error(rawErrorMessage(err, 'No se pudo enviar el traspaso'));
    }
  };

  const busy = createTransfer.isPending;

  return (
    <div className="space-y-6">
      <Card className="py-0">
        <CardContent className="space-y-4 p-4 sm:p-6">
          <h2 className="text-lg font-semibold text-gray-900">Datos del envío</h2>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <p className="text-sm font-medium text-gray-900">Sale de</p>
              <p className="flex h-9 items-center rounded-md border border-border bg-gray-50 px-3 text-sm text-gray-900">
                {warehouse.name}
              </p>
              {ctx.warehouses.length > 1 && (
                <p className="text-xs text-gray-500">Para enviar desde otro almacén, cámbialo arriba.</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mp-transfer-destination">Llega a</Label>
              <Select value={destinationId} onValueChange={setDestinationId} disabled={busy}>
                <SelectTrigger
                  id="mp-transfer-destination"
                  className="w-full"
                  aria-invalid={(attempted && !destination) || undefined}
                >
                  <SelectValue placeholder="Elige el almacén de destino" />
                </SelectTrigger>
                <SelectContent>
                  {destinations.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {attempted && !destination && <p className="text-xs text-red-700">Elige a qué almacén se envía.</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mp-transfer-shipped-on">Fecha de envío</Label>
              <Input
                id="mp-transfer-shipped-on"
                type="date"
                value={shippedOn}
                max={today}
                disabled={busy}
                aria-invalid={!!dateProblem || undefined}
                onChange={(e) => setShippedOn(e.target.value)}
              />
              {dateProblem && <p className="text-xs text-red-700">{dateProblem}</p>}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mp-transfer-notes">Notas del envío (opcional)</Label>
            <Textarea
              id="mp-transfer-notes"
              value={notes}
              maxLength={1000}
              rows={2}
              disabled={busy}
              placeholder="Guía, transporte, quién lo lleva"
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      <Card className="py-0">
        <CardContent className="space-y-4 p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-gray-900">
              Partidas{filled.length > 0 ? ` (${filled.length})` : ''}
            </h2>
            <p className="text-sm text-gray-500">Se elige el lote exacto. No salen lotes retenidos ni caducados.</p>
          </div>

          <div className="space-y-3">
            {lines.map((line, index) => (
              <TransferLineRow
                key={line.key}
                index={index}
                line={line}
                check={checks.get(line.key) ?? null}
                warehouseId={warehouse.id}
                expiryReference={expiryReference}
                usedLotIds={usedLotIds}
                showErrors={attempted}
                disabled={busy}
                onChange={(patch) => updateLine(line.key, patch)}
                onRemove={() => removeLine(line.key)}
              />
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="outline" onClick={addLine} disabled={busy || lines.length >= MAX_LINES}>
              <PlusIcon className="h-5 w-5" />
              Agregar partida
            </Button>
            {lines.length >= MAX_LINES && (
              <p className="text-sm text-gray-500">
                Un traspaso lleva hasta {MAX_LINES} partidas. Lo demás va en otro traspaso.
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="flex items-start gap-3 rounded-md border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">
        <InformationCircleIcon className="mt-0.5 h-5 w-5 shrink-0" />
        <ul className="list-disc space-y-1 pl-4">
          <li>La existencia sale del origen al enviar y entra al destino cuando lo reciben.</li>
          <li>El costo del lote viaja con el traspaso solo cuando los dos almacenes usan la misma moneda.</li>
          <li>Mientras va en camino se puede cancelar: todo regresa a los mismos lotes del origen.</li>
        </ul>
      </div>

      <div className="flex flex-wrap justify-end gap-3">
        <Link href={`${RAW_BASE}/traspasos`}>
          <Button type="button" variant="outline" disabled={busy}>
            Descartar
          </Button>
        </Link>
        <Button type="button" onClick={review} disabled={busy}>
          Enviar traspaso
        </Button>
      </div>

      <Dialog open={confirming} onOpenChange={(open) => !open && !busy && setConfirming(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Enviar traspaso</DialogTitle>
            <DialogDescription>
              Al enviar, la existencia sale de {warehouse.name} en este momento y queda en camino hasta que la reciban.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1 rounded-md bg-gray-50 p-3 text-sm text-gray-700">
            <p>
              <span className="font-semibold text-gray-900">{warehouse.name}</span> →{' '}
              <span className="font-semibold text-gray-900">{destination?.name ?? ''}</span>
            </p>
            <p>
              {filled.length} {filled.length === 1 ? 'partida' : 'partidas'} · fecha de envío {formatDay(shippedOn)}
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirming(false)} disabled={busy}>
              Volver
            </Button>
            <Button type="button" onClick={send} disabled={busy}>
              {busy ? 'Enviando…' : 'Sí, enviar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

interface TransferLineRowProps {
  index: number;
  line: LineDraft;
  check: LineCheck | null;
  /** Almacén de origen. */
  warehouseId: string;
  /** Fecha de envío (o hoy): un lote que caducó antes de ese día no se traspasa. */
  expiryReference: string;
  /** Lotes ya elegidos en alguna partida. */
  usedLotIds: Set<string>;
  showErrors: boolean;
  disabled: boolean;
  onChange: (patch: Partial<LineDraft>) => void;
  onRemove: () => void;
}

/** Por qué un lote no se puede elegir (null = sí se puede). */
function lotBlocker(
  lot: RawLot,
  expiryReference: string,
  usedElsewhere: boolean,
): 'retenido' | 'caducado' | 'ya está en otra partida' | null {
  if (lot.status === 'blocked') return 'retenido';
  if (lot.expirationDate && lot.expirationDate < expiryReference) return 'caducado';
  if (usedElsewhere) return 'ya está en otra partida';
  return null;
}

function TransferLineRow({
  index,
  line,
  check,
  warehouseId,
  expiryReference,
  usedLotIds,
  showErrors,
  disabled,
  onChange,
  onRemove,
}: TransferLineRowProps) {
  const item = line.item;
  const { data, isLoading, error } = useRawLots(item ? { warehouseId, rawMaterialId: item.id } : null, !!item);
  const lots = data?.items ?? [];
  // El lote tal como está ahora (si ya se volvió a consultar); si no, como se eligió.
  const lot = line.lot ? (lots.find((l) => l.id === line.lot?.id) ?? line.lot) : null;
  const eligible = lots.filter(
    (l) => lotBlocker(l, expiryReference, usedLotIds.has(l.id) && l.id !== line.lot?.id) === null,
  );

  const idBase = `mp-transfer-line-${line.key}`;
  const lotProblem = showErrors ? (check?.lotProblem ?? null) : check?.lotProblem && line.lot ? check.lotProblem : null;
  const qtyProblem = check?.qtyProblem && (showErrors || line.qty.trim() !== '') ? check.qtyProblem : null;

  return (
    <div className="rounded-md border border-border bg-white p-3">
      <div className="grid gap-3 lg:grid-cols-[minmax(0,2.2fr)_minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1.3fr)_auto] lg:items-start">
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor={`${idBase}-item`}>Insumo de la partida {index + 1}</Label>
          <RawItemPicker
            id={`${idBase}-item`}
            value={item}
            disabled={disabled}
            onChange={(next) =>
              onChange({
                item: next,
                lot: null,
                qty: '',
                captureUnit: next ? captureUnits(next.unit)[0].value : '',
              })
            }
          />
        </div>

        <div className="min-w-0 space-y-1.5">
          <Label htmlFor={`${idBase}-lot`}>Lote</Label>
          <Select
            value={line.lot?.id ?? ''}
            disabled={disabled || !item || isLoading || lots.length === 0}
            onValueChange={(id) => {
              const chosen = lots.find((l) => l.id === id);
              if (chosen) onChange({ lot: chosen });
            }}
          >
            <SelectTrigger id={`${idBase}-lot`} className="w-full" aria-invalid={!!lotProblem || undefined}>
              <SelectValue
                placeholder={
                  !item
                    ? 'Primero elige el insumo'
                    : isLoading
                      ? 'Buscando lotes…'
                      : lots.length === 0
                        ? 'Sin lotes con existencia'
                        : 'Elige el lote'
                }
              />
            </SelectTrigger>
            <SelectContent>
              {lots.map((l) => {
                const blocker = lotBlocker(l, expiryReference, usedLotIds.has(l.id) && l.id !== line.lot?.id);
                return (
                  <SelectItem key={l.id} value={l.id} disabled={blocker !== null}>
                    {l.lotNumber}
                    {l.expirationDate ? ` · caduca ${formatDay(l.expirationDate)}` : ' · sin caducidad'}
                    {` · ${formatQuantity(l.quantity, l.unit)}`}
                    {blocker ? ` · ${blocker}` : ''}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
          {error ? (
            <p className="text-xs text-red-700">{rawErrorMessage(error, 'No se pudieron cargar los lotes.')}</p>
          ) : item && !isLoading && lots.length === 0 ? (
            <p className="text-xs text-amber-700">Esta clave no tiene existencia en este almacén.</p>
          ) : item && !isLoading && eligible.length === 0 && !line.lot ? (
            <p className="text-xs text-amber-700">
              Sus lotes están retenidos, caducados o ya van en otra partida: no se pueden traspasar.
            </p>
          ) : lotProblem ? (
            <p className="text-xs text-red-700">{lotProblem}</p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <p className="text-sm font-medium text-gray-900">Hay en el lote</p>
          <div className="flex h-9 items-center">
            {lot && item ? <Qty value={lot.quantity} unit={item.unit} className="items-start" /> : <span className="text-gray-300">—</span>}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={`${idBase}-qty`}>Cantidad a enviar</Label>
          {item ? (
            <QuantityField
              id={`${idBase}-qty`}
              unit={item.unit}
              value={line.qty}
              captureUnit={line.captureUnit || captureUnits(item.unit)[0].value}
              invalid={!!qtyProblem}
              disabled={disabled}
              onValueChange={(qty) => onChange({ qty })}
              onCaptureUnitChange={(captureUnit) => onChange({ captureUnit })}
            />
          ) : (
            <Input id={`${idBase}-qty`} disabled placeholder="0" className="text-right" />
          )}
          {qtyProblem && <p className="text-xs text-red-700">{qtyProblem}</p>}
        </div>

        <div className="flex lg:pt-[26px]">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            title="Quitar partida"
            aria-label={`Quitar la partida ${index + 1}`}
            className="text-red-700 hover:bg-red-50"
            disabled={disabled}
            onClick={onRemove}
          >
            <TrashIcon className="h-5 w-5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
