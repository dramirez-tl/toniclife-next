'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeftIcon,
  ArrowTopRightOnSquareIcon,
  PrinterIcon,
  EnvelopeIcon,
  TruckIcon,
  XCircleIcon,
  ClockIcon,
  UserIcon,
  MapPinIcon,
  DocumentTextIcon,
  EllipsisVerticalIcon,
  ExclamationTriangleIcon,
  CubeIcon,
  PencilSquareIcon,
} from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import {
  useOrder,
  useOrderTracking,
  useOrderTimeline,
  useUpdateOrderStatus,
  useCancelOrder,
} from '@/hooks/useOrders';
import {
  useCreateInvoice,
  useInvoices,
  useFiscalDataByCustomer,
} from '@/hooks/useBilling';
import { useBranch } from '@/hooks/useBranches';
import { generateOrderTicketPdf } from '@/lib/generate-order-ticket';
import { InvoiceStatus, type FiscalData, type InvoiceSummary } from '@/types/billing';
import {
  BILLING_FLOW_DISABLED_NOTICE,
  billingErrorInvoiceId,
  billingErrorMessage,
  isBillingFlowDisabled,
} from '@/lib/billing-error';
import { downloadInvoiceFile } from '@/lib/invoice-download';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { OrderPaymentCard } from '@/components/admin/orders/OrderPaymentCard';
import { OrderTimelineCard } from '@/components/admin/orders/OrderTimelineCard';
import { InvoiceStatusBadge } from '@/components/admin/billing/invoices/InvoiceBadges';
import { useCanManageBilling } from '@/components/admin/billing/readiness/useCanManageBilling';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { beneficiaryLabel } from '@/lib/checkout/buy-for-other';
import { OrderStatus, type OrderDeliverySummary } from '@/types/order';
import { DELIVERY_MODE_LABELS } from '@/types/deliveries';
import { deliveryStatusClasses } from '@/lib/deliveries/actions';
import { personalizationLine } from '@/lib/product-personalization';
import { parseBusinessDate } from '@/lib/orders/order-date';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { Button } from '@/components/ui/button';

// ================================
// Helpers
// ================================

const statusOptions = [
  { value: 'pending', label: 'Pendiente', color: 'bg-yellow-100 text-yellow-800' },
  { value: 'confirmed', label: 'Confirmado', color: 'bg-teal-100 text-teal-800' },
  { value: 'paid', label: 'Pagado', color: 'bg-blue-100 text-blue-800' },
  { value: 'processing', label: 'Procesando', color: 'bg-blue-100 text-blue-800' },
  { value: 'shipped', label: 'Enviado', color: 'bg-purple-100 text-purple-800' },
  { value: 'in_transit', label: 'En Tránsito', color: 'bg-purple-100 text-purple-800' },
  { value: 'delivered', label: 'Entregado', color: 'bg-green-100 text-green-800' },
  { value: 'completed', label: 'Completado', color: 'bg-green-100 text-green-800' },
  { value: 'cancelled', label: 'Cancelado', color: 'bg-red-100 text-red-800' },
];

const formatCurrency = (amount: number | string) => {
  const num = typeof amount === 'string' ? parseFloat(amount) : amount;
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
  }).format(num);
};

const formatDate = (dateString: string | Date) => {
  const date = typeof dateString === 'string' ? new Date(dateString) : dateString;
  return date.toLocaleDateString('es-MX', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

/**
 * Fecha de negocio del pedido (el día en que se hizo), sin hora. No pasa por formatDate: es
 * una fecha, y leída como instante salía a las 18:00 del día anterior.
 */
const formatBusinessDate = (value: string) => {
  const date = parseBusinessDate(value);
  return date
    ? date.toLocaleDateString('es-MX', { year: 'numeric', month: 'short', day: 'numeric' })
    : '—';
};

// ================================
// Page Component
// ================================

/** `message` del cuerpo de error del API (axios), si viene. */
function apiErrorMessage(err: unknown): string | undefined {
  const data = (err as { response?: { data?: { message?: string } } } | null | undefined)?.response?.data;
  return data?.message;
}

/**
 * Tarjeta "Entrega": estado de almacén del pedido web (se crea sola al
 * confirmarse el pago; Almacén la avanza en Inventario › Entregas a domicilio).
 * Sin entrega y pedido confirmado nativo: aviso de que se crea al pagar.
 */
function OrderDeliveryCard({
  delivery,
  orderNumber,
  showEmptyNotice,
}: {
  delivery: OrderDeliverySummary | undefined;
  orderNumber: string;
  showEmptyNotice: boolean;
}) {
  if (!delivery && !showEmptyNotice) return null;
  const href = `/admin/inventario/entregas?search=${encodeURIComponent(orderNumber)}&tab=all`;
  return (
    <div className="bg-white rounded-lg shadow p-6">
      <h2 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
        <TruckIcon className="h-5 w-5 text-gray-400" />
        Entrega
      </h2>
      {delivery ? (
        <div className="space-y-3 text-sm">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ${deliveryStatusClasses(delivery.status)}`}
            >
              {delivery.statusLabel || delivery.status}
            </span>
            <span className="text-xs text-gray-500">
              {DELIVERY_MODE_LABELS[delivery.mode] ?? delivery.mode}
            </span>
          </div>
          <div>
            <span className="text-gray-500">{delivery.mode === 'pickup' ? 'Entrega en mostrador:' : 'Surte:'}</span>{' '}
            <span className="font-medium text-gray-900">{delivery.fulfillBranchName}</span>
          </div>
          {(delivery.carrier || delivery.trackingNumber) && (
            <div>
              <span className="text-gray-500">Paquetería · guía:</span>{' '}
              <span className="font-medium text-gray-900">{delivery.carrier ?? '—'}</span>
              {delivery.trackingNumber && (
                <>
                  {' · '}
                  {delivery.trackingUrl ? (
                    <a
                      href={delivery.trackingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono text-[#3E667D] hover:underline inline-flex items-center gap-1"
                    >
                      {delivery.trackingNumber}
                      <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" />
                    </a>
                  ) : (
                    <span className="font-mono text-gray-900">{delivery.trackingNumber}</span>
                  )}
                </>
              )}
            </div>
          )}
          <div className="grid grid-cols-1 gap-1 text-xs text-gray-500">
            <p>Capturada: {formatDate(delivery.requestedAt)}</p>
            {delivery.readyAt && <p>Lista: {formatDate(delivery.readyAt)}</p>}
            {delivery.shippedAt && <p>Enviada: {formatDate(delivery.shippedAt)}</p>}
            {delivery.deliveredAt && (
              <p>{delivery.mode === 'pickup' ? 'Entregada en mostrador' : 'Entregada'}: {formatDate(delivery.deliveredAt)}</p>
            )}
            {delivery.cancelledAt && <p>Cancelada: {formatDate(delivery.cancelledAt)}</p>}
          </div>
          <Link href={href} className="block text-center text-sm text-[#3E667D] hover:underline">
            Abrir en Entregas a domicilio →
          </Link>
        </div>
      ) : (
        <p className="text-sm text-gray-500">Sin entrega registrada (se crea al confirmarse el pago).</p>
      )}
    </div>
  );
}

export default function OrderDetailAdminPage() {
  const params = useParams();
  const id = params.id as string;

  const queryClient = useQueryClient();
  const { data: order, isLoading, error } = useOrder(id);
  const { data: tracking } = useOrderTracking(id);
  // Historial del pedido (pago con tarjeta u OXXO, ficha y entrega paso por paso). Si el
  // servidor aún no trae la ruta, la ficha queda como antes.
  const { data: timeline } = useOrderTimeline(id);
  const updateStatus = useUpdateOrderStatus();
  const cancelOrderMutation = useCancelOrder();
  const createInvoice = useCreateInvoice();

  // Branch data (for ticket printing)
  const { data: branch } = useBranch(order?.branchId || '');

  // Facturas del pedido (`InvoiceSummaryDto`, camelCase). Se consultan siempre:
  // `orders.is_invoiced` solo se enciende tras el acuse, y un intento en
  // `pending`/`error` también debe verse aquí para reintentarlo en su detalle.
  const canManageBilling = useCanManageBilling();
  const { data: orderInvoices } = useInvoices({ orderId: id, limit: 10, sort: 'createdAt:desc' }, !!id);
  const invoiceRows: InvoiceSummary[] = orderInvoices?.data ?? [];
  const invoice: InvoiceSummary | undefined =
    invoiceRows.find(
      (inv) => inv.providerStatus !== InvoiceStatus.CANCELLED && !inv.replacedByInvoiceId,
    ) ?? invoiceRows[0];
  const invoiceIsLive = !!invoice && invoice.providerStatus !== InvoiceStatus.CANCELLED;
  const { data: fiscalData } = useFiscalDataByCustomer(order?.customer?.id);
  // El API puede responder un arreglo (por defecto primero) o un solo registro;
  // con el régimen del cliente se piden solo los usos de CFDI compatibles.
  const customerFiscal: FiscalData | undefined = Array.isArray(fiscalData)
    ? (fiscalData.find((f) => f.isDefault) ?? fiscalData[0])
    : (fiscalData as unknown as FiscalData | undefined);

  const [showActions, setShowActions] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [showInvoiceDialog, setShowInvoiceDialog] = useState(false);
  // El API cierra la facturación de pedidos con 503 hasta la Fase 2 (Fase 0:
  // solo se factura desde el POS). Se avisa en pantalla, sin romperla.
  const [invoiceFlowDisabled, setInvoiceFlowDisabled] = useState(false);
  // El uso de CFDI sale de los datos fiscales del cliente y la forma de pago del
  // cobro real del pedido (contrato Fase 2 §3.4/§3.6): aquí solo se decide el correo.
  const [sendInvoiceEmail, setSendInvoiceEmail] = useState(true);
  const [invoiceError, setInvoiceError] = useState<{ text: string; invoiceId: string | null } | null>(null);

  const handleStatusChange = async (newStatus: string) => {
    try {
      await updateStatus.mutateAsync({
        id,
        dto: { status: newStatus as OrderStatus },
      });
      toast.success(
        `Estado actualizado a: ${statusOptions.find((s) => s.value === newStatus)?.label}`,
      );
    } catch (err: unknown) {
      toast.error(apiErrorMessage(err) || 'Error al actualizar estado');
    }
  };

  // POST /billing/invoices { orderId } → InvoiceDetailDto (crea y timbra).
  const handleCreateInvoice = async () => {
    setInvoiceError(null);
    try {
      await createInvoice.mutateAsync({ orderId: id, sendEmail: sendInvoiceEmail });
      setShowInvoiceDialog(false);
      queryClient.invalidateQueries({ queryKey: ['orders', 'admin', id] });
    } catch (err) {
      if (isBillingFlowDisabled(err)) setInvoiceFlowDisabled(true);
      setShowInvoiceDialog(false);
      // El hook ya mostró el toast; aquí queda el detalle (campo, código del PAC,
      // factura existente) a la vista para corregir.
      setInvoiceError({
        text: billingErrorMessage(err, 'No se pudo facturar el pedido'),
        invoiceId: billingErrorInvoiceId(err),
      });
    }
  };

  const handlePrintTicket = async () => {
    if (!order) return;
    try {
      await generateOrderTicketPdf(order, {
        branch: branch
          ? {
              ticketName: branch.ticketName,
              ticketAddress: branch.ticketAddress,
              ticketHeader: branch.ticketHeader,
              ticketFooter: branch.ticketFooter,
              addressPhone: branch.addressPhone,
            }
          : undefined,
      });
    } catch (err) {
      console.error('Error generating ticket PDF:', err);
      toast.error('Error al generar el ticket PDF');
    }
  };


  const handleCancel = async () => {
    if (!cancelReason.trim()) return;
    try {
      await cancelOrderMutation.mutateAsync({
        id,
        dto: { reason: cancelReason.trim() },
      });
      setShowCancelModal(false);
      setCancelReason('');
      toast.success('Pedido cancelado correctamente');
    } catch (err: unknown) {
      toast.error(apiErrorMessage(err) || 'Error al cancelar pedido');
    }
  };

  const closeCancelModal = useCallback(() => {
    if (!cancelOrderMutation.isPending) {
      setShowCancelModal(false);
      setCancelReason('');
    }
  }, [cancelOrderMutation.isPending]);

  useEffect(() => {
    if (!showCancelModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeCancelModal();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [showCancelModal, closeCancelModal]);

  // Loading
  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="inline-block w-12 h-12 border-4 border-[#3E667D] border-t-transparent rounded-full animate-spin mb-4" />
          <p className="text-gray-600">Cargando pedido...</p>
        </div>
      </div>
    );
  }

  // Error
  if (error || !order) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <ExclamationTriangleIcon className="h-16 w-16 text-red-500 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-gray-900 mb-2">Error al cargar el pedido</h2>
          <p className="text-gray-600 mb-4">
            {apiErrorMessage(error) || 'Pedido no encontrado'}
          </p>
          <Link href="/admin/pedidos">
            <Button variant="default">
              Volver a Pedidos
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const currentStatusOption = statusOptions.find((s) => s.value === order.status);
  const subtotal = parseFloat(order.subtotal);
  const taxAmount = parseFloat(order.taxAmount);
  const discountAmount = parseFloat(order.discountAmount);
  const shippingAmount = parseFloat(order.shippingAmount);
  const total = parseFloat(order.total);

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b">
        <div className="px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <Link
                href="/admin/pedidos"
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <ArrowLeftIcon className="h-5 w-5 text-gray-600" />
              </Link>
              <div>
                <h1 className="text-2xl font-bold text-gray-900">
                  Pedido #{order.orderNumber}
                </h1>
                <p className="text-gray-600">{formatDate(order.createdAt)}</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="icon"
                onClick={handlePrintTicket}
                title="Imprimir Ticket"
              >
                <PrinterIcon className="h-5 w-5" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                disabled
                onClick={() => toast.info('Esta función se habilitará próximamente')}
                title="Enviar correo (próximamente)"
              >
                <EnvelopeIcon className="h-5 w-5" />
              </Button>
              <div className="relative">
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => setShowActions(!showActions)}
                >
                  <EllipsisVerticalIcon className="h-5 w-5" />
                </Button>
                {showActions && (
                  <div className="absolute right-0 mt-2 w-48 bg-white rounded-lg shadow-lg border z-10">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setShowActions(false);
                        setShowCancelModal(true);
                      }}
                      className="w-full justify-start text-red-600"
                    >
                      <XCircleIcon className="h-4 w-4" />
                      Cancelar Pedido
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="px-4 sm:px-6 lg:px-8 py-8">
        {timeline && (
          <div className="mb-8">
            <OrderTimelineCard timeline={timeline} />
          </div>
        )}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main Content */}
          <div className="lg:col-span-2 space-y-6">
            {/* Order Items */}
            <div className="bg-white rounded-lg shadow p-6">
              <h2 className="text-lg font-bold text-gray-900 mb-4">Productos</h2>
              <div className="space-y-4">
                {order.items.map((item) => (
                  <div key={item.id} className="flex gap-4 pb-4 border-b last:border-0">
                    <div className="w-16 h-16 bg-gray-100 rounded-lg flex-shrink-0 flex items-center justify-center">
                      <CubeIcon className="h-8 w-8 text-gray-300" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="font-medium text-gray-900">
                        {item.productName || `Producto ${item.productId.slice(0, 8)}...`}
                      </h3>
                      {(item.productSku || item.productCode) && (
                        <p className="text-sm text-gray-500">
                          {item.productSku && `SKU: ${item.productSku}`}
                          {item.productSku && item.productCode && ' | '}
                          {item.productCode && `Código: ${item.productCode}`}
                        </p>
                      )}
                      {/* Texto a estampar que escribió el cliente (mig 179): Almacén lo ve también en Entregas. */}
                      {personalizationLine(item.personalization) ? (
                        <p className="mt-1 inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-sm font-semibold text-amber-900">
                          <PencilSquareIcon className="h-4 w-4 shrink-0" aria-hidden />
                          {personalizationLine(item.personalization)}
                        </p>
                      ) : null}
                      <p className="text-sm text-gray-600">Cantidad: {item.quantity}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-medium text-gray-900">{formatCurrency(item.unitPrice)}</p>
                      <p className="text-sm text-gray-600">
                        Total: {formatCurrency(item.totalPrice)}
                      </p>
                    </div>
                  </div>
                ))}

                {order.items.length === 0 && (
                  <p className="text-sm text-gray-400 text-center py-4">
                    No hay productos en este pedido
                  </p>
                )}
              </div>

              {/* Pricing Summary */}
              <div className="mt-6 pt-6 border-t space-y-2">
                <div className="flex justify-between text-gray-700">
                  <span>Subtotal</span>
                  <span>{formatCurrency(subtotal)}</span>
                </div>
                <div className="flex justify-between text-gray-700">
                  <span>Envío</span>
                  <span>{shippingAmount === 0 ? 'GRATIS' : formatCurrency(shippingAmount)}</span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex justify-between text-green-600">
                    <span>Descuento</span>
                    <span>-{formatCurrency(discountAmount)}</span>
                  </div>
                )}
                {taxAmount > 0 && (
                  <div className="flex justify-between text-gray-700">
                    <span>Impuestos</span>
                    <span>{formatCurrency(taxAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-lg font-bold text-gray-900 pt-2 border-t">
                  <span>Total</span>
                  <span>{formatCurrency(total)}</span>
                </div>
              </div>
            </div>

            {/* Timeline / Tracking */}
            {tracking && tracking.statusHistory && tracking.statusHistory.length > 0 && (
              <div className="bg-white rounded-lg shadow p-6">
                <h2 className="text-lg font-bold text-gray-900 mb-6">Historial de Envío</h2>
                <div className="space-y-6">
                  {tracking.statusHistory.map((entry, index) => (
                    <div key={index} className="flex gap-4">
                      <div className="flex flex-col items-center">
                        <div className="w-10 h-10 rounded-full flex items-center justify-center bg-[#3E667D] text-white">
                          <TruckIcon className="h-5 w-5" />
                        </div>
                        {index < tracking.statusHistory.length - 1 && (
                          <div className="w-0.5 h-12 bg-[#C8DDF2]" />
                        )}
                      </div>
                      <div className="flex-1 pb-4">
                        <h3 className="font-medium text-gray-900 capitalize">{entry.status}</h3>
                        <p className="text-sm text-gray-600">{formatDate(entry.createdAt)}</p>
                        {entry.notes && (
                          <p className="text-sm text-gray-500 mt-1">{entry.notes}</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Order metadata */}
            <div className="bg-white rounded-lg shadow p-6">
              <h2 className="text-lg font-bold text-gray-900 mb-4">Detalles Adicionales</h2>
              <div className="grid grid-cols-2 gap-4 text-sm">
                {order.source && (
                  <div>
                    <span className="text-gray-500">Origen:</span>{' '}
                    <span className="font-medium text-gray-900 capitalize">{order.source}</span>
                  </div>
                )}
                {order.orderDate && (
                  <div>
                    <span className="text-gray-500">Fecha de orden:</span>{' '}
                    <span className="font-medium text-gray-900">{formatBusinessDate(order.orderDate)}</span>
                  </div>
                )}
                <div>
                  <span className="text-gray-500">Puntos MLM:</span>{' '}
                  <span className="font-medium text-gray-900">{order.totalPoints}</span>
                </div>
                <div>
                  <span className="text-gray-500">Valor de Negocio:</span>{' '}
                  <span className="font-medium text-gray-900">
                    {formatCurrency(order.totalBusinessValue)}
                  </span>
                </div>
                {order.observation && (
                  <div className="col-span-2">
                    <span className="text-gray-500">Observación:</span>{' '}
                    <span className="font-medium text-gray-900">{order.observation}</span>
                  </div>
                )}
                {order.confirmationNotes && (
                  <div className="col-span-2">
                    <span className="text-gray-500">Notas de confirmación:</span>{' '}
                    <span className="font-medium text-gray-900">{order.confirmationNotes}</span>
                  </div>
                )}
                {order.cancellationReason && (
                  <div className="col-span-2 bg-red-50 border border-red-200 rounded-lg p-3 space-y-1">
                    <div>
                      <span className="text-gray-500 text-sm">Motivo de cancelación:</span>{' '}
                      <span className="font-medium text-red-600">{order.cancellationReason}</span>
                    </div>
                    {order.cancelledAt && (
                      <div className="text-xs text-gray-500">
                        Cancelado el {formatDate(order.cancelledAt)}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Sidebar */}
          <div className="space-y-6">
            {/* Status Card */}
            <div className="bg-white rounded-lg shadow p-6">
              <h2 className="text-lg font-bold text-gray-900 mb-4">Estado</h2>
              {/* Un pedido pagado se queda en "confirmado": el API rechaza cualquier
                  otra transición (400) y los reportes/CFDI lo filtran así. El avance
                  operativo (surtido, envío, entrega) vive en Entregas a domicilio. */}
              <SearchableSelect
                options={statusOptions.map((option) => ({ value: option.value, label: option.label }))}
                value={order.status}
                onChange={handleStatusChange}
                showAllOption={false}
                disabled={updateStatus.isPending || order.status === 'confirmed'}
                className="w-full mb-3"
              />
              <div className="flex justify-center">
                <span
                  className={`px-4 py-2 rounded-full text-sm font-medium ${currentStatusOption?.color || 'bg-gray-100 text-gray-800'}`}
                >
                  {currentStatusOption?.label || order.status}
                </span>
              </div>
              {order.status === 'confirmed' && (
                <p className="mt-3 text-xs text-gray-500">
                  El avance de un pedido web (surtido, envío, entrega) se lleva en Entregas a domicilio; el
                  pedido sigue confirmado. Para anularlo usa &quot;Cancelar pedido&quot; en el menú.
                </p>
              )}
            </div>

            {/* Pago: método (tarjeta u OXXO), estado, ficha y fechas */}
            {timeline && (
              <OrderPaymentCard payment={timeline.payment} orderId={order.id} orderStatus={order.status} />
            )}

            {/* Entrega de almacén (pos_sale_deliveries con order_id, mig 176) */}
            <OrderDeliveryCard
              delivery={tracking?.delivery}
              orderNumber={order.orderNumber}
              showEmptyNotice={order.status === 'confirmed' && (order.source ?? '').startsWith('ecommerce')}
            />

            {/* Customer Info */}
            <div className="bg-white rounded-lg shadow p-6">
              <h2 className="text-lg font-bold text-gray-900 mb-4">Cliente</h2>
              {order.customer ? (
                <div className="space-y-3">
                  <div className="flex items-start gap-3">
                    <UserIcon className="h-5 w-5 text-gray-400 mt-0.5" />
                    <div>
                      <p className="font-medium text-gray-900">
                        {order.customer.firstName} {order.customer.lastName}
                      </p>
                      {order.customerId && (
                        <Link
                          href={`/admin/distribuidores/${order.customerId}`}
                          className="text-sm text-[#3E667D] hover:underline"
                        >
                          Ver perfil →
                        </Link>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <EnvelopeIcon className="h-5 w-5 text-gray-400" />
                    <a
                      href={`mailto:${order.customer.email}`}
                      className="text-sm text-gray-700 hover:text-[#3E667D]"
                    >
                      {order.customer.email}
                    </a>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-gray-400">Sin información de cliente</p>
              )}
              {/* Comprado para otro distribuidor (mig 203): el cliente de arriba es el
                  TITULAR (a su cuenta van la compra y los puntos); aquí, quién lo pagó. */}
              {order.purchase && (
                <div className="mt-4 rounded-md border border-[#a7c1e2]/60 bg-[#C8DDF2]/15 p-3 text-sm">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#2f5165]">
                    Lo pagó otro distribuidor
                  </p>
                  <p className="font-medium text-gray-900 break-words">
                    {beneficiaryLabel(order.purchase.purchaser) || 'Otro distribuidor'}
                  </p>
                  {order.placedByCustomerId && (
                    <Link
                      href={`/admin/distribuidores/${order.placedByCustomerId}`}
                      className="text-sm text-[#3E667D] hover:underline"
                    >
                      Ver perfil →
                    </Link>
                  )}
                  <p className="mt-1 text-xs text-gray-600">
                    El pedido y sus puntos están a nombre del cliente de arriba. Los avisos del pedido le
                    llegan a quien lo pagó.
                  </p>
                  {order.purchase.pickupRecipientName && (
                    <p className="mt-1 text-xs text-gray-600">
                      Recoge: {order.purchase.pickupRecipientName}
                      {order.purchase.pickupRecipientPhone ? ` · ${order.purchase.pickupRecipientPhone}` : ''}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Shipping Info */}
            {order.shippingAddressSnapshot && (
              <div className="bg-white rounded-lg shadow p-6">
                <h2 className="text-lg font-bold text-gray-900 mb-4">Envío</h2>
                <div className="space-y-3">
                  <div className="flex items-start gap-3">
                    <MapPinIcon className="h-5 w-5 text-gray-400 mt-0.5" />
                    <div>
                      <p className="text-sm font-medium text-gray-900">Dirección de Envío</p>
                      <p className="text-sm text-gray-600">
                        {order.shippingAddressSnapshot.street}
                        {order.shippingAddressSnapshot.exteriorNumber &&
                          ` #${order.shippingAddressSnapshot.exteriorNumber}`}
                        <br />
                        {order.shippingAddressSnapshot.neighborhood &&
                          `${order.shippingAddressSnapshot.neighborhood}, `}
                        {order.shippingAddressSnapshot.city},{' '}
                        {order.shippingAddressSnapshot.state}{' '}
                        {order.shippingAddressSnapshot.postalCode}
                        <br />
                        {order.shippingAddressSnapshot.country}
                      </p>
                    </div>
                  </div>

                  {tracking && tracking.carrier && (
                    <div className="flex items-start gap-3">
                      <TruckIcon className="h-5 w-5 text-gray-400 mt-0.5" />
                      <div>
                        <p className="text-sm font-medium text-gray-900">Carrier</p>
                        <p className="text-sm text-gray-600">{tracking.carrier}</p>
                      </div>
                    </div>
                  )}

                  {tracking && tracking.trackingNumber && (
                    <div className="flex items-start gap-3">
                      <DocumentTextIcon className="h-5 w-5 text-gray-400 mt-0.5" />
                      <div>
                        <p className="text-sm font-medium text-gray-900">Tracking</p>
                        <p className="text-sm text-[#3E667D] font-mono">
                          {tracking.trackingNumber}
                        </p>
                      </div>
                    </div>
                  )}

                  {tracking && tracking.estimatedDeliveryDate && (
                    <div className="flex items-start gap-3">
                      <ClockIcon className="h-5 w-5 text-gray-400 mt-0.5" />
                      <div>
                        <p className="text-sm font-medium text-gray-900">Entrega Estimada</p>
                        <p className="text-sm text-gray-600">
                          {formatDate(tracking.estimatedDeliveryDate)}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Payment Info: solo mientras no llega el historial (arriba va la tarjeta nueva) */}
            {!timeline && (
            <div className="bg-white rounded-lg shadow p-6">
              <h2 className="text-lg font-bold text-gray-900 mb-4">Pago</h2>
              <div className="space-y-3 text-sm">
                {order.paymentReference && (
                  <div>
                    <span className="text-gray-500">Referencia:</span>{' '}
                    <span className="font-mono text-gray-900">{order.paymentReference}</span>
                  </div>
                )}
                {order.paymentAmount1 != null && (
                  <div>
                    <span className="text-gray-500">Monto 1:</span>{' '}
                    <span className="font-medium text-gray-900">
                      {formatCurrency(order.paymentAmount1)}
                    </span>
                  </div>
                )}
                {order.paymentAmount2 != null && order.paymentAmount2 > 0 && (
                  <div>
                    <span className="text-gray-500">Monto 2:</span>{' '}
                    <span className="font-medium text-gray-900">
                      {formatCurrency(order.paymentAmount2)}
                    </span>
                  </div>
                )}
                {!order.paymentReference && !order.paymentAmount1 && (
                  <p className="text-gray-400">Sin información de pago registrada</p>
                )}
              </div>
            </div>
            )}

            {/* Invoice / Facturación */}
            <div className="bg-white rounded-lg shadow p-6">
              <h2 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
                <DocumentTextIcon className="h-5 w-5 text-gray-400" />
                Facturación
              </h2>

              {invoice && (invoiceIsLive || order.isInvoiced) ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <InvoiceStatusBadge
                      status={invoice.providerStatus}
                      satCancellationStatus={invoice.satCancellationStatus}
                    />
                    <span className="text-xs text-gray-500 font-mono">{invoice.folioDisplay}</span>
                  </div>

                  {invoice.satUuid && (
                    <div>
                      <span className="text-gray-500 text-xs">UUID Fiscal:</span>
                      <p className="text-xs font-mono text-gray-700 break-all mt-0.5">
                        {invoice.satUuid}
                      </p>
                    </div>
                  )}

                  {!invoice.satUuid && invoice.providerError && (
                    <p className="rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-800" role="alert">
                      {invoice.providerError}
                    </p>
                  )}
                  {!invoice.satUuid && (
                    <p className="text-xs text-gray-500">
                      La factura aún no está timbrada: reintenta el timbrado desde su detalle.
                    </p>
                  )}

                  {invoice.satUuid && (
                    <div className="flex gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void downloadInvoiceFile('pdf', invoice.id, invoice.folioDisplay)}
                        className="flex-1 bg-red-50 text-red-700 hover:bg-red-100 hover:text-red-700"
                        aria-label={`Descargar PDF de la factura ${invoice.folioDisplay}`}
                      >
                        PDF
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void downloadInvoiceFile('xml', invoice.id, invoice.folioDisplay)}
                        className="flex-1 bg-blue-50 text-blue-700 hover:bg-blue-100 hover:text-blue-700"
                        aria-label={`Descargar XML de la factura ${invoice.folioDisplay}`}
                      >
                        XML
                      </Button>
                    </div>
                  )}

                  <Link
                    href={`/admin/facturacion/${invoice.id}`}
                    className="block text-center text-sm text-[#3E667D] hover:underline"
                  >
                    Ver detalle de factura
                  </Link>
                </div>
              ) : order.isInvoiced && !order.invoiceId ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-1 rounded-full text-xs font-medium bg-amber-100 text-amber-800">
                      Factura Global v1
                    </span>
                  </div>
                  <p className="text-sm text-gray-600">
                    Este pedido fue facturado en el sistema anterior como parte de una factura global.
                  </p>
                  <p className="text-xs text-gray-400">
                    La factura no está vinculada directamente. Consultar el sistema anterior para más detalles.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {invoice && !invoiceIsLive && (
                    <p className="text-xs text-gray-500">
                      La factura anterior{' '}
                      <Link href={`/admin/facturacion/${invoice.id}`} className="text-[#3E667D] hover:underline">
                        {invoice.folioDisplay}
                      </Link>{' '}
                      está cancelada: el pedido se puede volver a facturar.
                    </p>
                  )}
                  {invoiceError && (
                    <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800" role="alert">
                      <p>{invoiceError.text}</p>
                      {invoiceError.invoiceId && (
                        <Link
                          href={`/admin/facturacion/${invoiceError.invoiceId}`}
                          className="mt-1 inline-block font-medium underline"
                        >
                          Ver factura
                        </Link>
                      )}
                    </div>
                  )}
                  {customerFiscal?.rfc ? (
                    <>
                      <p className="text-sm text-gray-600">
                        RFC:{' '}
                        <span className="font-mono font-medium">
                          {customerFiscal.rfc}
                        </span>
                      </p>
                      {invoiceFlowDisabled && (
                        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                          <ExclamationTriangleIcon className="h-4 w-4 flex-shrink-0 text-amber-600" />
                          <span>{BILLING_FLOW_DISABLED_NOTICE}</span>
                        </div>
                      )}
                      <Button
                        variant="default"
                        onClick={() => setShowInvoiceDialog(true)}
                        disabled={createInvoice.isPending || invoiceFlowDisabled || !canManageBilling}
                        className="w-full"
                      >
                        <DocumentTextIcon className="h-4 w-4" aria-hidden />
                        {createInvoice.isPending ? 'Timbrando…' : 'Facturar'}
                      </Button>
                      {!canManageBilling && (
                        <p className="text-xs text-gray-500">
                          Solo consulta: la factura la emite Contabilidad.
                        </p>
                      )}
                    </>
                  ) : (
                    <div className="text-center">
                      <p className="text-sm text-gray-500 mb-2">
                        El cliente no tiene datos fiscales registrados
                      </p>
                      {canManageBilling && (
                        <Link
                          href="/admin/facturacion/datos-fiscales"
                          className="text-sm text-[#3E667D] hover:underline"
                        >
                          Registrar datos fiscales
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Cancel Order Confirmation Modal */}
      {showCancelModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/50" onClick={closeCancelModal} />
          <div className="relative bg-white rounded-2xl shadow-xl max-w-md w-full mx-4 animate-in fade-in zoom-in-95 duration-200">
            <div className="p-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="p-2 bg-red-100 rounded-full">
                  <ExclamationTriangleIcon className="h-6 w-6 text-red-600" />
                </div>
                <h3 className="text-lg font-bold text-gray-900">Cancelar Pedido</h3>
              </div>

              <p className="text-sm text-gray-600 mb-4">
                Esta acción no se puede deshacer. El pedido <span className="font-semibold">#{order?.orderNumber}</span> será cancelado permanentemente.
              </p>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Motivo de cancelación <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Describe el motivo de la cancelación..."
                  rows={3}
                  maxLength={500}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-300 focus:border-red-400 resize-none"
                  autoFocus
                />
                <p className="text-xs text-gray-400 mt-1 text-right">
                  {cancelReason.length}/500
                </p>
              </div>

              <div className="flex gap-3 mt-4">
                <Button
                  variant="outline"
                  onClick={closeCancelModal}
                  disabled={cancelOrderMutation.isPending}
                  className="flex-1"
                >
                  Volver
                </Button>
                <Button
                  variant="destructive"
                  onClick={handleCancel}
                  disabled={!cancelReason.trim() || cancelOrderMutation.isPending}
                  className="flex-1"
                >
                  {cancelOrderMutation.isPending ? 'Cancelando...' : 'Confirmar Cancelación'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirmación de factura del pedido (POST /billing/invoices { orderId }) */}
      <ConfirmDialog
        open={showInvoiceDialog}
        onOpenChange={setShowInvoiceDialog}
        title={`Facturar pedido ${order.orderNumber ?? ''}`}
        description="Se timbrará 1 CFDI de ingreso con los datos fiscales actuales del cliente. La forma de pago se toma del cobro real del pedido."
        confirmLabel="Timbrar factura"
        isPending={createInvoice.isPending}
        disabled={invoiceFlowDisabled}
        onConfirm={handleCreateInvoice}
      >
        {invoiceFlowDisabled && (
          <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="status">
            <ExclamationTriangleIcon className="h-5 w-5 flex-shrink-0 text-amber-600" aria-hidden />
            <span>{BILLING_FLOW_DISABLED_NOTICE}</span>
          </div>
        )}
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-lg bg-gray-50 p-3 text-sm">
          <dt className="text-gray-500">Receptor</dt>
          <dd className="font-medium text-gray-900">{customerFiscal?.legalName ?? '—'}</dd>
          <dt className="text-gray-500">RFC</dt>
          <dd className="font-mono">{customerFiscal?.rfc ?? '—'}</dd>
          <dt className="text-gray-500">CP fiscal</dt>
          <dd className="font-mono">{customerFiscal?.postalCode ?? '—'}</dd>
          <dt className="text-gray-500">Uso de CFDI</dt>
          <dd>{customerFiscal?.defaultCfdiUse ?? '—'}</dd>
        </dl>
        <div className="mt-3 flex items-center gap-2">
          <Checkbox
            id="order-invoice-email"
            checked={sendInvoiceEmail}
            onCheckedChange={(v) => setSendInvoiceEmail(v === true)}
            disabled={createInvoice.isPending}
          />
          <Label htmlFor="order-invoice-email" className="text-sm font-normal">
            Enviar la factura (PDF y XML) por correo al cliente
          </Label>
        </div>
      </ConfirmDialog>
    </div>
  );
}
