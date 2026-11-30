// useReports.ts - React Query hooks for Reports API
// Ref: TONIC_LIFE_2.0_MASTER.md - Sección 5.7 Módulo Reportes

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { reportsService } from '@/services/reports.service';
import type { StripePaymentsQuery } from '@/lib/stripe-payments';
import type {
  SalesByBranchQuery,
  SalesReportQuery,
  InventoryReportQuery,
  CommissionsReportQuery,
  CustomerReportQuery,
  AttendanceReportQuery,
  AnalyticsQuery,
  ProductByPeriodQuery,
  SalesByUserQuery,
  NewDistributorsQuery,
  KitBonusesQuery,
  MarkKitBonusPaymentsPayload,
  ImportKitBonusPaymentsPayload,
  CashCutQuery,
  SalesByProductDetailQuery,
  InventoryFlowQuery,
} from '@/types/reports';

// ================================
// DASHBOARD
// ================================

export function useDashboardKPIs(periodId?: string, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ['dashboard', 'kpis', periodId ?? 'current'],
    queryFn: () => reportsService.getDashboardKPIs(periodId),
    // Sesión acotada por sucursal: el API responde 403 (KPIs globales); el
    // panel muestra otra cosa y no consulta.
    enabled: options?.enabled ?? true,
    staleTime: 1000 * 60 * 5, // 5 minutes
    placeholderData: (prev) => prev, // mantiene datos al cambiar de periodo
  });
}

/**
 * Ritmo del periodo para la gráfica del Panel Principal. Mismo plazo de
 * frescura que los KPIs del panel para que se pidan en los mismos momentos y
 * no cuenten cosas distintas.
 */
export function useDashboardPace(periodId?: string, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ['dashboard', 'pace', periodId ?? 'current'],
    queryFn: () => reportsService.getDashboardPace(periodId),
    enabled: options?.enabled ?? true,
    staleTime: 1000 * 60 * 5, // 5 minutes, igual que useDashboardKPIs
    placeholderData: (prev) => prev, // mantiene la gráfica al cambiar de periodo
    retry: 1,
  });
}

// ================================
// SALES REPORTS
// ================================

export function useDailySales(query: SalesReportQuery) {
  return useQuery({
    queryKey: ['reports', 'sales', 'daily', query],
    queryFn: () => reportsService.getDailySales(query),
    enabled: !!query.startDate && !!query.endDate,
  });
}

export function useSalesByProduct(query: SalesReportQuery) {
  return useQuery({
    queryKey: ['reports', 'sales', 'by-product', query],
    queryFn: () => reportsService.getSalesByProduct(query),
    enabled: !!query.startDate && !!query.endDate,
  });
}

export function useSalesByBranch(query: SalesByBranchQuery) {
  return useQuery({
    queryKey: ['reports', 'sales', 'by-branch', query],
    queryFn: () => reportsService.getSalesByBranch(query),
    enabled: !!query.startDate && !!query.endDate,
  });
}

/** Cobros de Stripe de la tienda en línea (Reportes › Ventas › "Stripe"). */
export function useStripePayments(query: StripePaymentsQuery, enabled = true) {
  return useQuery({
    queryKey: ['reports', 'stripe-payments', query],
    queryFn: () => reportsService.getStripePayments(query),
    enabled,
  });
}

// ================================
// TESORERÍA: BONO DE INSCRIPCIÓN Y CORTE DE CAJA
// ================================

export function useKitBonuses(query: KitBonusesQuery) {
  return useQuery({
    queryKey: ['reports', 'kit-bonuses', query],
    queryFn: () => reportsService.getKitBonuses(query),
    enabled: !!query.startDate && !!query.endDate,
  });
}

/** Tesorería: marcar bonos como pagados (congela montos) o no pagados; refresca el reporte. */
export function useMarkKitBonusPayments() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: MarkKitBonusPaymentsPayload) => reportsService.markKitBonusPayments(payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['reports', 'kit-bonuses'] }),
  });
}

/** Tesorería: carga masiva de pagos desde el Excel (vista previa o aplicar); al aplicar refresca el reporte. */
export function useImportKitBonusPayments() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: ImportKitBonusPaymentsPayload) => reportsService.importKitBonusPayments(payload),
    onSuccess: (result) => {
      if (result.applied) void queryClient.invalidateQueries({ queryKey: ['reports', 'kit-bonuses'] });
    },
  });
}

/** Tesorería: revertir un registro de pago (el bono vuelve a pendiente). */
export function useRevertKitBonusPayment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) => reportsService.revertKitBonusPayment(id, reason),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['reports', 'kit-bonuses'] }),
  });
}

/** Tesorería: emitir el recibo de nómina (CFDI N) de un grupo pagado ASIMILADOS; refresca el reporte pase lo que pase. */
export function useStampKitBonusPayroll() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (paymentIds: string[]) => reportsService.stampKitBonusPayroll(paymentIds),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['reports', 'kit-bonuses'] }),
  });
}

/** Tesorería: registrar el XML del CFDI que emitió el distribuidor por su bono. */
export function useRegisterKitBonusReceivedCfdi() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ paymentIds, file, notes }: { paymentIds: string[]; file: File; notes?: string }) =>
      reportsService.registerKitBonusReceivedCfdi(paymentIds, file, notes),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['reports', 'kit-bonuses'] }),
  });
}

/** Tesorería: quitar un CFDI registrado (los bonos vuelven a quedar sin CFDI). */
export function useUnlinkKitBonusReceivedCfdi() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) => reportsService.unlinkKitBonusReceivedCfdi(id, reason),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['reports', 'kit-bonuses'] }),
  });
}

/** Cada producto vendido con el folio de su venta (resurtido de tiendas, CEDEAS). */
export function useSalesByProductDetail(query: SalesByProductDetailQuery) {
  return useQuery({
    queryKey: ['reports', 'sales', 'by-product-detail', query],
    queryFn: () => reportsService.getSalesByProductDetail(query),
    enabled: !!query.startDate && !!query.endDate,
  });
}

export function useCashCutByBranch(query: CashCutQuery) {
  return useQuery({
    queryKey: ['reports', 'cash-cut', 'by-branch', query],
    queryFn: () => reportsService.getCashCutByBranch(query),
    enabled: !!query.startDate && !!query.endDate && !!query.branchId,
  });
}

// ================================
// INVENTORY REPORTS
// ================================

export function useInventoryReport(query: InventoryReportQuery = {}) {
  return useQuery({
    queryKey: ['reports', 'inventory', query],
    queryFn: () => reportsService.getInventoryReport(query),
  });
}

export function useLowStockReport(query: InventoryReportQuery = {}) {
  return useQuery({
    queryKey: ['reports', 'inventory', 'low-stock', query],
    queryFn: () => reportsService.getLowStockReport(query),
  });
}

export function useExpiringProductsReport(query: InventoryReportQuery = {}) {
  return useQuery({
    queryKey: ['reports', 'inventory', 'expiring', query],
    queryFn: () => reportsService.getExpiringProductsReport(query),
  });
}

// ================================
// COMMISSIONS REPORTS
// ================================

export function useCommissionsReport(query: CommissionsReportQuery) {
  return useQuery({
    queryKey: ['reports', 'commissions', query],
    queryFn: () => reportsService.getCommissionsReport(query),
    enabled: !!query.periodId,
  });
}

export function usePointsReport(query: CommissionsReportQuery) {
  return useQuery({
    queryKey: ['reports', 'points', query],
    queryFn: () => reportsService.getPointsReport(query),
    enabled: !!query.periodId,
  });
}

export function useRankUpsReport(query: CommissionsReportQuery) {
  return useQuery({
    queryKey: ['reports', 'rank-ups', query],
    queryFn: () => reportsService.getRankUpsReport(query.periodId),
    enabled: !!query.periodId,
  });
}

// ================================
// CUSTOMER REPORTS
// ================================

export function useNewCustomersReport(query: CustomerReportQuery) {
  return useQuery({
    queryKey: ['reports', 'customers', 'new', query],
    queryFn: () => reportsService.getNewCustomersReport(query),
    enabled: !!query.startDate && !!query.endDate,
  });
}

export function useInactiveCustomersReport(query: CustomerReportQuery) {
  return useQuery({
    queryKey: ['reports', 'customers', 'inactive', query],
    queryFn: () => reportsService.getInactiveCustomersReport(query),
  });
}

// ================================
// HR REPORTS
// ================================

export function useAttendanceReport(query: AttendanceReportQuery) {
  return useQuery({
    queryKey: ['reports', 'attendance', query],
    queryFn: () => reportsService.getAttendanceReport(query),
    enabled: !!query.startDate && !!query.endDate,
  });
}

// ================================
// ANALYTICS (Reports Page)
// ================================

export function useAnalytics(query: AnalyticsQuery) {
  return useQuery({
    queryKey: ['reports', 'analytics', query],
    queryFn: () => reportsService.getAnalytics(query),
    // La ventana se resuelve por número de periodos (months); startDate/endDate
    // son opcionales (el API ya no los usa para analytics).
    enabled: (query.months ?? 0) > 0,
    staleTime: 1000 * 60 * 5, // 5 minutes
  });
}

// ================================
// PRODUCT BY PERIOD REPORT
// ================================

export function useSalesByProductPeriod(query: ProductByPeriodQuery) {
  return useQuery({
    queryKey: ['reports', 'sales', 'by-product-period', query.periodIds, query.branchKind ?? 'all'],
    queryFn: () => reportsService.getSalesByProductPeriod(query),
    enabled: query.periodIds.length > 0,
    staleTime: 1000 * 60 * 5,
  });
}

// ================================
// SALES BY USER (CALL CENTER) REPORT
// ================================

export function useSalesByUser(query: SalesByUserQuery) {
  return useQuery({
    queryKey: ['reports', 'sales', 'by-user', query],
    queryFn: () => reportsService.getSalesByUser(query),
    enabled: !!query.startDate && !!query.endDate,
    staleTime: 1000 * 60 * 5,
  });
}

// ================================
// NUEVOS INSCRITOS DE LA SEMANA (CALL CENTER, mig 173)
// ================================

export function useNewDistributors(query: NewDistributorsQuery) {
  return useQuery({
    queryKey: ['reports', 'new-distributors', query.weekOf ?? 'current', query.branchKind ?? 'all'],
    queryFn: () => reportsService.getNewDistributors(query),
    // Las altas de la semana cambian durante el día: caché corta.
    staleTime: 1000 * 60,
  });
}

// ================================
// INGRESOS EN LÍNEA POR PAÍS (Configuración › Tienda en línea por país)
// ================================

/**
 * Ingresos de la tienda en línea por país en un rango de días de negocio. El rango sale
 * del periodo que da el API (o de las fechas que escribe la persona); `null` = aún no
 * hay rango y no se consulta. Sin reintentos: 403 (sin `reports:read`) y 404 (servidor
 * que aún no tiene el reporte) se muestran como tales en vez de insistir.
 */
export function useOnlineSalesByCountry(
  range: { from: string; to: string } | null,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: ['reports', 'online-sales', 'by-country', range?.from ?? '', range?.to ?? ''],
    queryFn: () => reportsService.getOnlineSalesByCountry(range?.from ?? '', range?.to ?? ''),
    enabled: (options?.enabled ?? true) && !!range?.from && !!range?.to,
    retry: false,
    staleTime: 1000 * 60,
    // Al cambiar de fechas se conserva lo anterior a la vista hasta que llega lo nuevo.
    placeholderData: (prev) => prev,
  });
}

// ================================
// INVENTARIO Y VENTAS (Operaciones México, 24-nov-2026)
// ================================

/**
 * Inventario inicial, entradas a almacén, ventas e inventario al cierre de los más
 * vendidos del periodo. Sin reintentos: un 403 (sesión acotada a sus sucursales) o un
 * 400 (periodo sin historial) se muestran con su motivo en vez de insistir.
 */
export function useInventoryFlow(query: InventoryFlowQuery) {
  return useQuery({
    queryKey: [
      'reports',
      'inventory-flow',
      query.periodId ?? 'current',
      query.currency ?? 'MXN',
      query.top ?? 15,
      query.branchKind ?? 'all',
    ],
    queryFn: () => reportsService.getInventoryFlow(query),
    retry: false,
    // Las existencias cambian con cada venta: caché corta.
    staleTime: 1000 * 60,
    // Al cambiar de periodo o de zona se conserva lo anterior hasta que llega lo nuevo.
    placeholderData: (prev) => prev,
  });
}
