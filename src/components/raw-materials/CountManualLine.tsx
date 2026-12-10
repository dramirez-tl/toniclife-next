'use client';

// Captura a mano de UN renglón del inventario físico (para pocos lotes o para
// corregir uno ya capturado). Guarda con replace = false: agrega el lote o, si
// ya estaba en el conteo, lo actualiza. No mueve existencias.

import { useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowPathIcon, PencilSquareIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useRawLots, useSaveRawCountLines } from '@/hooks/useRawMaterials';
import {
  NO_LOT,
  bigUnit,
  captureUnits,
  costToBase,
  daysBetween,
  formatDay,
  formatQuantity,
  isIsoDay,
  parseAmount,
  quantityProblem,
  rawErrorCode,
  rawErrorMessage,
  toBase,
} from '@/lib/raw-materials';
import type { RawCountLine, RawMaterialLookup } from '@/types/raw-materials';
import { QuantityField } from './RawBits';
import { RawItemPicker } from './RawPickers';

/** Id del ancla de la tarjeta, para llevar la vista ahí al corregir un renglón. */
export const COUNT_MANUAL_ANCHOR = 'mp-count-manual';

/** Renglón ya capturado que se abre para corregirlo. */
export interface CountLineSeed {
  /** Cambia en cada «Corregir» para que el formulario empiece con esos datos. */
  key: string;
  /** Id del renglón en el inventario (para resaltarlo en la tabla). */
  lineId: string;
  item: RawMaterialLookup;
  lotNumber: string;
  expirationDate: string | null;
  /** En la unidad base del insumo. */
  countedQuantity: number;
  /** Por unidad base. */
  unitCost: number | null;
  notes: string | null;
}

interface CountManualLineProps {
  countId: string;
  warehouseId: string;
  currencyCode: string;
  today: string;
  /** Renglones ya capturados (para avisar si el lote ya está en el conteo). */
  captured: RawCountLine[];
  seed: CountLineSeed | null;
  /** Se terminó (o se canceló) la corrección del renglón sembrado. */
  onSeedDone: () => void;
}

/** Igual que el API: mayúsculas y un solo espacio entre palabras. */
const normalizeLot = (raw: string) => raw.toUpperCase().replace(/\s+/g, ' ').trim();

/** Motivo que manda el API cuando rechaza el renglón (400 RAW_MATERIAL_COUNT_INVALID_LINES). */
function invalidLineReason(err: unknown): string | null {
  if (rawErrorCode(err) !== 'RAW_MATERIAL_COUNT_INVALID_LINES') return null;
  const errors = (err as { response?: { data?: { errors?: unknown } } }).response?.data?.errors;
  if (!Array.isArray(errors) || errors.length === 0) return null;
  const first = errors[0] as { reason?: unknown } | null;
  return typeof first?.reason === 'string' && first.reason.trim() ? first.reason : null;
}

export function CountManualLine(props: CountManualLineProps) {
  return (
    <Card id={COUNT_MANUAL_ANCHOR} className="scroll-mt-4 py-0">
      <CardContent className="space-y-4 p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sky-100">
            <PencilSquareIcon className="h-5 w-5 text-sky-700" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-gray-900">
              {props.seed ? 'Corregir un renglón capturado' : 'Capturar un renglón a mano'}
            </h2>
            <p className="text-sm text-gray-600">
              {props.seed
                ? 'Cambia la cantidad, la caducidad, el costo o la nota y guarda. Para cambiar la clave o el lote, quita el renglón y captúralo de nuevo.'
                : 'Para pocos lotes o para corregir uno. Si el lote ya está en el conteo, se actualiza.'}
            </p>
          </div>
        </div>
        {/* key: al abrir otro renglón para corregir, el formulario empieza con sus datos. */}
        <ManualLineForm key={props.seed?.key ?? 'nuevo'} {...props} />
      </CardContent>
    </Card>
  );
}

function ManualLineForm({
  countId,
  warehouseId,
  currencyCode,
  today,
  captured,
  seed,
  onSeedDone,
}: CountManualLineProps) {
  const uid = useId();
  const lotInputRef = useRef<HTMLInputElement>(null);
  const saveLines = useSaveRawCountLines();

  const [item, setItem] = useState<RawMaterialLookup | null>(seed?.item ?? null);
  const [lot, setLot] = useState(seed?.lotNumber ?? '');
  // null = el usuario no ha tocado la fecha: se propone la del lote si ya existe.
  const [expiryInput, setExpiryInput] = useState<string | null>(seed?.expirationDate ?? null);
  const [quantity, setQuantity] = useState(seed ? String(seed.countedQuantity) : '');
  const [captureUnit, setCaptureUnit] = useState<string>(seed ? seed.item.unit : '');
  const [cost, setCost] = useState(() => {
    if (!seed || seed.unitCost === null) return '';
    return String(Math.round(seed.unitCost * bigUnit(seed.item.unit).factor * 10_000) / 10_000);
  });
  const [note, setNote] = useState(seed?.notes ?? '');
  const [tried, setTried] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const editing = !!seed;
  const { data: lotsData } = useRawLots(
    item ? { warehouseId, rawMaterialId: item.id, filter: 'all' } : null,
  );
  const lots = useMemo(() => lotsData?.items ?? [], [lotsData]);

  const typedLot = normalizeLot(lot);
  const effectiveLot = typedLot || (item && !item.tracksExpiration ? NO_LOT : '');
  const matchedLot = useMemo(
    () => (effectiveLot ? (lots.find((l) => normalizeLot(l.lotNumber) === effectiveLot) ?? null) : null),
    [lots, effectiveLot],
  );
  const alreadyCaptured = useMemo(() => {
    if (!item || !effectiveLot) return null;
    return (
      captured.find(
        (l) => l.id !== null && l.rawMaterialId === item.id && normalizeLot(l.lotNumber) === effectiveLot,
      ) ?? null
    );
  }, [captured, item, effectiveLot]);

  // Sin tocar la fecha se propone la que ya se capturó para ese lote y, si no, la que tiene en sistema.
  const proposedExpiry = alreadyCaptured?.expirationDate ?? matchedLot?.expirationDate ?? '';
  const expiry = expiryInput ?? proposedExpiry;

  const units = item ? captureUnits(item.unit) : [];
  const activeUnit = units.find((u) => u.value === captureUnit) ?? units[0] ?? null;
  const amount = parseAmount(quantity);
  const base = amount !== null && activeUnit ? toBase(amount, activeUnit.factor) : null;
  const big = item ? bigUnit(item.unit) : null;
  const costAmount = cost.trim() ? parseAmount(cost) : null;

  const itemProblem = !item ? 'Elige el insumo.' : null;
  const lotProblem = !item
    ? null
    : !effectiveLot
      ? 'Este insumo lleva caducidad: escribe el número de lote.'
      : effectiveLot.length > 60
        ? 'El lote no puede pasar de 60 letras o números.'
        : null;
  const quantityIssue = item ? quantityProblem(base, item.unit, true) : null;
  const expiryProblem = !item
    ? null
    : expiry && !isIsoDay(expiry)
      ? 'La caducidad no es una fecha válida.'
      : item.tracksExpiration && !expiry && (base ?? 0) > 0
        ? 'Este insumo lleva caducidad: indica la fecha del lote.'
        : null;
  const costProblem = cost.trim() && costAmount === null ? 'El costo no es un número válido.' : null;
  const hasProblem = !!(itemProblem || lotProblem || quantityIssue || expiryProblem || costProblem);
  const expiryPassed = !!expiry && isIsoDay(expiry) && (daysBetween(today, expiry) ?? 0) < 0;

  const pickItem = (next: RawMaterialLookup | null) => {
    setItem(next);
    setLot('');
    setExpiryInput(null);
    setQuantity('');
    setCaptureUnit('');
    setCost('');
    setNote('');
    setTried(false);
    setServerError(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    setServerError(null);
    if (!item || base === null || hasProblem) return;

    // Lo que se deja en blanco al volver a capturar un lote no borra el costo
    // ni la nota que ya tenía; al corregir (formulario precargado) sí.
    const keep = !editing ? alreadyCaptured : null;
    const unitCost =
      costAmount !== null && big ? costToBase(costAmount, big.factor) : (keep?.unitCost ?? null);
    const notes = note.trim() || keep?.notes || null;

    try {
      await saveLines.mutateAsync({
        id: countId,
        replace: false,
        lines: [
          {
            rawMaterialId: item.id,
            lotNumber: effectiveLot,
            expirationDate: expiry || null,
            countedQuantity: base,
            unitCost,
            notes,
          },
        ],
      });
      toast.success(`Renglón guardado: ${item.code}, lote ${effectiveLot} (${formatQuantity(base, item.unit)})`);
      if (editing) {
        onSeedDone();
        return;
      }
      // Se queda el insumo para capturar su siguiente lote.
      setLot('');
      setExpiryInput(null);
      setQuantity('');
      setCost('');
      setNote('');
      setTried(false);
      lotInputRef.current?.focus();
    } catch (err) {
      setServerError(invalidLineReason(err) ?? rawErrorMessage(err, 'No se pudo guardar el renglón. Vuelve a intentar.'));
    }
  };

  const show = (problem: string | null) => (tried ? problem : null);
  const busy = saveLines.isPending;

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-6">
        <div className="space-y-1.5 md:col-span-2 xl:col-span-2">
          <Label htmlFor={`${uid}-item`}>Insumo</Label>
          <RawItemPicker
            id={`${uid}-item`}
            value={item}
            onChange={pickItem}
            disabled={busy || editing}
            invalid={!!show(itemProblem)}
          />
          <FieldProblem text={show(itemProblem)} />
        </div>

        <div className="space-y-1.5 xl:col-span-2">
          <Label htmlFor={`${uid}-lot`}>Lote</Label>
          <Input
            id={`${uid}-lot`}
            ref={lotInputRef}
            value={lot}
            onChange={(e) => setLot(e.target.value)}
            list={`${uid}-lots`}
            autoComplete="off"
            maxLength={60}
            disabled={busy || editing || !item}
            aria-invalid={!!show(lotProblem) || undefined}
            placeholder={item && !item.tracksExpiration ? 'En blanco = SIN LOTE' : 'Como viene en la etiqueta'}
            className="font-mono uppercase placeholder:font-sans placeholder:normal-case"
          />
          <datalist id={`${uid}-lots`}>
            {lots.map((l) => (
              <option key={l.id} value={l.lotNumber}>
                {`${formatQuantity(l.quantity, l.unit)}${l.expirationDate ? ` · caduca ${formatDay(l.expirationDate)}` : ''}`}
              </option>
            ))}
          </datalist>
          <FieldProblem text={show(lotProblem)} />
          {item && effectiveLot && !lotProblem && !editing && (
            <p className="text-xs text-gray-600">
              {matchedLot
                ? `En sistema hay ${formatQuantity(matchedLot.quantity, matchedLot.unit)} de este lote.`
                : 'Lote nuevo en este almacén: se da de alta al aplicar el inventario.'}
            </p>
          )}
        </div>

        <div className="space-y-1.5 xl:col-span-2">
          <Label htmlFor={`${uid}-expiry`}>
            Caducidad{item && !item.tracksExpiration ? ' (opcional)' : ''}
          </Label>
          <Input
            id={`${uid}-expiry`}
            type="date"
            value={expiry}
            onChange={(e) => setExpiryInput(e.target.value)}
            disabled={busy || !item}
            aria-invalid={!!show(expiryProblem) || undefined}
          />
          <FieldProblem text={show(expiryProblem)} />
          {!show(expiryProblem) && expiryPassed && (
            <p className="text-xs text-amber-800">Esa fecha ya pasó: el lote quedará como caducado.</p>
          )}
          {!show(expiryProblem) && !expiryPassed && expiryInput === null && proposedExpiry && (
            <p className="text-xs text-gray-600">Es la caducidad que ya tiene el lote. Cámbiala si la etiqueta dice otra.</p>
          )}
        </div>

        <div className="space-y-1.5 xl:col-span-2">
          <Label htmlFor={`${uid}-qty`}>Cantidad contada</Label>
          {item ? (
            <QuantityField
              id={`${uid}-qty`}
              unit={item.unit}
              value={quantity}
              captureUnit={activeUnit?.value ?? ''}
              onValueChange={setQuantity}
              onCaptureUnitChange={setCaptureUnit}
              disabled={busy}
              invalid={!!show(quantityIssue)}
            />
          ) : (
            <Input id={`${uid}-qty`} disabled placeholder="Primero elige el insumo" />
          )}
          <FieldProblem text={show(quantityIssue)} />
          {item && !show(quantityIssue) && base !== null && activeUnit && activeUnit.factor !== 1 && (
            <p className="text-xs text-gray-600">Se guarda como {formatQuantity(base, item.unit)}.</p>
          )}
          {item && !show(quantityIssue) && base === 0 && (
            <p className="text-xs text-amber-800">Cero = no hay nada de este lote; al aplicar quedará sin existencia.</p>
          )}
        </div>

        <div className="space-y-1.5 xl:col-span-2">
          <Label htmlFor={`${uid}-cost`}>
            Costo por {big?.value ?? 'unidad'}
            {currencyCode ? ` en ${currencyCode}` : ''} (opcional)
          </Label>
          <Input
            id={`${uid}-cost`}
            inputMode="decimal"
            autoComplete="off"
            value={cost}
            onChange={(e) => setCost(e.target.value)}
            disabled={busy || !item}
            aria-invalid={!!show(costProblem) || undefined}
            placeholder="0.00"
            className="text-right tabular-nums"
          />
          <FieldProblem text={show(costProblem)} />
        </div>

        <div className="space-y-1.5 md:col-span-2 xl:col-span-2">
          <Label htmlFor={`${uid}-note`}>Nota (opcional)</Label>
          <Input
            id={`${uid}-note`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={300}
            disabled={busy || !item}
            placeholder="Por ejemplo: saco abierto, etiqueta dañada"
          />
        </div>
      </div>

      {alreadyCaptured && !editing && item && (
        <p className="rounded-md border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
          Este lote ya está capturado con {formatQuantity(alreadyCaptured.countedQuantity, item.unit)}. Al guardar se
          cambia por lo que escribas aquí; el costo y la nota que ya tenía se conservan si los dejas en blanco.
        </p>
      )}

      {serverError && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {serverError}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={busy}>
          {busy && <ArrowPathIcon className="h-5 w-5 animate-spin" />}
          {busy ? 'Guardando…' : editing ? 'Guardar corrección' : 'Guardar renglón'}
        </Button>
        {editing && (
          <Button type="button" variant="ghost" onClick={onSeedDone} disabled={busy}>
            Dejar como estaba
          </Button>
        )}
        <span className="text-xs text-gray-500">Guardar no mueve existencias: eso pasa hasta aplicar el inventario.</span>
      </div>
    </form>
  );
}

function FieldProblem({ text }: { text: string | null }) {
  if (!text) return null;
  return <p className="text-xs text-red-700">{text}</p>;
}
