'use client';

import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeftIcon,
  ArrowDownTrayIcon,
  PlusIcon,
  TrashIcon,
  MagnifyingGlassIcon,
  BuildingStorefrontIcon,
  CubeIcon,
  DocumentTextIcon,
  ExclamationTriangleIcon,
  MinusIcon,
  XMarkIcon,
  InformationCircleIcon,
  CheckCircleIcon,
  ArrowDownIcon,
  QueueListIcon,
} from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { useCreateMovement, useBranchStock } from '@/hooks/useInventory';
import { inventoryService } from '@/services/inventory.service';
import {
  foreignBulkMessage,
  splitLookupFailures,
  toProductLookupFailure,
  type ProductLookupFailure,
} from '@/lib/inventory/foreign-product';
import { useActiveBranches } from '@/hooks/useBranches';
import {
  MovementType,
  MovementReason,
  type CreateMovementDto,
  type MovementDto,
} from '@/types/inventory';
import { generateMovementTicketPdf } from '@/lib/generate-movement-ticket';
import { LotEntriesList } from '@/components/inventory/LotEntriesList';
import type { LotEntry } from '@/types/inventory';

// ================================================================
// ENTRY REASONS
// ================================================================
const ENTRY_REASONS = [
  { value: MovementReason.PURCHASE, label: 'Compra a proveedor' },
  { value: MovementReason.RETURN_FROM_CUSTOMER, label: 'Devolución de cliente' },
  { value: MovementReason.INITIAL_STOCK, label: 'Stock inicial' },
  { value: MovementReason.PRODUCTION, label: 'Producción' },
  { value: MovementReason.FOUND, label: 'Producto encontrado' },
  // Operaciones (8-dic-2026): una entrada que corrige existencias. El API ya lo
  // acepta (mismo motivo `adjustment` de las salidas; categoría «ajuste»).
  { value: MovementReason.ADJUSTMENT, label: 'Ajuste de inventario' },
  // Operaciones (10-dic-2026): una entrada que no encaja en las anteriores.
  // Igual que en las salidas, exige notas que digan de qué se trata (el API
  // también las pide con el motivo `other`).
  { value: MovementReason.OTHER, label: 'Otros (detallar en notas)' },
];

interface EntryItem {
  productId: string;
  productCode: string;
  productName: string;
  quantity: number;
  currentStock: number;
  lots: LotEntry[];
  unitCost?: number;
  productType?: string;
}

export default function NuevaEntradaPage() {
  const router = useRouter();
  const createMovement = useCreateMovement();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const skuInputRef = useRef<HTMLInputElement>(null);

  const [formData, setFormData] = useState({
    branchId: '',
    reason: '' as MovementReason | '',
    notes: '',
    referenceNumber: '',
  });
  const [items, setItems] = useState<EntryItem[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [skuCode, setSkuCode] = useState('');
  const [skuSearching, setSkuSearching] = useState(false);
  const [showProductSearch, setShowProductSearch] = useState(false);
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkProcessing, setBulkProcessing] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [createdMovement, setCreatedMovement] = useState<MovementDto | null>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  const { data: branches } = useActiveBranches();

  const { data: branchStockData, isLoading: isLoadingStock } = useBranchStock(
    formData.branchId,
    // Solo claves del país de la sucursal (México y Frontera cuentan como uno).
    { search: searchTerm || undefined, limit: 20, forMovement: 'entry' }
  );

  const filteredProducts = useMemo(() => {
    if (!branchStockData?.data) return [];
    return branchStockData.data.map((stock) => ({
      id: stock.productId,
      code: stock.productCode,
      name: stock.productName,
      currentStock: stock.quantityAvailable,
      productType: stock.productType,
    }));
  }, [branchStockData]);

  useEffect(() => {
    if (showProductSearch && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [showProductSearch]);

  const handleSkuSearch = async () => {
    const parts = skuCode.split(',');
    const sku = parts[0].trim();
    const qty = parts.length > 1 ? parseInt(parts[1].trim(), 10) : undefined;
    const quantity = qty && !isNaN(qty) && qty >= 1 ? qty : undefined;

    if (!sku) return;
    setSkuSearching(true);
    try {
      const p = await inventoryService.getMovementProduct(formData.branchId, sku, 'entry');
      if (!p || !p.id) {
        toast.error(`Producto no encontrado: ${sku}`);
        return;
      }
      if (items.some((item) => item.productId === p.id)) {
        if (quantity) {
          handleQuantityChange(p.id, quantity);
          toast.success(`Cantidad actualizada: ${p.name} → ${quantity}`);
        } else {
          toast.info(`${p.name} ya está en la lista`);
        }
        setSkuCode('');
        return;
      }
      setItems([
        ...items,
        {
          productId: p.id,
          productCode: p.code || sku,
          productName: p.name,
          quantity: quantity || 1,
          currentStock: p.stock ?? 0,
          lots: [],
          productType: p.productType ?? undefined,
        },
      ]);
      toast.success(`${p.name}${quantity ? ` x${quantity}` : ''} agregado`);
      setSkuCode('');
    } catch (error) {
      // Una clave de otro país trae el motivo del servidor (en qué países sí tiene precio).
      toast.error(toProductLookupFailure(error, sku).message);
    } finally {
      setSkuSearching(false);
    }
  };

  const parseBulkLines = useCallback((text: string) => {
    return text
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .map((line) => {
        const parts = line.split(',');
        const sku = parts[0].trim();
        const qty = parts.length > 1 ? parseInt(parts[1].trim(), 10) : 1;
        return { sku, quantity: isNaN(qty) || qty < 1 ? 1 : qty };
      })
      .filter((item) => item.sku.length > 0);
  }, []);

  const bulkLines = parseBulkLines(bulkText);

  const handleBulkAdd = useCallback(async () => {
    if (bulkLines.length === 0) return;
    setBulkProcessing(true);

    const results = await Promise.all(
      bulkLines.map(async ({ sku, quantity }) => {
        try {
          const product = await inventoryService.getMovementProduct(formData.branchId, sku, 'entry');
          return { ok: true as const, product, quantity, sku };
        } catch (error) {
          return { ok: false as const, failure: toProductLookupFailure(error, sku) };
        }
      })
    );

    let added = 0;
    const failures: ProductLookupFailure[] = [];
    const newItems = [...items];

    for (const result of results) {
      if (!result.ok) {
        failures.push(result.failure);
        continue;
      }
      const { product: p, quantity } = result;
      const existing = newItems.find((item) => item.productId === p.id);
      if (existing) {
        existing.quantity = quantity;
      } else {
        newItems.push({
          productId: p.id,
          productCode: p.code || result.sku,
          productName: p.name,
          quantity,
          currentStock: p.stock ?? 0,
          lots: [],
          productType: p.productType ?? undefined,
        });
        added++;
      }
    }

    setItems(newItems);

    if (added > 0) {
      toast.success(`${added} producto${added > 1 ? 's' : ''} agregado${added > 1 ? 's' : ''}`);
    }
    const { notFound, foreign } = splitLookupFailures(failures);
    if (notFound.length > 0) {
      toast.error(`SKU no encontrados: ${notFound.join(', ')}`);
    }
    if (foreign.length > 0) {
      toast.error(foreignBulkMessage(foreign));
    }

    setBulkProcessing(false);
    setBulkText('');
    setBulkMode(false);
  }, [bulkLines, formData.branchId, items]);

  const selectedBranch = branches?.find((b) => b.id === formData.branchId);
  const selectedReasonLabel = ENTRY_REASONS.find((r) => r.value === formData.reason)?.label || '';

  const handleAddProduct = (product: { id: string; code: string; name: string; currentStock: number; productType?: string }) => {
    if (items.some((item) => item.productId === product.id)) return;
    setItems([
      ...items,
      {
        productId: product.id,
        productCode: product.code,
        productName: product.name,
        quantity: 1,
        currentStock: product.currentStock,
        lots: [],
        productType: product.productType,
      },
    ]);
    setShowProductSearch(false);
    setSearchTerm('');
  };

  const handleRemoveItem = (productId: string) => {
    setItems(items.filter((item) => item.productId !== productId));
  };

  const handleQuantityChange = (productId: string, quantity: number) => {
    setItems(
      items.map((item) =>
        item.productId === productId
          ? { ...item, quantity: Math.max(1, quantity) }
          : item
      )
    );
  };

  const handleLotsChange = (productId: string, lots: LotEntry[]) => {
    setItems(items.map((item) => item.productId === productId ? { ...item, lots } : item));
  };

  const handleUnitCostChange = (productId: string, value: string) => {
    const parsed = value === '' ? undefined : parseFloat(value);
    setItems(items.map((item) => item.productId === productId ? { ...item, unitCost: parsed } : item));
  };

  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = {};
    if (!formData.branchId) newErrors.branchId = 'Selecciona la sucursal';
    if (!formData.reason) newErrors.reason = 'Selecciona el motivo de la entrada';
    if (formData.reason === MovementReason.OTHER && !formData.notes.trim()) {
      newErrors.notes = 'Con el motivo "Otros" escribe de qué se trata la entrada';
    }
    if (items.length === 0) newErrors.items = 'Agrega al menos un producto';

    for (const item of items) {
      if (item.lots.length > 0) {
        const lotNumbers = item.lots.map((l) => l.lotNumber.trim()).filter(Boolean);
        const hasDupes = new Set(lotNumbers).size !== lotNumbers.length;
        if (hasDupes) {
          newErrors[`lots-${item.productId}`] = `${item.productName}: lotes duplicados`;
        }
        for (const lot of item.lots) {
          if (!lot.lotNumber.trim() || !lot.expirationDate || lot.quantity < 1) {
            newErrors[`lots-${item.productId}`] = `${item.productName}: lote incompleto (núm, CAD o cantidad)`;
            break;
          }
        }
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    const movementData: CreateMovementDto = {
      branchId: formData.branchId,
      movementType: MovementType.ENTRY,
      reason: formData.reason as MovementReason,
      notes: formData.notes || undefined,
      referenceNumber: formData.referenceNumber || undefined,
      items: items.map((item) => {
        const lotsTotal = item.lots.reduce((sum, l) => sum + l.quantity, 0);
        return {
          productId: item.productId,
          quantity: item.lots.length > 0 ? lotsTotal : item.quantity,
          lots: item.lots.length > 0
            ? item.lots.map((l) => ({ lotId: l.lotId, lotNumber: l.lotNumber, expirationDate: l.expirationDate, quantity: l.quantity }))
            : undefined,
          unitCost: item.unitCost || undefined,
        };
      }),
    };

    try {
      const result = await createMovement.mutateAsync(movementData);
      toast.success('Entrada creada correctamente');
      setCreatedMovement(result);
    } catch (error) {
      const message = (error as { response?: { data?: { message?: string } } } | null)?.response?.data?.message;
      toast.error(message || 'Error al crear la entrada');
    }
  };

  const totalItems = items.reduce((sum, item) => {
    const lotsTotal = item.lots.reduce((s, l) => s + l.quantity, 0);
    return sum + (item.lots.length > 0 ? lotsTotal : item.quantity);
  }, 0);
  const totalProducts = items.length;

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b">
        <div className="px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <Link
                href="/admin/inventario/entradas"
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <ArrowLeftIcon className="h-5 w-5 text-gray-600" />
              </Link>
              <div>
                <h1 className="text-2xl font-bold text-gray-900">Nueva Entrada</h1>
                <p className="text-gray-500 text-sm mt-0.5">
                  Registrar entrada de producto al inventario
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Link
                href="/admin/inventario/entradas"
                className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 text-sm font-medium transition-colors"
              >
                Cancelar
              </Link>
              <button
                type="submit"
                form="entry-form"
                disabled={createMovement.isPending || items.length === 0}
                className="px-5 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium flex items-center gap-2"
              >
                {createMovement.isPending ? (
                  <>
                    <div className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Creando...
                  </>
                ) : (
                  <>
                    <ArrowDownIcon className="h-4 w-4" />
                    Crear Entrada
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="px-4 sm:px-6 lg:px-8 py-8">
        <form id="entry-form" onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left Column */}
            <div className="lg:col-span-2 space-y-6">
              {/* Branch Selection */}
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                <h2 className="text-base font-semibold text-gray-900 mb-5 flex items-center gap-2">
                  <BuildingStorefrontIcon className="h-5 w-5 text-green-600" />
                  Sucursal
                </h2>
                <div
                  className={`rounded-lg border-2 p-4 transition-colors ${
                    formData.branchId
                      ? 'border-green-200 bg-green-50/30'
                      : errors.branchId
                        ? 'border-red-300 bg-red-50/30'
                        : 'border-gray-200'
                  }`}
                >
                  <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
                    Sucursal destino de la entrada
                  </p>
                  <SearchableSelect
                    options={(branches ?? []).map((branch) => ({
                      value: branch.id,
                      label: branch.name,
                    }))}
                    value={formData.branchId}
                    onChange={(val) => {
                      setFormData({ ...formData, branchId: val });
                      setItems([]);
                    }}
                    showAllOption={false}
                    placeholder="Seleccionar sucursal..."
                  />
                  {errors.branchId && (
                    <p className="mt-1.5 text-xs text-red-500">{errors.branchId}</p>
                  )}
                </div>
              </div>

              {/* Products */}
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                <div className="flex items-center justify-between mb-5">
                  <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
                    <CubeIcon className="h-5 w-5 text-green-600" />
                    Productos a Ingresar
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      if (!formData.branchId) {
                        setErrors({ ...errors, branchId: 'Selecciona la sucursal primero' });
                        return;
                      }
                      setShowProductSearch(true);
                    }}
                    disabled={!formData.branchId}
                    className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <PlusIcon className="h-4 w-4" />
                    Agregar Producto
                  </button>
                </div>

                {!formData.branchId && (
                  <div className="flex items-center gap-2 mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-700">
                    <InformationCircleIcon className="h-5 w-5 flex-shrink-0" />
                    Selecciona la sucursal para poder agregar productos.
                  </div>
                )}

                {errors.items && (
                  <div className="flex items-center gap-2 mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-600">
                    <ExclamationTriangleIcon className="h-5 w-5 flex-shrink-0" />
                    {errors.items}
                  </div>
                )}

                {items.length > 0 ? (
                  <div className="space-y-3">
                    {items.map((item) => (
                      <div
                        key={item.productId}
                        className="rounded-lg border border-gray-200 hover:border-gray-300 p-4 transition-colors"
                      >
                        <div className="flex items-start gap-4">
                          <div className="flex-1 min-w-0">
                            <p className="font-medium text-gray-900 truncate">{item.productName}</p>
                            <p className="text-sm text-gray-500 font-mono">{item.productCode}</p>
                          </div>
                          <div className="text-right flex-shrink-0">
                            <p className="text-xs text-gray-500">Stock actual</p>
                            <p className="text-sm font-semibold text-gray-700">{item.currentStock} uds</p>
                          </div>
                          {/* Stepper: visible solo si no hay lotes definidos */}
                          {item.lots.length === 0 && (
                            <div className="flex-shrink-0">
                              {item.productType === 'raw_material' && (
                                <p className="text-xs text-gray-400 mb-1">Cantidad</p>
                              )}
                              <div className="flex items-center border border-gray-300 rounded-lg overflow-hidden">
                                <button
                                  type="button"
                                  onClick={() => handleQuantityChange(item.productId, item.quantity - 1)}
                                  disabled={item.quantity <= 1}
                                  className="px-2.5 py-1.5 text-gray-600 hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                                >
                                  <MinusIcon className="h-4 w-4" />
                                </button>
                                <input
                                  type="number"
                                  min={1}
                                  value={item.quantity}
                                  onChange={(e) =>
                                    handleQuantityChange(item.productId, parseInt(e.target.value) || 1)
                                  }
                                  className="w-14 text-center py-1.5 text-sm font-semibold border-x border-gray-300 focus:outline-none focus:ring-1 focus:ring-green-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleQuantityChange(item.productId, item.quantity + 1)}
                                  className="px-2.5 py-1.5 text-gray-600 hover:bg-gray-100 transition-colors"
                                >
                                  <PlusIcon className="h-4 w-4" />
                                </button>
                              </div>
                            </div>
                          )}
                          {/* Unit cost — only for raw materials */}
                          {item.productType === 'raw_material' && (
                            <div className="flex-shrink-0">
                              <p className="text-xs text-gray-400 mb-1 text-right">Costo unit. <span className="text-gray-300">(opc)</span></p>
                              <div className="flex items-center border border-gray-300 rounded-lg overflow-hidden w-28">
                                <span className="px-2 py-1.5 text-gray-400 text-sm bg-gray-50 border-r border-gray-300">$</span>
                                <input
                                  type="number"
                                  min={0}
                                  step="0.01"
                                  value={item.unitCost ?? ''}
                                  onChange={(e) => handleUnitCostChange(item.productId, e.target.value)}
                                  placeholder="0.00"
                                  className="w-full px-2 py-1.5 text-sm text-right focus:outline-none focus:ring-1 focus:ring-green-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                />
                              </div>
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item.productId)}
                            className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors flex-shrink-0"
                          >
                            <TrashIcon className="h-4 w-4" />
                          </button>
                        </div>
                        {item.productType === 'raw_material' && (
                          <div className="mt-2 flex items-center gap-1.5 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
                            <InformationCircleIcon className="h-3.5 w-3.5 flex-shrink-0" />
                            Materia Prima: registra la cantidad en gramos (1 kg = 1,000 g · 1 L = 1,000 ml)
                          </div>
                        )}
                        {errors[`lots-${item.productId}`] && (
                          <p className="text-xs text-red-500 mt-2">{errors[`lots-${item.productId}`]}</p>
                        )}
                        {formData.branchId && (
                          <LotEntriesList
                            productId={item.productId}
                            branchId={formData.branchId}
                            lots={item.lots}
                            initialQuantity={item.quantity}
                            mode="entry"
                            onChange={(lots) => handleLotsChange(item.productId, lots)}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                ) : formData.branchId ? (
                  <div className="border-2 border-dashed border-gray-200 rounded-xl py-12 px-6 text-center">
                    <CubeIcon className="h-10 w-10 mx-auto mb-3 text-gray-300" />
                    <p className="text-gray-500 font-medium">Sin productos agregados</p>
                    <p className="text-sm text-gray-400 mt-1">
                      Haz clic en &quot;Agregar Producto&quot; para buscar en el inventario de{' '}
                      <span className="font-medium text-gray-500">{selectedBranch?.name}</span>
                    </p>
                  </div>
                ) : null}
              </div>

              {/* Reason & Notes */}
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                <h2 className="text-base font-semibold text-gray-900 mb-5 flex items-center gap-2">
                  <DocumentTextIcon className="h-5 w-5 text-green-600" />
                  Detalle de la Entrada
                </h2>

                <div className="space-y-5">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1.5">
                      Motivo de la Entrada <span className="text-red-500">*</span>
                    </label>
                    <SearchableSelect
                      options={ENTRY_REASONS.map((r) => ({ value: r.value, label: r.label }))}
                      value={formData.reason}
                      onChange={(val) =>
                        setFormData({ ...formData, reason: val as MovementReason })
                      }
                      showAllOption={false}
                      placeholder="Seleccionar motivo..."
                      className={errors.reason ? 'border-red-400' : ''}
                    />
                    {errors.reason && (
                      <p className="mt-1 text-xs text-red-500">{errors.reason}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1.5">
                      No. Referencia <span className="text-gray-400 font-normal">(opcional, máx. 50 caracteres)</span>
                    </label>
                    <input
                      type="text"
                      value={formData.referenceNumber}
                      maxLength={50}
                      onChange={(e) => setFormData({ ...formData, referenceNumber: e.target.value.slice(0, 50) })}
                      placeholder="Ej: Factura FAC-001, OC-2024-001..."
                      className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500/30 focus:border-green-500 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1.5">
                      Notas{' '}
                      {formData.reason === MovementReason.OTHER ? (
                        <span className="text-red-500">*</span>
                      ) : (
                        <span className="text-gray-400 font-normal">(opcional)</span>
                      )}
                    </label>
                    <textarea
                      value={formData.notes}
                      onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                      rows={3}
                      placeholder={
                        formData.reason === MovementReason.OTHER
                          ? 'Escribe de qué se trata la entrada. Ej: producto que regresó de un evento'
                          : 'Agregar notas o comentarios adicionales...'
                      }
                      className={`w-full px-4 py-2.5 border rounded-lg focus:ring-2 focus:ring-green-500/30 focus:border-green-500 text-sm resize-none ${
                        errors.notes ? 'border-red-400' : 'border-gray-300'
                      }`}
                    />
                    {errors.notes && <p className="mt-1 text-xs text-red-500">{errors.notes}</p>}
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column — Summary Sidebar */}
            <div className="space-y-6">
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 sticky top-6">
                <h2 className="text-base font-semibold text-gray-900 mb-4">Resumen</h2>

                {selectedBranch && (
                  <div className="flex items-center gap-2.5 mb-5">
                    <div className="w-8 h-8 rounded-lg bg-green-50 flex items-center justify-center flex-shrink-0">
                      <BuildingStorefrontIcon className="h-4 w-4 text-green-600" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] text-gray-400 uppercase tracking-wider leading-none mb-0.5">
                        Sucursal
                      </p>
                      <p className="text-sm font-medium text-gray-900 truncate">{selectedBranch.name}</p>
                    </div>
                  </div>
                )}

                <div className="border-t border-gray-100 pt-4 space-y-3">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-gray-500">Productos</span>
                    <span className="font-semibold text-gray-900">{totalProducts}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-gray-500">Total unidades</span>
                    <span className="font-semibold text-green-600">{totalItems}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-gray-500">Estado</span>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-700">
                      Pendiente
                    </span>
                  </div>
                </div>

                {selectedReasonLabel && (
                  <div className="border-t border-gray-100 pt-4 mt-4">
                    <p className="text-xs text-gray-400 uppercase tracking-wider mb-1">Motivo</p>
                    <p className="text-sm text-gray-700">{selectedReasonLabel}</p>
                  </div>
                )}

                {formData.referenceNumber && (
                  <div className="border-t border-gray-100 pt-4 mt-4">
                    <p className="text-xs text-gray-400 uppercase tracking-wider mb-1">Referencia</p>
                    <p className="text-sm text-gray-700 font-mono">{formData.referenceNumber}</p>
                  </div>
                )}

                {/* Checklist */}
                <div className="border-t border-gray-100 pt-4 mt-4 space-y-2">
                  <p className="text-xs text-gray-400 uppercase tracking-wider mb-2">Checklist</p>
                  <ChecklistItem done={!!formData.branchId} label="Sucursal seleccionada" />
                  <ChecklistItem done={items.length > 0} label="Al menos un producto" />
                  <ChecklistItem done={!!formData.reason} label="Motivo de la entrada" />
                  {formData.reason === MovementReason.OTHER && (
                    <ChecklistItem
                      done={!!formData.notes.trim()}
                      label="Notas con el detalle (motivo Otros)"
                    />
                  )}
                </div>

                {/* Submit button (mobile) */}
                <div className="mt-6 lg:hidden">
                  <button
                    type="submit"
                    form="entry-form"
                    disabled={createMovement.isPending || items.length === 0}
                    className="w-full px-5 py-2.5 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium flex items-center justify-center gap-2"
                  >
                    {createMovement.isPending ? (
                      <>
                        <div className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        Creando...
                      </>
                    ) : (
                      <>
                        <ArrowDownIcon className="h-4 w-4" />
                        Crear Entrada
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </form>
      </div>

      {/* Product Search Dialog */}
      <Dialog
        open={showProductSearch}
        onOpenChange={(o) => {
          if (!o) {
            setShowProductSearch(false);
            setSearchTerm('');
            setBulkMode(false);
            setBulkText('');
          }
        }}
      >
        <DialogContent className="p-0 gap-0 overflow-hidden sm:max-w-lg" showCloseButton={false}>
          <DialogTitle className="sr-only">Agregar producto</DialogTitle>
          <div>
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <div>
                <h3 className="text-lg font-semibold text-gray-900">Agregar Producto</h3>
                <p className="text-sm text-gray-500">Inventario de {selectedBranch?.name}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBulkMode(!bulkMode)}
                  className={`p-1.5 rounded-lg transition-colors ${
                    bulkMode ? 'bg-green-100 text-green-700' : 'hover:bg-gray-100 text-gray-400'
                  }`}
                  title="Alta masiva por SKU"
                >
                  <QueueListIcon className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => { setShowProductSearch(false); setSearchTerm(''); setBulkMode(false); setBulkText(''); }}
                  className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  <XMarkIcon className="h-5 w-5 text-gray-400" />
                </button>
              </div>
            </div>

            {bulkMode ? (
              <div className="px-6 py-4 space-y-3">
                <div>
                  <p className="text-sm font-medium text-gray-700 mb-1">Alta masiva por SKU</p>
                  <p className="text-xs text-gray-500 mb-3">
                    Escribe un SKU por línea. Formato: <span className="font-mono bg-gray-100 px-1 rounded">SKU,cantidad</span> (ej: 9019,5)
                  </p>
                  <textarea
                    value={bulkText}
                    onChange={(e) => setBulkText(e.target.value)}
                    rows={8}
                    placeholder={"9019,10\n9020,5\n9021,3"}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500/30 focus:border-green-500 text-sm font-mono resize-none"
                    disabled={bulkProcessing}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <p className="text-xs text-gray-500">
                    {bulkLines.length > 0
                      ? `${bulkLines.length} línea${bulkLines.length > 1 ? 's' : ''} detectada${bulkLines.length > 1 ? 's' : ''}`
                      : 'Pega o escribe los códigos SKU'}
                  </p>
                  <button
                    type="button"
                    onClick={handleBulkAdd}
                    disabled={bulkLines.length === 0 || bulkProcessing}
                    className="px-4 py-2 bg-green-600 text-white text-sm font-medium rounded-lg hover:bg-green-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center gap-2"
                  >
                    {bulkProcessing ? (
                      <>
                        <div className="h-3.5 w-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        Procesando...
                      </>
                    ) : (
                      <>
                        <PlusIcon className="h-4 w-4" />
                        Agregar {bulkLines.length > 0 ? `(${bulkLines.length})` : ''}
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="px-6 py-3 space-y-2">
                  <div className="relative">
                    <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Buscar por nombre..."
                      className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500/30 focus:border-green-500 text-sm"
                    />
                  </div>
                  <div className="relative">
                    <CubeIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
                    <input
                      ref={skuInputRef}
                      type="text"
                      value={skuCode}
                      onChange={(e) => setSkuCode(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSkuSearch();
                        }
                      }}
                      placeholder="SKU exacto (ej: 9019 o 9019,5)"
                      disabled={skuSearching}
                      className="w-full pl-10 pr-20 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500/30 focus:border-green-500 text-sm font-mono disabled:opacity-50"
                    />
                    <button
                      type="button"
                      onClick={handleSkuSearch}
                      disabled={!skuCode.trim() || skuSearching}
                      className="absolute right-2 top-1/2 -translate-y-1/2 px-3 py-1 bg-green-600 text-white text-xs font-medium rounded-md hover:bg-green-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      {skuSearching ? '...' : 'Buscar'}
                    </button>
                  </div>
                </div>

                <div className="px-6 pb-2 max-h-72 overflow-y-auto">
                  {isLoadingStock ? (
                    <div className="py-8 text-center">
                      <div className="inline-block w-6 h-6 border-2 border-green-600 border-t-transparent rounded-full animate-spin mb-2" />
                      <p className="text-sm text-gray-500">Buscando productos...</p>
                    </div>
                  ) : filteredProducts.length > 0 ? (
                    <div className="space-y-2">
                      {filteredProducts.map((product) => {
                        const isAdded = items.some((item) => item.productId === product.id);
                        return (
                          <button
                            key={product.id}
                            type="button"
                            onClick={() => handleAddProduct(product)}
                            disabled={isAdded}
                            className={`w-full text-left p-3.5 rounded-lg border transition-colors ${
                              isAdded
                                ? 'border-green-200 bg-green-50/50 cursor-default'
                                : 'border-gray-200 hover:border-green-400/40 hover:bg-green-50/10 cursor-pointer'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <div className="min-w-0 flex-1">
                                <p className="font-medium text-gray-900 text-sm truncate">{product.name}</p>
                                <p className="text-xs text-gray-500 mt-0.5 font-mono">{product.code}</p>
                              </div>
                              <div className="flex items-center gap-2 flex-shrink-0 ml-3">
                                <span className="text-xs text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">
                                  {product.currentStock} uds
                                </span>
                                {isAdded && (
                                  <span className="text-xs text-green-600 font-medium">Agregado</span>
                                )}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="py-8 text-center">
                      <MagnifyingGlassIcon className="h-8 w-8 mx-auto mb-2 text-gray-300" />
                      <p className="text-sm text-gray-500">
                        {searchTerm ? 'No se encontraron productos' : 'Escribe para buscar productos'}
                      </p>
                    </div>
                  )}
                </div>
              </>
            )}

            <div className="px-6 py-3 border-t border-gray-100 bg-gray-50/50">
              <p className="text-xs text-gray-400 text-center">
                {items.length > 0
                  ? `${items.length} producto${items.length > 1 ? 's' : ''} agregado${items.length > 1 ? 's' : ''}`
                  : 'Selecciona productos para agregarlos a la entrada'}
              </p>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Success Dialog */}
      <Dialog open={!!createdMovement} onOpenChange={() => {}}>
        <DialogContent className="max-w-md p-8 text-center" showCloseButton={false}>
          <DialogTitle className="sr-only">Entrada creada</DialogTitle>
          {createdMovement && (
          <div className="text-center">
            <CheckCircleIcon className="h-16 w-16 text-green-500 mx-auto mb-4" />
            <h3 className="text-xl font-bold text-gray-900 mb-2">Entrada Creada</h3>
            <p className="text-gray-600 mb-2">
              La entrada <span className="font-semibold">{createdMovement.movementNumber}</span> ha sido creada correctamente.
            </p>
            <p className="text-sm text-gray-500 mb-6">
              Estado: Pendiente de aprobación
            </p>

            <div className="flex flex-col gap-3">
              <button
                onClick={async () => {
                  setIsGeneratingPdf(true);
                  try {
                    const url = await generateMovementTicketPdf(createdMovement);
                    window.open(url, '_blank');
                  } catch {
                    toast.error('Error al generar el PDF');
                  } finally {
                    setIsGeneratingPdf(false);
                  }
                }}
                disabled={isGeneratingPdf}
                className="w-full flex items-center justify-center gap-2 px-5 py-3 bg-green-600 text-white rounded-xl hover:bg-green-700 transition-colors font-medium disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <ArrowDownTrayIcon className="h-5 w-5" />
                {isGeneratingPdf ? 'Generando PDF...' : 'Descargar PDF'}
              </button>
              <button
                onClick={() => router.push('/admin/inventario/entradas')}
                className="w-full px-5 py-3 border border-gray-300 rounded-xl hover:bg-gray-50 transition-colors font-medium text-gray-700"
              >
                Volver a Entradas
              </button>
            </div>
          </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ChecklistItem({ done, label }: { done: boolean; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <div
        className={`w-4 h-4 rounded-full border flex items-center justify-center transition-colors ${
          done ? 'bg-green-600 border-green-600' : 'border-gray-300'
        }`}
      >
        {done && (
          <svg className="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
        )}
      </div>
      <span className={`text-xs ${done ? 'text-gray-700' : 'text-gray-400'}`}>{label}</span>
    </div>
  );
}
