'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, useMemo } from 'react';
import { EmployeeAvatar } from '@/components/admin/hr/EmployeeAvatar';
import { ProfilePhotoDialog } from '@/components/admin/ProfilePhotoDialog';
import { PreferencesDialog } from '@/components/admin/PreferencesDialog';
import { applyPreferences, loadPreferences } from '@/lib/preferences';
import {
  HomeIcon,
  UserGroupIcon,
  ShoppingBagIcon,
  CubeIcon,
  BeakerIcon,
  DocumentTextIcon,
  ChartBarIcon,
  BriefcaseIcon,
  BanknotesIcon,
  Cog6ToothIcon,
  ShieldCheckIcon,
  ClipboardDocumentListIcon,
  CurrencyDollarIcon,
  TagIcon,
  PhotoIcon,
  HeartIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ArrowLeftOnRectangleIcon,
  ArrowRightOnRectangleIcon,
  ComputerDesktopIcon,
  CpuChipIcon,
  BuildingStorefrontIcon,
  GlobeAltIcon,
  BellIcon,
  XMarkIcon,
  ReceiptPercentIcon,
  AcademicCapIcon,
  WrenchScrewdriverIcon,
  TicketIcon,
  LifebuoyIcon,
  SparklesIcon,
} from '@heroicons/react/24/outline';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { logoutAsync, selectUser, selectUserPermissions } from '@/store/slices/authSlice';
import { toast } from 'sonner';
import { useLegacySyncReadProbe } from '@/hooks/useMaintenance';
import { useMcpReadyProbe } from '@/hooks/useMcp';
import { filterNavigation, hasAnyPermission, type NavChild, type NavItem } from '@/lib/admin-nav-filter';
import { LEGACY_SYNC_PAGE, legacySyncReadAccess } from '@/lib/legacy-sync/access';
import { isBranchScopedUser } from '@/lib/branch-scope';

const MCP_PAGE = '/admin/conector-ia';
// Lo que ve cualquier persona del admin aunque su rol no tenga módulos.
const UNIVERSAL_PAGES = new Set(['/admin', MCP_PAGE]);

// Navegación con permisos requeridos
const navigation: NavItem[] = [
  { name: 'Panel Principal', href: '/admin', icon: HomeIcon }, // Todos pueden ver el panel principal
  // mig 120: cada ítem acepta también el código colon CANÓNICO que exige la
  // página (antes el menú y el guard usaban vocabularios distintos y un rol
  // podía ver el módulo pero recibir "Acceso denegado" al entrar).
  // Sucursales: catálogo completo (editar, desactivar); las sesiones acotadas por
  // sucursal (Dueño de CEDEA, CEDEAS Supervisor) no lo ven aunque su rol traiga
  // branches:read (2-nov-2026).
  { name: 'Sucursales', href: '/admin/sucursales', icon: BuildingStorefrontIcon, permissions: ['branches:read', 'config.branches', 'config.branches.read'], hideWhenBranchScoped: true },
  // customers:read (matriz): abre Usuarios solo con la pestaña Distribuidores.
  { name: 'Usuarios', href: '/admin/usuarios', icon: UserGroupIcon, permissions: ['users:read', 'customers:read', 'config.users', 'config.users.read'] },
  // Soporte de acceso (mig 238): a quién llamar porque no ha podido entrar a su cuenta. Call Center.
  { name: 'Soporte de acceso', href: '/admin/soporte-acceso', icon: LifebuoyIcon, permissions: ['access_support:manage'] },
  {
    name: 'Productos',
    href: '/admin/productos',
    icon: ShoppingBagIcon,
    permissions: ['products:read', 'config.products', 'config.products.read'],
    children: [
      { name: 'Catálogo', href: '/admin/productos' },
      { name: 'Salud del catálogo', href: '/admin/productos/salud' },
      // Ropa (mig 178): familias de variantes y guías de tallas; mismo permiso que el catálogo.
      { name: 'Familias y tallas', href: '/admin/productos/familias' },
      // Promociones de temporada (mig 186): Buen Fin y similares; misma lectura que el catálogo.
      { name: 'Temporadas', href: '/admin/temporadas' },
    ],
  },
  // Pedidos web (ecommerce) se gatea por orders:update, no por orders:read:
  // Call Center solo tiene orders:read y trabaja en Inventario › Entregas a
  // domicilio; verlo aquí confundía (20-oct-2026). Los demás roles con
  // orders:read (administrador, almacén, cedeas, operaciones, sistemas) tienen
  // también orders:update, así que no pierden nada.
  { name: 'Pedidos', href: '/admin/pedidos', icon: ClipboardDocumentListIcon, permissions: ['orders:update', 'sales.orders', 'sales.orders.read'] },
  {
    name: 'Inventario',
    href: '/admin/inventario',
    icon: CubeIcon,
    permissions: ['inventory', 'inventory.stock', 'inventory:read'],
    children: [
      // Una sesión acotada por sucursal (Supervisión de zona, 20-nov-2026) solo
      // consulta Existencias; el API le niega todo lo demás del módulo.
      { name: 'Existencias General', href: '/admin/inventario' },
      { name: 'Entradas', href: '/admin/inventario/entradas', hideWhenBranchScoped: true },
      { name: 'Salidas', href: '/admin/inventario/salidas', hideWhenBranchScoped: true },
      { name: 'Traspasos', href: '/admin/inventario/traspasos', hideWhenBranchScoped: true },
      // Pedidos a domicilio que Call Center cobra en el POS y Almacén surte
      // (listo → enviado con guía → entregado).
      { name: 'Entregas a domicilio', href: '/admin/inventario/entregas', hideWhenBranchScoped: true },
      // Pedidos web con productos BAJO PEDIDO (mig 182): se elaboran aquí y
      // después pasan a Entregas a domicilio.
      { name: 'Bajo pedido', href: '/admin/inventario/bajo-pedido', hideWhenBranchScoped: true },
      { name: 'Ajustes', href: '/admin/inventario/ajustes', hideWhenBranchScoped: true },
      // Qué productos ve el POS de cada sucursal (filas de stock_levels) y
      // habilitar los que faltan en sucursales nuevas.
      { name: 'Catálogo por sucursal', href: '/admin/inventario/catalogo-sucursal', hideWhenBranchScoped: true },
    ],
  },
  {
    // Materia prima y producción (mig 234): lo que NO se vende en tienda ni en
    // caja y solo sirve para producir. Inventario propio, por lote y caducidad.
    name: 'Materia prima',
    href: '/admin/materia-prima',
    icon: BeakerIcon,
    permissions: ['raw_materials:read'],
    hideWhenBranchScoped: true,
    children: [
      { name: 'Existencias', href: '/admin/materia-prima' },
      { name: 'Entradas', href: '/admin/materia-prima/entradas' },
      { name: 'Salidas', href: '/admin/materia-prima/salidas' },
      { name: 'Merma', href: '/admin/materia-prima/merma' },
      { name: 'Traspasos', href: '/admin/materia-prima/traspasos' },
      { name: 'Inventario físico', href: '/admin/materia-prima/inventario-fisico' },
      { name: 'Kardex', href: '/admin/materia-prima/kardex' },
      { name: 'Catálogo de insumos', href: '/admin/materia-prima/catalogo' },
      { name: 'Proveedores', href: '/admin/materia-prima/proveedores' },
      { name: 'Producto terminado', href: '/admin/materia-prima/producto-terminado' },
    ],
  },
  {
    name: 'Viáticos',
    href: '/admin/viaticos',
    icon: BanknotesIcon,
    permissions: ['viaticos', 'viaticos:request', 'viaticos:approve', 'viaticos:read'],
  },
  {
    // Sistemas (16-nov-2026): lo que administra el departamento de Sistemas. Reúne los
    // activos de TI (que antes eran su propio apartado, "Activos TI") y las licencias de
    // los checadores de asistencia. Cada hijo trae su permiso: quien solo administra
    // activos no ve Checadores y al revés. No confundir con "Sistema" (abajo, solo super
    // administrador): ese es el mantenimiento técnico de la plataforma. La ruta de
    // Checadores NO empieza con /admin/sistema para que ese otro apartado no se marque.
    name: 'Sistemas',
    href: '/admin/activos',
    icon: CpuChipIcon,
    permissions: ['assets', 'assets:read', 'checker_licenses:manage', 'pos_licenses:manage'],
    children: [
      { name: 'Activos TI', href: '/admin/activos', permissions: ['assets', 'assets:read'] },
      { name: 'Insumos de TI', href: '/admin/activos/insumos', permissions: ['assets', 'assets:read'] },
      { name: 'Categorías de activos', href: '/admin/activos/categorias', permissions: ['assets', 'assets:read'] },
      { name: 'Ubicaciones de activos', href: '/admin/activos/ubicaciones', permissions: ['assets', 'assets:read'] },
      { name: 'Facturas de compra', href: '/admin/activos/facturas', permissions: ['assets', 'assets:read'] },
      { name: 'Etiquetas de activos', href: '/admin/activos/etiquetas', permissions: ['assets', 'assets:read'] },
      { name: 'Checadores', href: '/admin/checadores', permissions: ['checker_licenses:manage'] },
      // 8-dic-2026: hardware, periféricos y rendimiento de cada computadora del punto de venta.
      { name: 'Equipos del POS', href: '/admin/equipos-pos', permissions: ['assets', 'assets:read', 'pos_licenses:manage'] },
    ],
  },
  {
    name: 'Tesorería',
    href: '/admin/tesoreria',
    icon: CurrencyDollarIcon,
    // mig 120: se quitó customers:read de esta lista (revelaba Tesorería a
    // cualquier rol con clientes, p.ej. call center o los de la matriz).
    // Tesorería v2 (contrato §1.11): lectura = commissions:read | mlm:admin |
    // mlm:approve | mlm:pay | mlm:withhold | commissions:validate.
    permissions: [
      'commissions',
      'commissions.history',
      'commissions:read',
      'commissions:validate',
      'mlm:withhold',
      'mlm:pay',
      'mlm:approve',
      'mlm:admin',
    ],
    children: [
      { name: 'Resumen', href: '/admin/tesoreria' },
      { name: 'Comisiones', href: '/admin/comisiones' },
      { name: 'Dispersión y pagos', href: '/admin/tesoreria/dispersion' },
      { name: 'Retenciones', href: '/admin/tesoreria/retenciones' },
      { name: 'Validación de datos', href: '/admin/tesoreria/validacion-datos' },
      // 26-oct-2026: el bono por suscrito lo paga Tesorería; salió de Reportes.
      // hideWhenBranchScoped: es global (datos fiscales de patrocinadores); el
      // API se lo niega a los roles acotados por sucursal (CEDEAS Supervisor).
      { name: 'Bono de Inscripción', href: '/admin/tesoreria/bonos', permissions: ['reports:read', 'reports', 'reports.sales'], hideWhenBranchScoped: true },
      // 2-nov-2026: cuánto se paga a cada CEDEA (contrato + factura estimada), aparte de comisiones.
      { name: 'Bonos de rango', href: '/admin/tesoreria/bonos-rango', hideWhenBranchScoped: true },
      { name: 'CEDEAS', href: '/admin/tesoreria/cedeas', hideWhenBranchScoped: true },
    ],
  },
  {
    name: 'MLM',
    href: '/admin/mlm',
    icon: GlobeAltIcon,
    permissions: ['mlm:read', 'mlm:admin'],
    children: [
      { name: 'Rangos', href: '/admin/mlm/rangos' },
      { name: 'Periodos', href: '/admin/mlm/periodos' },
      { name: 'Puntos Acumulados', href: '/admin/mlm/rollover' },
      { name: 'Estadísticas de Red', href: '/admin/mlm/estadisticas' },
    ],
  },
  {
    name: 'Facturación',
    href: '/admin/facturacion',
    icon: DocumentTextIcon,
    permissions: ['billing:read', 'reports.invoices', 'config'],
    children: [
      // Consulta con solo billing:read (Operaciones, 14-dic-2026, mig 236): ve Facturas,
      // Ventas por facturar, Reporte Folios y Factura Global, en solo lectura. Lo que es
      // de captura (Preparación fiscal, Datos Fiscales, Complemento de Pago) pide
      // billing:manage, igual que el API. A quien ya operaba la facturación no le cambia nada.
      // Primero: lo que Contabilidad debe dejar completo antes de facturar.
      { name: 'Preparación fiscal', href: '/admin/facturacion/preparacion', permissions: ['billing:manage'] },
      { name: 'Facturas', href: '/admin/facturacion' },
      { name: 'Ventas por facturar', href: '/admin/facturacion?tab=por-facturar' },
      { name: 'Reporte Folios', href: '/admin/facturacion/reporte-folios' },
      { name: 'Datos Fiscales', href: '/admin/facturacion/datos-fiscales', permissions: ['billing:manage'] },
      { name: 'Factura Global', href: '/admin/facturacion/global' },
      { name: 'Complemento de Pago', href: '/admin/facturacion/complemento-pago', permissions: ['billing:manage'] },
      // Contabilidad (22-oct-2026): tickets pendientes facturados a mano (PPD).
      { name: 'Facturación libre', href: '/admin/facturacion/libre', permissions: ['billing:manual'] },
      // Botnatura (17-nov-2026): lo que Tonic Life le vende y factura a Botnatura, con su
      // catálogo propio (migs 207 y 208). Mismo permiso que Facturación libre.
      { name: 'Botnatura', href: '/admin/facturacion/botnatura', permissions: ['billing:manual'] },
    ],
  },
  // Mi CEDEA (mig 180, 31-oct-2026): dueños de CEDEA (y CEDEAS Supervisor) ven
  // ventas, IVA, ventas netas, ganancia estimada y promociones entregadas de sus
  // sucursales por periodo de comisiones. Administrador/Sistemas/Operaciones lo
  // ven para todas las CEDEAS.
  { name: 'Mi CEDEA', href: '/admin/cedea', icon: ReceiptPercentIcon, permissions: ['reports:cedea_earnings'] },
  // CEDEAS › Punto de venta (mig 183, 3-nov-2026): bloquear / liberar el POS de
  // una CEDEA al instante (CEDEAS, Administrador, Super Administrador).
  { name: 'CEDEAS', href: '/admin/cedeas/pos', icon: BuildingStorefrontIcon, permissions: ['cedeas:pos_lock'] },
  {
    name: 'Reportes',
    href: '/admin/reportes',
    icon: ChartBarIcon,
    // reports:sales_lookup (mig 163): Call Center ve SOLO "Ventas por Usuario"
    // (consulta de ventas por distribuidor con detalle); los demás reportes
    // siguen exigiendo reports:read.
    // reports:new_distributors (mig 173): Call Center también ve "Nuevos
    // Inscritos" (altas de la semana para invitarlos a los talleres).
    // reports:product_sales (mig 197): Almacén ve SOLO "Piezas por Producto" y
    // "Ventas por Producto" (qué se vendió, para surtir).
    permissions: ['reports:read', 'reports', 'reports.sales', 'reports:sales_lookup', 'reports:new_distributors', 'reports:product_sales'],
    children: [
      { name: 'Ventas', href: '/admin/reportes/ventas', permissions: ['reports:read', 'reports', 'reports.sales'] },
      { name: 'Ventas por Sucursal', href: '/admin/reportes/ventas-sucursal', permissions: ['reports:read', 'reports', 'reports.sales'] },
      { name: 'Ventas por Usuario', href: '/admin/reportes/ventas-usuario', permissions: ['reports:read', 'reports', 'reports.sales', 'reports:sales_lookup'] },
      { name: 'Nuevos Inscritos', href: '/admin/reportes/nuevos-inscritos', permissions: ['reports:read', 'reports', 'reports.sales', 'reports:new_distributors'] },
      { name: 'Piezas por Producto', href: '/admin/reportes/piezas-producto', permissions: ['reports:read', 'reports', 'reports.sales', 'reports:product_sales'] },
      // CEDEAS (21-oct-2026): cada producto vendido con el folio de su venta, para resurtir.
      { name: 'Ventas por Producto', href: '/admin/reportes/ventas-producto', permissions: ['reports:read', 'reports', 'reports.sales', 'reports:product_sales'] },
      // Operaciones México (24-nov-2026): inventario inicial, entradas a almacén, ventas e
      // inventario al cierre de los más vendidos, en piezas. Es de toda la operación (almacén +
      // todas las sucursales): el API se lo niega a los roles acotados por sucursal.
      { name: 'Inventario y Ventas', href: '/admin/reportes/inventario-ventas', permissions: ['reports:read', 'reports', 'reports.sales', 'reports:product_sales'], hideWhenBranchScoped: true },
      // Formato del sistema anterior: corte de caja (el bono por suscrito vive
      // en Tesorería desde el 26-oct-2026).
      { name: 'Corte de Caja', href: '/admin/reportes/corte-caja', permissions: ['reports:read', 'reports', 'reports.sales'] },
    ],
  },
  {
    name: 'RRHH',
    href: '/admin/rrhh',
    icon: BriefcaseIcon,
    permissions: ['hr', 'hr.workers.read', 'hr:read', 'hr:manage'],
    children: [
      { name: 'Panel Principal', href: '/admin/rrhh' },
      { name: 'Empleados', href: '/admin/rrhh/empleados' },
      { name: 'Horarios', href: '/admin/rrhh/horarios' },
      { name: 'Asistencia', href: '/admin/rrhh/asistencia' },
      { name: 'Departamentos', href: '/admin/rrhh/departamentos' },
      { name: 'Organigrama', href: '/admin/rrhh/organigrama' },
      { name: 'Vacaciones', href: '/admin/rrhh/vacaciones' },
      // 'Viáticos' (/admin/rrhh/viaticos) sigue oculto: sin backend todavía
      // (/hr/expenses no existe en el API). La pantalla se queda en el repo.
    ],
  },
  {
    name: 'Comercial',
    href: '/admin/comercial',
    icon: AcademicCapIcon,
    // mig 120: se quitó customers:read (revelaba Comercial a cualquier rol
    // con clientes); el módulo se abre con el permiso 'comercial' o los
    // granulares de cursos/materiales.
    permissions: [
      'config',
      'comercial',
      'courses',
      'courses:read',
      'courses:manage',
      'materials',
      'materials:read',
      'materials:manage',
    ],
    children: [
      { name: 'Capacitación', href: '/admin/comercial/capacitacion' },
      // IMPULSA: la ruta de los primeros 90 días (Victorias); mismo permiso que Capacitación.
      { name: 'IMPULSA', href: '/admin/comercial/capacitacion/impulsa' },
      { name: 'Materiales', href: '/admin/comercial/materiales' },
      { name: 'Simulaciones', href: '/admin/comercial/simulaciones' },
      { name: 'Formularios', href: '/admin/comercial/formularios' },
      // Campañas de WhatsApp medibles: el API exige 'comercial' (no los
      // granulares de cursos/materiales del padre), así que el hijo declara
      // sus propios permisos y no hereda los del padre (admin-nav-filter).
      { name: 'WhatsApp', href: '/admin/comercial/whatsapp', permissions: ['comercial'] },
      // Correo con imagen y botones de descarga (mig 239). Lanzarlo pide además 'email_campaigns:send'.
      { name: 'Correos', href: '/admin/comercial/correos', permissions: ['comercial', 'email_campaigns:send'] },
      // Reporte de distribuidores (inscritos, activos, calificados, rangos y
      // ventas por periodo): el API acepta 'comercial', 'reports:read' o
      // 'reports:distributors' (mig 174: Call Center y Operaciones ven SOLO
      // este hijo de Comercial).
      // Es un reporte GLOBAL (todos los distribuidores): las sesiones acotadas por
      // sucursal no deben verlo (31-oct-2026).
      { name: 'Distribuidores', href: '/admin/comercial/distribuidores', permissions: ['comercial', 'reports:read', 'reports:distributors'], hideWhenBranchScoped: true },
    ],
  },
  { name: 'Cupones', href: '/admin/cupones', icon: TagIcon, permissions: ['customers.promos', 'config'] },
  // Eventos con venta de boletos (mig 154): alta, asignación por sucursal,
  // boletos emitidos y entrada con QR.
  { name: 'Eventos', href: '/admin/eventos', icon: TicketIcon, permissions: ['events', 'events:read'] },
  { name: 'Banners', href: '/admin/banners', icon: PhotoIcon, permissions: ['config'] },
  // Catálogo de salud de la Evaluación de salud (mig 245): qué productos recomienda, sus
  // grupos de sabores y objetivos. El API exige quiz:manage.
  { name: 'Evaluación de salud', href: '/admin/evaluacion-salud', icon: HeartIcon, permissions: ['quiz:manage'] },
  { name: 'Contenido', href: '/admin/contenido', icon: ComputerDesktopIcon, permissions: ['config'] },
  { name: 'Punto de Venta', href: '/admin/pos', icon: ComputerDesktopIcon, permissions: ['pos:read', 'pos:create', 'pos:*', 'sales.pos', 'sales.pos.read', 'sales.pos.create'] },
  {
    name: 'Auditoría',
    href: '/admin/auditoria',
    icon: ShieldCheckIcon,
    // audit:read/manage son los códigos reales del módulo audit en BD; sin
    // ellos, Auditoría solo se revelaba con 'config' (que destapa media
    // configuración) y un rol Auditor con permisos de audit no la veía.
    permissions: ['config', 'audit:read', 'audit:manage'],
    children: [
      { name: 'Panel Principal', href: '/admin/auditoria' },
      { name: 'Logs', href: '/admin/auditoria/logs' },
      { name: 'Alertas', href: '/admin/auditoria/alertas' },
      { name: 'Reportes', href: '/admin/auditoria/reportes' },
      { name: 'Superusuario', href: '/admin/auditoria/superusuario' },
    ],
  },
  { name: 'Notificaciones', href: '/admin/notificaciones', icon: BellIcon, permissions: ['config'] },
  { name: 'Logs', href: '/admin/logs', icon: ClipboardDocumentListIcon, permissions: ['config'] },
  {
    name: 'Seguridad',
    href: '/admin/seguridad',
    icon: ShieldCheckIcon,
    permissions: ['config.roles', 'config.roles.read'],
    children: [
      { name: 'Roles y Permisos', href: '/admin/seguridad/roles' },
    ],
  },
  { name: 'Reglas Fiscales', href: '/admin/reglas-fiscales', icon: ReceiptPercentIcon, permissions: ['config', 'config.catalogs'] },
  {
    name: 'Configuración',
    href: '/admin/configuracion',
    icon: Cog6ToothIcon,
    permissions: ['config', 'config.catalogs'],
    children: [
      { name: 'General', href: '/admin/configuracion' },
      { name: 'Catálogos', href: '/admin/configuracion/catalogos' },
      // Tienda en línea por país: lo que cada país necesita para vender (almacén,
      // cobro, paqueterías, costos de envío, dirección e ingresos) en un solo lugar.
      {
        name: 'Tienda en línea por país',
        href: '/admin/configuracion/tienda-por-pais',
        permissions: ['fulfillment:read', 'fulfillment:manage'],
      },
      // Rutas de surtido del ecommerce: qué almacén envía a qué país (mig 144).
      {
        name: 'Almacenes y envíos',
        href: '/admin/configuracion/rutas-envio',
        permissions: ['fulfillment:read', 'fulfillment:manage'],
      },
    ],
  },
  // Conector de IA (MCP, mig 243): es de todo el personal, sin permiso propio. Se enseña
  // cuando el API dice que ya está encendido (sonda); Sistemas (mcp:manage) lo ve siempre.
  {
    name: 'Conector de IA',
    href: MCP_PAGE,
    icon: SparklesIcon,
    access: 'mcpReady',
    permissions: ['mcp:manage'],
  },
  {
    name: 'Sistema',
    href: '/admin/sistema',
    icon: WrenchScrewdriverIcon,
    superAdminOnly: true,
    children: [
      { name: 'Limpieza y Carga', href: '/admin/sistema' },
      { name: 'Tesorería (ajustes)', href: '/admin/sistema?tab=tesoreria' },
      // Sync automática legacy→v2 en su ruta propia (D12): la ve quien el API
      // deje leer (sonda a GET /status; hoy super_admin y Sistemas). Para los
      // demás Sistema asoma solo con este hijo.
      { name: 'Sincronización legacy', href: LEGACY_SYNC_PAGE, access: 'legacySyncRead' },
    ],
  },
];

interface AdminSidebarProps {
  mobile?: boolean;
  collapsed?: boolean;
  onNavigate?: () => void;
}

export function AdminSidebar({ mobile = false, collapsed = false, onNavigate }: AdminSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const dispatch = useAppDispatch();
  const user = useAppSelector(selectUser);
  const userPermissions = useAppSelector(selectUserPermissions);
  // Preferencias (tamaño de letra) guardadas por usuario: se aplican al cargar
  // y al cambiar de cuenta.
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  useEffect(() => {
    applyPreferences(loadPreferences(user?.id));
  }, [user?.id]);
  const [expandedItems, setExpandedItems] = useState<string[]>([]);

  // Los MÓDULOS visibles los deciden los PERMISOS del rol — sin listas de
  // roles. (Antes existía un candado FULL_ACCESS_ROLES por nombre de rol que
  // dejaba a roles legítimos, p.ej. OPERACIONES, viendo solo "Panel
  // Principal" aunque tuvieran permisos concedidos — reporte ago-2026.)
  // Conceder un permiso en Seguridad → Roles hace aparecer el módulo aquí
  // automáticamente; no se requiere tocar código (lógica en
  // lib/admin-nav-filter.ts).
  //
  // Sincronización legacy (D12): la LEE quien el API deje leer. Sonda única a
  // GET /status (comparte caché con el panel, sin polling; tras un 403 no
  // vuelve a consultar hasta recargar). super_admin no la necesita.
  const isSuperAdmin = !!user?.roles?.includes('super_admin');
  const syncProbe = useLegacySyncReadProbe({ enabled: !!user && !isSuperAdmin });
  const legacySyncRead =
    legacySyncReadAccess({
      isSuperAdmin,
      hasData: !!syncProbe.data,
      error: syncProbe.error,
      loading: syncProbe.isLoading,
    }) === 'allowed';
  // Conector de IA: una sola consulta de estado por carga (sin insistir). Quien
  // lo administra (o super_admin) lo ve sin preguntar.
  const managesMcp = isSuperAdmin || hasAnyPermission(userPermissions, ['mcp:manage']);
  const mcpProbe = useMcpReadyProbe({ enabled: !!user && !managesMcp });
  // «Listo» = tokens personales encendidos, o el inicio de sesión de las aplicaciones (mig 244).
  const mcpReady = (!!mcpProbe.data?.ready || !!mcpProbe.data?.oauth?.ready) && !!mcpProbe.data?.staff;
  // Sesión acotada por sucursal (CEDEAS Supervisor): se esconden los reportes
  // globales que el API le niega.
  const branchScoped = isBranchScopedUser(user);
  const filteredNavigation = useMemo(
    () =>
      filterNavigation(navigation, {
        isSuperAdmin,
        permissions: userPermissions,
        access: { legacySyncRead, mcpReady },
        branchScoped,
      }),
    [isSuperAdmin, userPermissions, legacySyncRead, mcpReady, branchScoped],
  );

  // Rol sin ningún módulo concedido: solo verá Panel Principal + aviso.
  const hasNoModules = filteredNavigation.every((item) => UNIVERSAL_PAGES.has(item.href));

  const handleLogout = async () => {
    try {
      await dispatch(logoutAsync()).unwrap();
      toast.success('Sesión cerrada correctamente');
      router.push('/login');
    } catch {
      toast.error('Error al cerrar sesión');
    }
  };

  // Get user initials for avatar
  const getUserInitials = () => {
    if (!user) return 'AD';
    const first = user.firstName?.[0] || '';
    const last = user.lastName?.[0] || '';
    return (first + last).toUpperCase() || 'AD';
  };

  // Get user display name
  const getUserDisplayName = () => {
    if (!user) return 'Admin';
    return `${user.firstName || ''} ${user.lastName || ''}`.trim() || 'Admin';
  };

  // Get user role label
  const getUserRoleLabel = () => {
    const code = user?.roles?.[0];
    if (!code) return 'Usuario';
    const roleLabels: Record<string, string> = {
      super_admin: 'Super Administrador',
      administrador: 'Administrador',
      subadmin: 'Sub-Administrador',
      operaciones: 'Operaciones',
      ventas_mostrador: 'Ventas Mostrador',
      call_center: 'Call Center',
      sucursales: 'Sucursales',
      supervisor: 'Supervisor',
      auxiliar_sucursal: 'Auxiliar Sucursal',
      auxiliar: 'Auxiliar',
      contabilidad: 'Contabilidad',
      contabilidad_two: 'Contabilidad',
      contabilidad_viaticos: 'Contabilidad',
      aux_contabilidad: 'Aux. Contabilidad',
      comisiones: 'Comisiones',
      comercial: 'Comercial',
      comercial_two: 'Comercial',
      comercial_three: 'Comercial',
      comercial_usa: 'Comercial USA',
      almacen: 'Almacén',
      laboratorio: 'Laboratorio',
      materia_prima: 'Materia Prima',
      aux_materia_prima: 'Aux. Materia Prima',
      produccion: 'Producción',
      soporte: 'Sistemas',
      mantenimiento: 'Mantenimiento',
      cedea: 'CEDEA',
      cedea_two: 'CEDEA',
      cedeas: 'CEDEAS',
      cedeas2: 'CEDEAS',
      cedeas_viaticos: 'CEDEAS',
      cedis: 'CEDIS',
      rh: 'RRHH',
      rh_viaticos: 'RRHH',
      viaticos: 'Viáticos',
      solicitud_viaticos: 'Viáticos',
      asistente_direccion: 'Asistente Dirección',
      auditor: 'Auditor',
      auditor_two: 'Auditor',
      checador: 'Checador',
      dircomer: 'Dir. Comercial',
      help: 'Soporte Caja',
      jc: 'JC',
      neo: 'Neo',
      usa_admin: 'Admin USA',
      compras: 'Compras',
      viewer: 'Solo Lectura',
    };
    return roleLabels[code] || code.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  };

  const toggleExpand = (name: string) => {
    setExpandedItems((prev) =>
      prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name]
    );
  };

  const isActive = (href: string) => {
    if (href === '/admin') {
      return pathname === '/admin';
    }
    return pathname.startsWith(href);
  };

  const isChildActive = (children?: NavChild[]) => {
    if (!children) return false;
    return children.some((child) => pathname === child.href || pathname.startsWith(child.href + '/'));
  };

  return (
    <aside
      className={`z-40 w-64 bg-[#3E667D] text-white flex flex-col ${
        mobile
          ? 'h-full'
          : `fixed left-0 top-0 h-screen transition-transform duration-300 ${collapsed ? '-translate-x-full' : 'translate-x-0'}`
      }`}
      aria-label="Barra lateral de administración"
    >
      {/* Logo */}
      <div className="relative flex h-16 items-center justify-center border-b border-white/10 px-5">
        <Link href="/admin" className="flex min-w-0 items-center justify-center" onClick={onNavigate} aria-label="Ir al panel de administración">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/logo/svg/logo-text-white-r.svg"
            alt="Tonic Life"
            className="h-8 w-auto"
          />
        </Link>
        {mobile && (
          <button
            onClick={onNavigate}
            className="absolute right-3 rounded-lg p-1.5 text-white/70 transition-colors hover:bg-white/10 hover:text-white"
            aria-label="Cerrar menú"
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4">
        <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-white/40">
          Navegación
        </p>
        <ul className="space-y-1">
          {filteredNavigation.map((item) => {
            const active = isActive(item.href);
            const childActive = isChildActive(item.children);
            const isExpanded = expandedItems.includes(item.name) || childActive;

            return (
              <li key={item.name}>
                {item.children ? (
                  <div>
                    <button
                      onClick={() => toggleExpand(item.name)}
                      aria-expanded={isExpanded}
                      className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                        active || childActive
                          ? 'bg-white/15 text-white shadow-[inset_3px_0_0_0_#C8DDF2]'
                          : 'text-white/70 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <item.icon className="h-5 w-5 flex-shrink-0" />
                        <span>{item.name}</span>
                      </div>
                      {isExpanded ? (
                        <ChevronDownIcon className="h-4 w-4" />
                      ) : (
                        <ChevronRightIcon className="h-4 w-4" />
                      )}
                    </button>
                    {isExpanded && (
                      <ul className="mt-1 ml-8 space-y-1">
                        {item.children.map((child) => {
                          const childIsActive = pathname === child.href;
                          return (
                            <li key={child.name}>
                              <Link
                                href={child.href}
                                onClick={onNavigate}
                                className={`block px-3 py-2 rounded-lg text-sm transition-colors ${
                                  childIsActive
                                    ? 'bg-white/15 text-white font-medium shadow-[inset_3px_0_0_0_#C8DDF2]'
                                    : 'text-white/60 hover:bg-white/5 hover:text-white'
                                }`}
                              >
                                {child.name}
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                ) : (
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                      active
                        ? 'bg-white/15 text-white shadow-[inset_3px_0_0_0_#C8DDF2]'
                        : 'text-white/70 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <item.icon className="h-5 w-5 flex-shrink-0" />
                    <span>{item.name}</span>
                  </Link>
                )}
              </li>
            );
          })}
        </ul>

        {/* Rol sin módulos concedidos todavía */}
        {hasNoModules && (
          <div className="mt-4 mx-1 rounded-lg bg-white/10 p-4 text-center">
            <Cog6ToothIcon className="mx-auto h-8 w-8 text-white/40 mb-2" />
            <p className="text-xs font-medium text-white/70">
              Tu rol aún no tiene módulos asignados.
            </p>
            <p className="mt-1 text-[11px] text-white/50">
              Un administrador puede habilitarlos en Seguridad → Roles y
              Permisos.
            </p>
          </div>
        )}
      </nav>

      {/* User section */}
      <div className="border-t border-white/10 p-3">
        <div className="mb-2 flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2.5">
          {/* Foto del expediente de RRHH (miniatura, mig 160) o iniciales.
              Con foto, clic = verla en grande (solo ver; se edita en RRHH). */}
          {user?.avatarUrl || user?.photoUrl ? (
            <button
              type="button"
              onClick={() => setPhotoOpen(true)}
              title="Ver foto"
              aria-label="Ver foto del expediente"
              className="shrink-0 rounded-lg transition-opacity hover:opacity-85 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            >
              <EmployeeAvatar
                photoUrl={user?.avatarUrl ?? user?.photoUrl}
                name={getUserDisplayName()}
                initials={getUserInitials()}
                size={36}
                className="ring-1 ring-white/20"
              />
            </button>
          ) : (
            <EmployeeAvatar
              photoUrl={null}
              name={getUserDisplayName()}
              initials={getUserInitials()}
              size={36}
              className="ring-1 ring-white/20"
            />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-white">{getUserDisplayName()}</p>
            <p className="truncate text-xs text-white/60">
              {[user?.departmentName, getUserRoleLabel()].filter(Boolean).join(' · ')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPrefsOpen(true)}
            title="Preferencias (tamaño de letra)"
            aria-label="Preferencias"
            className="shrink-0 rounded-lg p-1.5 text-white/60 transition-colors hover:bg-white/10 hover:text-white"
          >
            <Cog6ToothIcon className="h-5 w-5" />
          </button>
          <PreferencesDialog key={user?.id ?? 'anon'} open={prefsOpen} onOpenChange={setPrefsOpen} userId={user?.id} />
          <ProfilePhotoDialog
            open={photoOpen}
            onOpenChange={setPhotoOpen}
            photoUrl={user?.photoUrl}
            avatarUrl={user?.avatarUrl}
            name={getUserDisplayName()}
            subtitle={[user?.departmentName, getUserRoleLabel()].filter(Boolean).join(' · ') || undefined}
          />
        </div>
        <div className="space-y-0.5">
          <Link
            href="/"
            onClick={onNavigate}
            className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-white/70 transition-colors hover:bg-white/5 hover:text-white"
          >
            <ArrowLeftOnRectangleIcon className="h-5 w-5" />
            <span>Volver al sitio</span>
          </Link>
          <button
            onClick={handleLogout}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-red-300 transition-colors hover:bg-red-500/10 hover:text-red-200"
          >
            <ArrowRightOnRectangleIcon className="h-5 w-5" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
