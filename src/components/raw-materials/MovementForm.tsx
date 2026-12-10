'use client';

// Materia Prima › captura de un movimiento (entrada, salida o merma).
//
// Reglas que se revisan aquí antes de mandar (el API las vuelve a revisar):
//  - Cada tipo pide lo suyo: la compra, su proveedor; la salida a producción,
//    el lote de producción y el producto; la merma, su motivo…
//  - ENTRADAS: el lote se identifica por su número. Si ya existe en el almacén
//    se usa su caducidad (no se puede capturar otra); si es nuevo y la clave
//    lleva caducidad, hay que escribirla.
//  - SALIDAS: se elige un lote o se deja en «Automático» (sale primero lo que
//    caduca antes). A producción no salen lotes retenidos ni caducados.
//  - Las cantidades se capturan en kg / L / pza y se mandan en la unidad base.

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { ArrowPathIcon, CheckIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline';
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
import { cn } from '@/lib/utils';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { rawMaterialKeys, useCreateRawMovement } from '@/hooks/useRawMaterials';
import { rawMaterialsService } from '@/services/rawMaterials.service';
import {
  MOVEMENT_DIRECTION,
  NO_LOT,
  UNIT_NAMES,
  bigUnit,
  captureUnits,
  costToBase,
  formatDay,
  formatMoney,
  formatQuantity,
  isIsoDay,
  parseAmount,
  quantityProblem,
  rawErrorMessage,
  toBase,
} from '@/lib/raw-materials';
import type {
  FinishedProductLookup,
  ManualMovementType,
  RawLot,
  RawLotSuggestion,
  RawMaterialLookup,
  RawMovementInput,
  RawMovementLineInput,
  RawSupplier,
  WasteReason,
} from '@/types/raw-materials';
import { RawMaterialsScreen, RawNotice, type RawScreenContext } from './RawMaterialsScreen';
import { Pill, QuantityField } from './RawBits';
import { FinishedProductPicker, RawItemPicker, RawSupplierPicker } from './RawPickers';
import { MOVEMENT_GROUPS, type MovementGroup, type MovementGroupConfig } from './MovementsScreen';

const MAX_LINES = 300;
/** Salida sin lote elegido: el API reparte entre los lotes que caducan primero. */
const AUTO = 'auto';

const TYPE_HELP: Record<ManualMovementType, string> = {
  purchase_entry: 'Lo que llega del proveedor. Cada lote entra con su caducidad y, si lo tienes, su costo.',
  production_return: 'Sobrante que producción regresa al almacén. Entra al mismo lote del que salió.',
  other_entry: 'Cualquier otra entrada. Explica en la nota a qué se debe.',
  production_issue: 'Lo que se surte para fabricar un lote de producción. No salen lotes retenidos ni caducados.',
  supplier_return: 'Lo que se regresa al proveedor.',
  other_exit: 'Cualquier otra salida. Explica en la nota a qué se debe.',
  waste: 'Lo que se da de baja. Elige el lote que se pierde y el motivo.',
};

// ---------------------------------------------------------------------------
// Estado de la captura
// ---------------------------------------------------------------------------

interface HeaderDraft {
  occurredOn: string;
  supplier: RawSupplier | null;
  supplierInvoice: string;
  internalReference: string;
  productionLot: string;
  product: FinishedProductLookup | null;
  /** El producto no está en el catálogo: se escribe su nombre. */
  productOutsideCatalog: boolean;
  productName: string;
  requestedByName: string;
  wasteReason: WasteReason | '';
  notes: string;
}

interface LineDraft {
  key: string;
  item: RawMaterialLookup | null;
  /** Texto tal cual se escribe. */
  quantity: string;
  /** kg, g, L, ml o pza. */
  captureUnit: string;
  // Entradas
  lotNumber: string;
  expirationDate: string;
  /** Costo por kg / L / pza, como texto. */
  cost: string;
  // Salidas
  /** AUTO o el id del lote. */
  lotChoice: string;
  notes: string;
}

function blankLine(key: string): LineDraft {
  return {
    key,
    item: null,
    quantity: '',
    captureUnit: '',
    lotNumber: '',
    expirationDate: '',
    cost: '',
    lotChoice: AUTO,
    notes: '',
  };
}

function isBlankLine(line: LineDraft): boolean {
  return (
    !line.item &&
    !line.quantity.trim() &&
    !line.lotNumber.trim() &&
    !line.cost.trim() &&
    !line.notes.trim()
  );
}

/** Igual que el API: mayúsculas y un solo espacio entre palabras. */
function normalizeLot(text: string): string {
  return text.toUpperCase().replace(/\s+/g, ' ').trim();
}

function captureFactor(line: LineDraft): number {
  if (!line.item) return 1;
  const units = captureUnits(line.item.unit);
  return (units.find((u) => u.value === line.captureUnit) ?? units[0]).factor;
}

/** Cantidad de la partida en la unidad base; null si no es un número. */
function baseQuantity(line: LineDraft): number | null {
  const amount = parseAmount(line.quantity);
  return amount === null ? null : toBase(amount, captureFactor(line));
}

const clean = (text: string): string | undefined => text.trim() || undefined;

// ---------------------------------------------------------------------------
// Revisión de cada partida (lógica pura)
// ---------------------------------------------------------------------------

interface ItemLots {
  lots: RawLot[];
  state: 'loading' | 'ready' | 'error';
}

interface SuggestState {
  data: RawLotSuggestion | null;
  failed: boolean;
}

interface LineView {
  draft: LineDraft;
  blank: boolean;
  base: number | null;
  /** Lo que impide guardar. */
  problems: string[];
  /** Falta que el servidor responda (lotes o existencia). */
  waiting: boolean;
  // Entradas
  existingLot: RawLot | null;
  lockedExpiration: string | null;
  isNewLot: boolean;
  value: number | null;
  // Salidas
  lotOptions: RawLot[];
  suggestion: RawLotSuggestion | null;
  payload: RawMovementLineInput | null;
}

function buildLineViews(args: {
  lines: LineDraft[];
  type: ManualMovementType;
  occurredOn: string;
  lotsByItem: Map<string, ItemLots>;
  suggestions: Map<string, SuggestState>;
}): LineView[] {
  const { lines, type, occurredOn, lotsByItem, suggestions } = args;
  const isEntry = MOVEMENT_DIRECTION[type] === 1;
  const toProduction = type === 'production_issue';

  const views = lines.map((draft): LineView => {
    const view: LineView = {
      draft,
      blank: isBlankLine(draft),
      base: null,
      problems: [],
      waiting: false,
      existingLot: null,
      lockedExpiration: null,
      isNewLot: false,
      value: null,
      lotOptions: [],
      suggestion: null,
      payload: null,
    };
    if (view.blank) return view;

    const item = draft.item;
    if (!item) {
      view.problems.push('Elige el insumo.');
      return view;
    }

    const base = baseQuantity(draft);
    view.base = base;
    const qtyProblem = quantityProblem(base, item.unit);
    if (qtyProblem) view.problems.push(qtyProblem);

    const itemLots = lotsByItem.get(item.id);
    const lotsState = itemLots?.state ?? 'loading';
    const notes = clean(draft.notes);

    if (isEntry) {
      const lotText = normalizeLot(draft.lotNumber);
      const effective = lotText || (item.tracksExpiration ? '' : NO_LOT);
      if (!effective) view.problems.push('Esta clave lleva caducidad: escribe el número de lote.');

      const existing = effective ? (itemLots?.lots.find((l) => l.lotNumber === effective) ?? null) : null;
      view.existingLot = existing;
      view.lockedExpiration = existing?.expirationDate ?? null;
      view.isNewLot = !!effective && !existing && lotsState === 'ready';

      let expiration: string | undefined;
      if (!view.lockedExpiration) {
        if (draft.expirationDate) {
          if (!isIsoDay(draft.expirationDate)) {
            view.problems.push('La caducidad no es una fecha válida.');
          } else {
            expiration = draft.expirationDate;
            if (
              !existing &&
              type === 'purchase_entry' &&
              isIsoDay(occurredOn) &&
              draft.expirationDate < occurredOn
            ) {
              view.problems.push(
                'Ese lote ya viene caducado: revisa la fecha. Si de verdad llegó caducado, regístralo como «Otra entrada» con su nota.',
              );
            }
          }
        } else if (!existing && item.tracksExpiration && effective) {
          // Sin saber todavía si el lote existe no se puede exigir la caducidad.
          if (lotsState === 'loading') view.waiting = true;
          else if (lotsState === 'ready') view.problems.push('Es un lote nuevo: escribe su caducidad.');
        }
      }

      let unitCost: number | undefined;
      if (draft.cost.trim()) {
        const cost = parseAmount(draft.cost);
        if (cost === null) view.problems.push('El costo debe ser un número.');
        else {
          unitCost = costToBase(cost, bigUnit(item.unit).factor);
          if (base !== null) view.value = base * unitCost;
        }
      }

      if (view.problems.length === 0 && base !== null) {
        view.payload = {
          rawMaterialId: item.id,
          lotNumber: lotText || undefined,
          expirationDate: expiration,
          quantity: base,
          unitCost,
          notes,
        };
      }
      return view;
    }

    // Salidas y merma.
    const all = itemLots?.lots ?? [];
    const options = toProduction
      ? all.filter((l) => l.status === 'available' && l.expiryStatus !== 'expired')
      : all;
    view.lotOptions = options;

    if (lotsState === 'loading') {
      view.waiting = true;
    } else if (lotsState === 'ready' && all.length === 0) {
      view.problems.push('No hay existencia de esta clave en este almacén.');
    } else if (lotsState === 'ready' && options.length === 0) {
      view.problems.push('Los lotes de esta clave están retenidos o caducados: no salen a producción.');
    } else if (draft.lotChoice === AUTO) {
      if (base !== null && !qtyProblem) {
        const state = suggestions.get(`${item.id}|${base}`);
        if (!state) view.waiting = true;
        else if (state.data) {
          view.suggestion = state.data;
          if (state.data.missing > 0) {
            view.problems.push(
              `No alcanza la existencia${toProduction ? ' utilizable' : ''}: faltan ${formatQuantity(state.data.missing, item.unit)}.`,
            );
          }
        }
        // Si la consulta falló no se detiene la captura: el API revisa al guardar.
      }
    } else if (lotsState === 'ready' && !options.some((l) => l.id === draft.lotChoice)) {
      view.problems.push(
        toProduction ? 'Ese lote no puede salir a producción: elige otro.' : 'Elige el lote de nuevo.',
      );
    }

    if (view.problems.length === 0 && base !== null) {
      view.payload = {
        rawMaterialId: item.id,
        lotId: draft.lotChoice === AUTO ? undefined : draft.lotChoice,
        quantity: base,
        notes,
      };
    }
    return view;
  });

  if (isEntry) {
    // El mismo lote nuevo en dos partidas debe llevar la misma caducidad.
    const seen = new Map<string, string>();
    for (const view of views) {
      const item = view.draft.item;
      if (!item || view.blank || view.lockedExpiration) continue;
      const lot = normalizeLot(view.draft.lotNumber) || (item.tracksExpiration ? '' : NO_LOT);
      if (!lot || view.existingLot) continue;
      const key = `${item.id}|${lot}`;
      const expiration = view.draft.expirationDate;
      const first = seen.get(key);
      if (first === undefined) seen.set(key, expiration);
      else if (first !== expiration) {
        view.problems.push('Este lote ya está en otra partida con otra caducidad.');
        view.payload = null;
      }
    }
  } else {
    // Varias partidas del mismo lote no pueden pedir más de lo que tiene.
    const asked = new Map<string, number>();
    for (const view of views) {
      if (view.blank || view.draft.lotChoice === AUTO || view.base === null) continue;
      asked.set(view.draft.lotChoice, (asked.get(view.draft.lotChoice) ?? 0) + view.base);
    }
    for (const view of views) {
      if (view.blank || view.draft.lotChoice === AUTO || view.base === null) continue;
      const lot = view.lotOptions.find((l) => l.id === view.draft.lotChoice);
      if (!lot) continue;
      const total = asked.get(lot.id) ?? 0;
      if (total > lot.quantity + 1e-9) {
        view.problems.push(
          total === view.base
            ? `El lote ${lot.lotNumber} solo tiene ${formatQuantity(lot.quantity, lot.unit)}.`
            : `El lote ${lot.lotNumber} solo tiene ${formatQuantity(lot.quantity, lot.unit)} y entre las partidas se piden ${formatQuantity(total, lot.unit)}.`,
        );
        view.payload = null;
      }
    }

    // La propuesta se calcula partida por partida: si una clave va en varias,
    // entre todas no pueden pedir más de lo que hay.
    const perItem = new Map<string, { asked: number; count: number }>();
    for (const view of views) {
      const item = view.draft.item;
      if (view.blank || !item || view.base === null) continue;
      const acc = perItem.get(item.id) ?? { asked: 0, count: 0 };
      acc.asked += view.base;
      acc.count += 1;
      perItem.set(item.id, acc);
    }
    for (const view of views) {
      const item = view.draft.item;
      if (view.blank || !item || view.base === null || view.problems.length > 0) continue;
      const acc = perItem.get(item.id);
      if (!acc || acc.count < 2 || lotsByItem.get(item.id)?.state !== 'ready') continue;
      const available = view.lotOptions.reduce((sum, lot) => sum + lot.quantity, 0);
      if (acc.asked > available + 1e-6) {
        view.problems.push(
          `Entre las partidas de esta clave se piden ${formatQuantity(acc.asked, item.unit)} y solo hay ${formatQuantity(available, item.unit)}${toProduction ? ' que puedan salir a producción' : ''}.`,
        );
        view.payload = null;
      }
    }
  }

  return views;
}

type HeaderField = 'occurredOn' | 'supplier' | 'productionLot' | 'product' | 'wasteReason' | 'notes';

/** Mismas reglas que validateMovementHeader del API. */
function headerProblems(
  type: ManualMovementType,
  header: HeaderDraft,
  today: string,
): Partial<Record<HeaderField, string>> {
  const out: Partial<Record<HeaderField, string>> = {};
  if (!isIsoDay(header.occurredOn)) out.occurredOn = 'Escribe la fecha del movimiento.';
  else if (header.occurredOn > today) out.occurredOn = 'La fecha no puede ser posterior a hoy.';

  const notes = header.notes.trim();
  switch (type) {
    case 'purchase_entry':
      if (!header.supplier) out.supplier = 'Elige el proveedor de la compra.';
      break;
    case 'supplier_return':
      if (!header.supplier) out.supplier = 'Elige a qué proveedor se devuelve.';
      break;
    case 'production_issue':
      if (!header.productionLot.trim()) out.productionLot = 'Escribe el lote de producción al que se surte.';
      if (header.productOutsideCatalog ? !header.productName.trim() : !header.product) {
        out.product = 'Indica el producto que se va a fabricar.';
      }
      break;
    case 'production_return':
      if (!header.productionLot.trim()) out.productionLot = 'Escribe de qué lote de producción regresa el sobrante.';
      break;
    case 'waste':
      if (!header.wasteReason) out.wasteReason = 'Elige el motivo de la merma.';
      else if (header.wasteReason === 'other' && notes.length < 5) {
        out.notes = 'Explica en la nota el motivo de la merma.';
      }
      break;
    case 'other_entry':
    case 'other_exit':
      if (notes.length < 5) out.notes = 'Explica en la nota a qué se debe el movimiento.';
      break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Pantalla
// ---------------------------------------------------------------------------

export function MovementForm({ group }: { group: MovementGroup }) {
  const config = MOVEMENT_GROUPS[group];
  return (
    <RawMaterialsScreen
      title={config.formTitle}
      subtitle={config.formSubtitle}
      icon={config.icon}
      actions={() => (
        <Link href={config.listHref}>
          <Button type="button" variant="secondary">
            Volver a la lista
          </Button>
        </Link>
      )}
    >
      {(ctx) =>
        ctx.can.move ? (
          // Con otro almacén los lotes son otros: la captura empieza de nuevo.
          <MovementCapture key={ctx.warehouse.id} ctx={ctx} config={config} />
        ) : (
          <RawNotice
            title="Tu usuario no puede registrar movimientos"
            text="Puedes consultar las existencias y los movimientos, pero no capturarlos. Si te corresponde hacerlo, pide el permiso a Sistemas."
          />
        )
      }
    </RawMaterialsScreen>
  );
}

function MovementCapture({ ctx, config }: { ctx: RawScreenContext; config: MovementGroupConfig }) {
  const { warehouse, movementLabels, wasteLabels, today } = ctx;
  const router = useRouter();
  const queryClient = useQueryClient();
  const createMovement = useCreateRawMovement();

  const [type, setType] = useState<ManualMovementType>(config.formTypes[0]);
  const [header, setHeader] = useState<HeaderDraft>(() => ({
    occurredOn: today,
    supplier: null,
    supplierInvoice: '',
    internalReference: '',
    productionLot: '',
    product: null,
    productOutsideCatalog: false,
    productName: '',
    requestedByName: '',
    wasteReason: '',
    notes: '',
  }));
  const [lines, setLines] = useState<LineDraft[]>(() => [blankLine('p1')]);
  const [attempted, setAttempted] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const nextKey = useRef(2);

  const isEntry = MOVEMENT_DIRECTION[type] === 1;
  const toProduction = type === 'production_issue';
  const usesSupplier = type === 'purchase_entry' || type === 'supplier_return';
  const usesProduction = type === 'production_issue' || type === 'production_return';
  const currency = warehouse.currencyCode;

  const patchHeader = (patch: Partial<HeaderDraft>) => setHeader((h) => ({ ...h, ...patch }));
  const patchLine = (key: string, patch: Partial<LineDraft>) =>
    setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const addLine = () => {
    const key = `p${nextKey.current}`;
    nextKey.current += 1;
    setLines((all) => (all.length >= MAX_LINES ? all : [...all, blankLine(key)]));
  };
  const removeLine = (key: string) => {
    const replacement = `p${nextKey.current}`;
    nextKey.current += 1;
    setLines((all) => {
      const rest = all.filter((l) => l.key !== key);
      return rest.length > 0 ? rest : [blankLine(replacement)];
    });
  };
  const changeItem = (key: string, item: RawMaterialLookup | null) =>
    patchLine(key, {
      item,
      captureUnit: item ? captureUnits(item.unit)[0].value : '',
      lotNumber: '',
      expirationDate: '',
      lotChoice: AUTO,
    });

  // Lotes de cada clave capturada (una consulta por clave, compartida con Existencias).
  const itemIds = useMemo(
    () => [...new Set(lines.map((l) => l.item?.id).filter((id): id is string => !!id))],
    [lines],
  );
  const lotQueries = useQueries({
    queries: itemIds.map((rawMaterialId) => {
      const params = {
        warehouseId: warehouse.id,
        rawMaterialId,
        // Entradas: todos (un lote agotado conserva su número y caducidad). Salidas: con existencia.
        filter: isEntry ? ('all' as const) : ('with_stock' as const),
      };
      return {
        queryKey: rawMaterialKeys.lots(params),
        queryFn: () => rawMaterialsService.getLots(params),
        staleTime: 30 * 1000,
        gcTime: 5 * 60 * 1000,
      };
    }),
  });
  const lotsByItem = new Map<string, ItemLots>();
  itemIds.forEach((id, i) => {
    const q = lotQueries[i];
    lotsByItem.set(id, {
      lots: q?.data?.items ?? [],
      state: q?.data ? 'ready' : q?.isError ? 'error' : 'loading',
    });
  });

  // Salidas en «Automático»: con qué lotes se surtiría cada partida.
  const settledLines = useDebouncedValue(lines, 350);
  const suggestTargets = useMemo(() => {
    if (isEntry) return [];
    const seen = new Set<string>();
    const out: Array<{ key: string; rawMaterialId: string; quantity: number }> = [];
    for (const line of settledLines) {
      if (!line.item || line.lotChoice !== AUTO) continue;
      const base = baseQuantity(line);
      if (base === null || quantityProblem(base, line.item.unit)) continue;
      const key = `${line.item.id}|${base}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ key, rawMaterialId: line.item.id, quantity: base });
    }
    return out;
  }, [settledLines, isEntry]);
  const suggestQueries = useQueries({
    queries: suggestTargets.map((target) => ({
      queryKey: [
        ...rawMaterialKeys.inventory(),
        'suggest',
        warehouse.id,
        target.rawMaterialId,
        target.quantity,
        toProduction,
      ] as const,
      queryFn: () =>
        rawMaterialsService.suggestLots({
          warehouseId: warehouse.id,
          rawMaterialId: target.rawMaterialId,
          quantity: target.quantity,
          toProduction,
        }),
      staleTime: 15 * 1000,
      gcTime: 60 * 1000,
      retry: 1,
    })),
  });
  const suggestions = new Map<string, SuggestState>();
  suggestTargets.forEach((target, i) => {
    const q = suggestQueries[i];
    if (q?.data) suggestions.set(target.key, { data: q.data, failed: false });
    else if (q?.isError) suggestions.set(target.key, { data: null, failed: true });
  });

  const views = buildLineViews({ lines, type, occurredOn: header.occurredOn, lotsByItem, suggestions });
  const filled = views.filter((v) => !v.blank);
  const fieldErrors = headerProblems(type, header, today);
  const headerErrorCount = Object.keys(fieldErrors).length;
  const lineErrorCount = filled.filter((v) => v.problems.length > 0).length;
  const waiting = filled.some((v) => v.waiting);
  const totalValue = isEntry
    ? filled.reduce<number | null>((sum, v) => (v.value === null ? sum : (sum ?? 0) + v.value), null)
    : null;
  const distinctItems = new Set(filled.map((v) => v.draft.item?.id).filter(Boolean)).size;
  const show = (field: HeaderField) => (attempted ? fieldErrors[field] : undefined);

  const review = () => {
    setAttempted(true);
    if (filled.length === 0) {
      toast.error('Agrega al menos una partida con su insumo y su cantidad.');
      return;
    }
    if (headerErrorCount > 0 || lineErrorCount > 0) {
      toast.error('Faltan datos o hay algo por corregir: revisa lo marcado en rojo.');
      return;
    }
    if (waiting) {
      toast.error('Se está revisando la existencia. Espera un momento y vuelve a intentar.');
      return;
    }
    setConfirming(true);
  };

  const save = async () => {
    const payloadLines = filled.map((v) => v.payload).filter((p): p is RawMovementLineInput => p !== null);
    if (payloadLines.length !== filled.length) {
      setConfirming(false);
      return;
    }
    const dto: RawMovementInput = {
      warehouseId: warehouse.id,
      type,
      occurredOn: header.occurredOn,
      supplierId: usesSupplier ? header.supplier?.id : undefined,
      supplierInvoice: usesSupplier ? clean(header.supplierInvoice) : undefined,
      internalReference: type === 'waste' ? undefined : clean(header.internalReference),
      productionLot: usesProduction ? clean(header.productionLot) : undefined,
      productId: usesProduction && !header.productOutsideCatalog ? header.product?.id : undefined,
      productName: usesProduction && header.productOutsideCatalog ? clean(header.productName) : undefined,
      requestedByName: toProduction ? clean(header.requestedByName) : undefined,
      wasteReason: type === 'waste' && header.wasteReason ? header.wasteReason : undefined,
      notes: clean(header.notes),
      lines: payloadLines,
    };
    try {
      const movement = await createMovement.mutateAsync(dto);
      toast.success(`${movement.typeLabel} registrada con el folio ${movement.folio}`);
      router.push(config.listHref);
    } catch (err) {
      setConfirming(false);
      // La existencia pudo cambiar mientras se capturaba: se vuelve a pedir.
      queryClient.invalidateQueries({ queryKey: rawMaterialKeys.inventory() });
      toast.error(rawErrorMessage(err, 'No se pudo registrar el movimiento. Revisa tu conexión y vuelve a intentar.'), {
        duration: 12000,
      });
    }
  };

  const notesRequired =
    type === 'other_entry' || type === 'other_exit' || (type === 'waste' && header.wasteReason === 'other');

  return (
    <div className="space-y-6">
      <Card className="py-0">
        <CardContent className="space-y-5 p-5">
          {config.formTypes.length > 1 && (
            <div className="space-y-2">
              <p className="text-sm font-medium text-gray-900">¿Qué vas a registrar?</p>
              <div role="radiogroup" aria-label="Tipo de movimiento" className="flex flex-wrap gap-2">
                {config.formTypes.map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="radio"
                    aria-checked={t === type}
                    onClick={() => setType(t)}
                    className={cn(
                      'rounded-md border px-3 py-2 text-sm font-medium transition-colors active:scale-[0.98]',
                      t === type
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-white text-gray-700 hover:bg-muted',
                    )}
                  >
                    {movementLabels[t]}
                  </button>
                ))}
              </div>
            </div>
          )}
          <p className="text-sm text-gray-600">
            <span className="font-medium text-gray-900">{warehouse.name}.</span> {TYPE_HELP[type]}
          </p>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <FormField id="mp-mov-date" label="Fecha del movimiento" error={show('occurredOn')}>
              <Input
                id="mp-mov-date"
                type="date"
                value={header.occurredOn}
                max={today}
                aria-invalid={!!show('occurredOn') || undefined}
                onChange={(e) => patchHeader({ occurredOn: e.target.value })}
              />
            </FormField>

            {usesSupplier && (
              <>
                <FormField
                  id="mp-mov-supplier"
                  label="Proveedor"
                  error={show('supplier')}
                  className="md:col-span-2 xl:col-span-1"
                >
                  <RawSupplierPicker
                    id="mp-mov-supplier"
                    value={header.supplier}
                    onChange={(supplier) => patchHeader({ supplier })}
                    invalid={!!show('supplier')}
                    clearable
                  />
                </FormField>
                <FormField
                  id="mp-mov-invoice"
                  label={type === 'purchase_entry' ? 'Factura o remisión (opcional)' : 'Nota de crédito o factura (opcional)'}
                >
                  <Input
                    id="mp-mov-invoice"
                    value={header.supplierInvoice}
                    maxLength={60}
                    autoComplete="off"
                    onChange={(e) => patchHeader({ supplierInvoice: e.target.value })}
                  />
                </FormField>
              </>
            )}

            {usesProduction && (
              <>
                <FormField id="mp-mov-prodlot" label="Lote de producción" error={show('productionLot')}>
                  <Input
                    id="mp-mov-prodlot"
                    value={header.productionLot}
                    maxLength={60}
                    autoComplete="off"
                    aria-invalid={!!show('productionLot') || undefined}
                    onChange={(e) => patchHeader({ productionLot: e.target.value })}
                  />
                </FormField>
                <FormField
                  id="mp-mov-product"
                  label={toProduction ? 'Producto que se fabrica' : 'Producto (opcional)'}
                  error={show('product')}
                  className="md:col-span-2 xl:col-span-1"
                >
                  {header.productOutsideCatalog ? (
                    <Input
                      id="mp-mov-product"
                      value={header.productName}
                      maxLength={200}
                      autoComplete="off"
                      placeholder="Nombre del producto"
                      aria-invalid={!!show('product') || undefined}
                      onChange={(e) => patchHeader({ productName: e.target.value })}
                    />
                  ) : (
                    <FinishedProductPicker
                      id="mp-mov-product"
                      value={header.product}
                      onChange={(product) => patchHeader({ product })}
                      invalid={!!show('product')}
                      clearable
                    />
                  )}
                  <button
                    type="button"
                    className="mt-1 text-xs text-primary underline-offset-2 hover:underline"
                    onClick={() => patchHeader({ productOutsideCatalog: !header.productOutsideCatalog })}
                  >
                    {header.productOutsideCatalog ? 'Buscarlo en el catálogo' : 'No está en el catálogo'}
                  </button>
                </FormField>
              </>
            )}

            {toProduction && (
              <FormField id="mp-mov-requested" label="Quién solicita (opcional)">
                <Input
                  id="mp-mov-requested"
                  value={header.requestedByName}
                  maxLength={120}
                  autoComplete="off"
                  onChange={(e) => patchHeader({ requestedByName: e.target.value })}
                />
              </FormField>
            )}

            {type === 'waste' && (
              <FormField id="mp-mov-waste" label="Motivo de la merma" error={show('wasteReason')}>
                <Select
                  value={header.wasteReason || undefined}
                  onValueChange={(value) => patchHeader({ wasteReason: value as WasteReason })}
                >
                  <SelectTrigger
                    id="mp-mov-waste"
                    className="w-full"
                    aria-invalid={!!show('wasteReason') || undefined}
                  >
                    <SelectValue placeholder="Elige el motivo" />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.entries(wasteLabels) as Array<[WasteReason, string]>).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
            )}

            {type !== 'waste' && (
              <FormField
                id="mp-mov-reference"
                label={toProduction ? 'Folio del vale (opcional)' : 'Folio interno (opcional)'}
              >
                <Input
                  id="mp-mov-reference"
                  value={header.internalReference}
                  maxLength={60}
                  autoComplete="off"
                  onChange={(e) => patchHeader({ internalReference: e.target.value })}
                />
              </FormField>
            )}

            <FormField
              id="mp-mov-notes"
              label={notesRequired ? 'Nota (explica a qué se debe)' : 'Nota (opcional)'}
              error={show('notes')}
              className="md:col-span-2 xl:col-span-4"
            >
              <Textarea
                id="mp-mov-notes"
                value={header.notes}
                maxLength={1000}
                rows={2}
                aria-invalid={!!show('notes') || undefined}
                onChange={(e) => patchHeader({ notes: e.target.value })}
              />
            </FormField>
          </div>
        </CardContent>
      </Card>

      <Card className="py-0">
        <CardContent className="space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-gray-900">Partidas</h2>
              <p className="text-sm text-gray-600">
                {isEntry
                  ? 'Una partida por cada lote que entra. Las cantidades se capturan en kilos, litros o piezas.'
                  : type === 'waste'
                    ? 'Una partida por cada lote que se da de baja. Si no eliges lote, se descuenta primero del que caduca antes (incluye caducados y retenidos).'
                    : 'Elige el lote o déjalo en «Automático» para que salga primero lo que caduca antes.'}
              </p>
            </div>
            <Button type="button" variant="outline" onClick={addLine} disabled={lines.length >= MAX_LINES}>
              <PlusIcon className="h-5 w-5" />
              Agregar partida
            </Button>
          </div>

          <div className="space-y-3">
            {views.map((view, index) =>
              isEntry ? (
                <EntryLine
                  key={view.draft.key}
                  view={view}
                  index={index}
                  lots={view.draft.item ? (lotsByItem.get(view.draft.item.id)?.lots ?? []) : []}
                  currency={currency}
                  showProblems={attempted}
                  onChange={(patch) => patchLine(view.draft.key, patch)}
                  onItemChange={(item) => changeItem(view.draft.key, item)}
                  onRemove={() => removeLine(view.draft.key)}
                />
              ) : (
                <ExitLine
                  key={view.draft.key}
                  view={view}
                  index={index}
                  showProblems={attempted}
                  onChange={(patch) => patchLine(view.draft.key, patch)}
                  onItemChange={(item) => changeItem(view.draft.key, item)}
                  onRemove={() => removeLine(view.draft.key)}
                />
              ),
            )}
          </div>

          {lines.length >= MAX_LINES && (
            <p className="text-sm text-amber-700">
              Un movimiento admite hasta {MAX_LINES} partidas. Para más, guarda este y registra otro.
            </p>
          )}
          {lines.length > 3 && lines.length < MAX_LINES && (
            <Button type="button" variant="outline" onClick={addLine}>
              <PlusIcon className="h-5 w-5" />
              Agregar partida
            </Button>
          )}
        </CardContent>
      </Card>

      <Card className="py-0">
        <CardContent className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="text-sm text-gray-700">
            <p>
              <span className="font-semibold text-gray-900">
                {filled.length} {filled.length === 1 ? 'partida' : 'partidas'}
              </span>
              {filled.length > 0 && ` de ${distinctItems} ${distinctItems === 1 ? 'clave' : 'claves'}`}
              {totalValue !== null && (
                <>
                  {' · valor '}
                  <span className="font-semibold text-gray-900">{formatMoney(totalValue, currency)}</span>
                </>
              )}
            </p>
            {attempted && (headerErrorCount > 0 || lineErrorCount > 0) && (
              <p className="mt-1 text-red-700">
                {headerErrorCount > 0 && 'Faltan datos del movimiento. '}
                {lineErrorCount > 0 &&
                  `${lineErrorCount} ${lineErrorCount === 1 ? 'partida tiene' : 'partidas tienen'} algo por corregir.`}
              </p>
            )}
            {waiting && (
              <p className="mt-1 flex items-center gap-1 text-gray-500">
                <ArrowPathIcon className="h-4 w-4 animate-spin" />
                Revisando la existencia…
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href={config.listHref}>
              <Button type="button" variant="outline">
                Cancelar
              </Button>
            </Link>
            <Button type="button" onClick={review} disabled={createMovement.isPending}>
              <CheckIcon className="h-5 w-5" />
              {config.newLabel}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Dialog open={confirming} onOpenChange={(open) => !open && !createMovement.isPending && setConfirming(false)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{movementLabels[type]}</DialogTitle>
            <DialogDescription>
              {warehouse.name} · {formatDay(header.occurredOn)}. Revisa antes de guardar: al registrar, la existencia
              cambia de inmediato.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="rounded-md bg-gray-50 p-3 text-gray-700">
              {usesSupplier && header.supplier && <p>Proveedor: {header.supplier.name}</p>}
              {usesProduction && header.productionLot.trim() && (
                <p>Lote de producción: {normalizeLot(header.productionLot)}</p>
              )}
              {usesProduction && (header.productOutsideCatalog ? header.productName.trim() : header.product) && (
                <p>
                  Producto:{' '}
                  {header.productOutsideCatalog
                    ? header.productName.trim()
                    : `${header.product?.code} · ${header.product?.name}`}
                </p>
              )}
              {type === 'waste' && header.wasteReason && <p>Motivo: {wasteLabels[header.wasteReason]}</p>}
              <p className="font-semibold text-gray-900">
                {filled.length} {filled.length === 1 ? 'partida' : 'partidas'}
                {totalValue !== null && ` · valor ${formatMoney(totalValue, currency)}`}
              </p>
            </div>
            <ul className="divide-y divide-border rounded-md border border-border">
              {filled.slice(0, 12).map((view) => (
                <li key={view.draft.key} className="flex items-start justify-between gap-3 px-3 py-2">
                  <div className="min-w-0">
                    <p className="font-mono text-sm font-semibold text-gray-900">{view.draft.item?.code}</p>
                    <p className="truncate text-xs text-gray-600">{view.draft.item?.name}</p>
                    <p className="text-xs text-gray-500">{confirmLotText(view, isEntry)}</p>
                  </div>
                  <span
                    className={cn(
                      'shrink-0 whitespace-nowrap font-semibold tabular-nums',
                      isEntry ? 'text-emerald-700' : 'text-red-700',
                    )}
                  >
                    {isEntry ? '+' : '−'}
                    {view.base !== null && view.draft.item ? formatQuantity(view.base, view.draft.item.unit) : ''}
                  </span>
                </li>
              ))}
            </ul>
            {filled.length > 12 && (
              <p className="text-xs text-gray-500">…y {filled.length - 12} partidas más.</p>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirming(false)}
              disabled={createMovement.isPending}
            >
              Seguir editando
            </Button>
            <Button type="button" onClick={save} disabled={createMovement.isPending}>
              {createMovement.isPending ? 'Guardando…' : 'Guardar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function confirmLotText(view: LineView, isEntry: boolean): string {
  const item = view.draft.item;
  if (!item) return '';
  if (isEntry) {
    const lot = normalizeLot(view.draft.lotNumber) || NO_LOT;
    const expiration = view.lockedExpiration ?? (view.draft.expirationDate || null);
    return `Lote ${lot}${expiration ? ` · caduca ${formatDay(expiration)}` : ' · sin caducidad'}`;
  }
  if (view.draft.lotChoice === AUTO) {
    const allocations = view.suggestion?.allocations ?? [];
    return allocations.length > 0
      ? `Sale de: ${allocations.map((a) => a.lotNumber).join(', ')}`
      : 'Sale primero lo que caduca antes';
  }
  const lot = view.lotOptions.find((l) => l.id === view.draft.lotChoice);
  return lot ? `Lote ${lot.lotNumber}` : '';
}

// ---------------------------------------------------------------------------
// Piezas del formulario
// ---------------------------------------------------------------------------

function FormField({
  id,
  label,
  error,
  className,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn('min-w-0 space-y-1.5', className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && <p className="text-xs text-red-700">{error}</p>}
    </div>
  );
}

function LineField({
  id,
  label,
  className,
  children,
}: {
  id?: string;
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn('min-w-0 space-y-1', className)}>
      <Label htmlFor={id} className="text-xs font-normal text-gray-600">
        {label}
      </Label>
      {children}
    </div>
  );
}

function LineFrame({
  view,
  index,
  showProblems,
  onRemove,
  children,
  footer,
}: {
  view: LineView;
  index: number;
  showProblems: boolean;
  onRemove: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const item = view.draft.item;
  const problems = showProblems ? view.problems : [];
  return (
    <div
      className={cn(
        'rounded-lg border bg-white p-3',
        problems.length > 0 ? 'border-red-300' : 'border-border',
      )}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-gray-700">Partida {index + 1}</span>
          {item && !item.unitConfirmed && (
            <Pill tone="notice">Unidad por confirmar: revisa que se lleve en {UNIT_NAMES[item.unit]}</Pill>
          )}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          title="Quitar partida"
          aria-label={`Quitar la partida ${index + 1}`}
          className="text-gray-500 hover:bg-red-50 hover:text-red-700"
          onClick={onRemove}
        >
          <TrashIcon className="h-4 w-4" />
        </Button>
      </div>
      {children}
      {footer}
      {problems.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-sm text-red-700">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** «= 25,000 g» cuando se captura en kilos o litros, para ver lo que se guarda. */
function BaseEcho({ view }: { view: LineView }) {
  const item = view.draft.item;
  if (!item || view.base === null || captureFactor(view.draft) === 1) return null;
  return <p className="text-right text-xs text-gray-500">= {formatQuantity(view.base, item.unit)}</p>;
}

interface LineProps {
  view: LineView;
  index: number;
  showProblems: boolean;
  onChange: (patch: Partial<LineDraft>) => void;
  onItemChange: (item: RawMaterialLookup | null) => void;
  onRemove: () => void;
}

function EntryLine({
  view,
  index,
  lots,
  currency,
  showProblems,
  onChange,
  onItemChange,
  onRemove,
}: LineProps & { lots: RawLot[]; currency: string }) {
  const { draft } = view;
  const item = draft.item;
  const id = `mp-line-${draft.key}`;
  const big = item ? bigUnit(item.unit) : null;
  const locked = view.lockedExpiration;

  let lotHint: string | null = null;
  if (item && view.existingLot) {
    lotHint = `Lote ya registrado${
      view.existingLot.expirationDate ? '' : ' sin caducidad'
    } · hay ${formatQuantity(view.existingLot.quantity, item.unit)}`;
  } else if (item && view.isNewLot) {
    lotHint = 'Lote nuevo';
  }

  return (
    <LineFrame view={view} index={index} showProblems={showProblems} onRemove={onRemove}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6 xl:grid-cols-12">
        <LineField id={`${id}-item`} label="Insumo" className="col-span-2 md:col-span-6 xl:col-span-4">
          <RawItemPicker id={`${id}-item`} value={item} onChange={onItemChange} />
        </LineField>
        <LineField id={`${id}-lot`} label="Número de lote" className="col-span-1 md:col-span-3 xl:col-span-2">
          <Input
            id={`${id}-lot`}
            value={draft.lotNumber}
            maxLength={60}
            autoComplete="off"
            list={`${id}-lots`}
            disabled={!item}
            placeholder={item && !item.tracksExpiration ? 'En blanco = SIN LOTE' : ''}
            onChange={(e) => onChange({ lotNumber: e.target.value })}
            className="font-mono uppercase placeholder:font-sans placeholder:normal-case"
          />
          <datalist id={`${id}-lots`}>
            {lots.slice(0, 60).map((lot) => (
              <option key={lot.id} value={lot.lotNumber}>
                {lot.expirationDate ? `caduca ${formatDay(lot.expirationDate)}` : 'sin caducidad'}
              </option>
            ))}
          </datalist>
          {lotHint && <p className="text-xs text-gray-500">{lotHint}</p>}
        </LineField>
        <LineField
          id={`${id}-exp`}
          label={item && !item.tracksExpiration ? 'Caducidad (opcional)' : 'Caducidad'}
          className="col-span-1 md:col-span-3 xl:col-span-2"
        >
          <Input
            id={`${id}-exp`}
            type="date"
            value={locked ?? draft.expirationDate}
            disabled={!item || !!locked}
            onChange={(e) => onChange({ expirationDate: e.target.value })}
          />
          {locked && <p className="text-xs text-gray-500">La del lote ya registrado</p>}
        </LineField>
        <LineField id={`${id}-qty`} label="Cantidad" className="col-span-1 md:col-span-3 xl:col-span-2">
          {item ? (
            <QuantityField
              id={`${id}-qty`}
              unit={item.unit}
              value={draft.quantity}
              captureUnit={draft.captureUnit}
              onValueChange={(quantity) => onChange({ quantity })}
              onCaptureUnitChange={(captureUnit) => onChange({ captureUnit })}
            />
          ) : (
            <Input id={`${id}-qty`} disabled placeholder="Elige el insumo" />
          )}
          <BaseEcho view={view} />
        </LineField>
        <LineField
          id={`${id}-cost`}
          label={big ? `Costo por ${big.value} (${currency}, opcional)` : 'Costo (opcional)'}
          className="col-span-1 md:col-span-3 xl:col-span-2"
        >
          <Input
            id={`${id}-cost`}
            inputMode="decimal"
            autoComplete="off"
            value={draft.cost}
            disabled={!item}
            placeholder="Sin costo"
            onChange={(e) => onChange({ cost: e.target.value })}
            className="text-right tabular-nums"
          />
          {view.value !== null && (
            <p className="text-right text-xs text-gray-500">= {formatMoney(view.value, currency)}</p>
          )}
        </LineField>
        <LineField id={`${id}-notes`} label="Nota de la partida (opcional)" className="col-span-2 md:col-span-6 xl:col-span-12">
          <Input
            id={`${id}-notes`}
            value={draft.notes}
            maxLength={300}
            autoComplete="off"
            onChange={(e) => onChange({ notes: e.target.value })}
          />
        </LineField>
      </div>
    </LineFrame>
  );
}

function lotOptionLabel(lot: RawLot): string {
  return [
    lot.lotNumber,
    lot.expirationDate ? `caduca ${formatDay(lot.expirationDate)}` : 'sin caducidad',
    `hay ${formatQuantity(lot.quantity, lot.unit)}`,
    lot.expiryStatus === 'expired' ? 'CADUCADO' : null,
    lot.status === 'blocked' ? 'RETENIDO' : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

function ExitLine({ view, index, showProblems, onChange, onItemChange, onRemove }: LineProps) {
  const { draft } = view;
  const item = draft.item;
  const id = `mp-line-${draft.key}`;
  const chosen = draft.lotChoice === AUTO ? null : view.lotOptions.find((l) => l.id === draft.lotChoice);
  const allocations = draft.lotChoice === AUTO ? (view.suggestion?.allocations ?? []) : [];

  return (
    <LineFrame
      view={view}
      index={index}
      showProblems={showProblems}
      onRemove={onRemove}
      footer={
        item && allocations.length > 0 && view.suggestion?.missing === 0 ? (
          <p className="mt-2 text-xs text-gray-600">
            Sale de:{' '}
            {allocations
              .map(
                (a) =>
                  `${a.lotNumber}${a.expirationDate ? ` (caduca ${formatDay(a.expirationDate)})` : ''}: ${formatQuantity(a.quantity, item.unit)}`,
              )
              .join(' · ')}
          </p>
        ) : item && !showProblems && view.suggestion && view.suggestion.missing > 0 ? (
          <p className="mt-2 text-sm text-red-700">
            No alcanza la existencia: faltan {formatQuantity(view.suggestion.missing, item.unit)}.
          </p>
        ) : null
      }
    >
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6 xl:grid-cols-12">
        <LineField id={`${id}-item`} label="Insumo" className="col-span-2 md:col-span-6 xl:col-span-4">
          <RawItemPicker id={`${id}-item`} value={item} onChange={onItemChange} />
        </LineField>
        <LineField id={`${id}-qty`} label="Cantidad" className="col-span-2 md:col-span-2 xl:col-span-2">
          {item ? (
            <QuantityField
              id={`${id}-qty`}
              unit={item.unit}
              value={draft.quantity}
              captureUnit={draft.captureUnit}
              onValueChange={(quantity) => onChange({ quantity })}
              onCaptureUnitChange={(captureUnit) => onChange({ captureUnit })}
            />
          ) : (
            <Input id={`${id}-qty`} disabled placeholder="Elige el insumo" />
          )}
          <BaseEcho view={view} />
        </LineField>
        <LineField id={`${id}-lot`} label="Lote" className="col-span-2 md:col-span-4 xl:col-span-3">
          <Select value={draft.lotChoice} onValueChange={(lotChoice) => onChange({ lotChoice })} disabled={!item}>
            <SelectTrigger id={`${id}-lot`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={AUTO}>Automático: primero lo que caduca antes</SelectItem>
              {view.lotOptions.map((lot) => (
                <SelectItem key={lot.id} value={lot.id}>
                  {lotOptionLabel(lot)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {chosen && item && (
            <p className="text-xs text-gray-500">Disponible: {formatQuantity(chosen.quantity, item.unit)}</p>
          )}
        </LineField>
        <LineField id={`${id}-notes`} label="Nota de la partida (opcional)" className="col-span-2 md:col-span-6 xl:col-span-3">
          <Input
            id={`${id}-notes`}
            value={draft.notes}
            maxLength={300}
            autoComplete="off"
            onChange={(e) => onChange({ notes: e.target.value })}
          />
        </LineField>
      </div>
    </LineFrame>
  );
}
