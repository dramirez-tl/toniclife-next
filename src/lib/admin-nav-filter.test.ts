import { describe, expect, it } from 'vitest';
import { filterNavigation, hasAnyPermission, type NavItem } from './admin-nav-filter';

const Icon = () => null;

const NAV: NavItem[] = [
  { name: 'Panel Principal', href: '/admin', icon: Icon },
  { name: 'Productos', href: '/admin/productos', icon: Icon, permissions: ['products:read'] },
  {
    name: 'Configuración',
    href: '/admin/configuracion',
    icon: Icon,
    permissions: ['config'],
    children: [
      { name: 'General', href: '/admin/configuracion' },
      { name: 'Almacenes y envíos', href: '/admin/configuracion/rutas-envio', permissions: ['fulfillment:read'] },
    ],
  },
  {
    name: 'Sistema',
    href: '/admin/sistema',
    icon: Icon,
    superAdminOnly: true,
    children: [
      { name: 'Limpieza y Carga', href: '/admin/sistema' },
      { name: 'Tesorería (ajustes)', href: '/admin/sistema?tab=tesoreria' },
      { name: 'Sincronización legacy', href: '/admin/sistema/sync', access: 'legacySyncRead' },
    ],
  },
];

const names = (items: NavItem[]) =>
  items.map((i) => (i.children ? `${i.name}[${i.children.map((c) => c.name).join(',')}]` : i.name));

describe('filterNavigation', () => {
  it('super_admin ve todo, incluido Sistema completo', () => {
    expect(filterNavigation(NAV, { isSuperAdmin: true, permissions: [] })).toEqual(NAV);
  });

  it('sin acceso por sonda, Sistema (superAdminOnly) no aparece', () => {
    const out = filterNavigation(NAV, { isSuperAdmin: false, permissions: ['products:read'] });
    expect(names(out)).toEqual(['Panel Principal', 'Productos']);
    const denied = filterNavigation(NAV, {
      isSuperAdmin: false,
      permissions: ['products:read'],
      access: { legacySyncRead: false },
    });
    expect(names(denied)).toEqual(['Panel Principal', 'Productos']);
  });

  it('con lectura de la sync (D12), Sistema asoma SOLO con Sincronización legacy', () => {
    const out = filterNavigation(NAV, {
      isSuperAdmin: false,
      permissions: [],
      access: { legacySyncRead: true },
    });
    expect(names(out)).toEqual(['Panel Principal', 'Sistema[Sincronización legacy]']);
    expect(out[1].children?.[0].href).toBe('/admin/sistema/sync');
  });

  it('sesión acotada por sucursal: oculta los hijos hideWhenBranchScoped', () => {
    const nav: NavItem[] = [
      {
        name: 'Reportes',
        href: '/admin/reportes',
        icon: Icon,
        permissions: ['reports:read'],
        children: [
          { name: 'Ventas', href: '/admin/reportes/ventas' },
          { name: 'Bono de Inscripción', href: '/admin/reportes/bonos', hideWhenBranchScoped: true },
        ],
      },
    ];
    expect(
      names(filterNavigation(nav, { isSuperAdmin: false, permissions: ['reports:read'], branchScoped: true })),
    ).toEqual(['Reportes[Ventas]']);
    // Sin alcance (o sin la bandera) se ve todo.
    expect(
      names(filterNavigation(nav, { isSuperAdmin: false, permissions: ['reports:read'] })),
    ).toEqual(['Reportes[Ventas,Bono de Inscripción]']);
  });

  it('sesión acotada por sucursal: oculta también el ítem de primer nivel hideWhenBranchScoped (Sucursales)', () => {
    const nav: NavItem[] = [
      { name: 'Sucursales', href: '/admin/sucursales', icon: Icon, permissions: ['branches:read'], hideWhenBranchScoped: true },
      { name: 'Mi CEDEA', href: '/admin/cedea', icon: Icon, permissions: ['reports:cedea_earnings'] },
    ];
    const perms = ['branches:read', 'reports:cedea_earnings'];
    expect(names(filterNavigation(nav, { isSuperAdmin: false, permissions: perms, branchScoped: true }))).toEqual(['Mi CEDEA']);
    expect(names(filterNavigation(nav, { isSuperAdmin: false, permissions: perms }))).toEqual(['Sucursales', 'Mi CEDEA']);
  });

  it('Supervisión de zona (acotada): de Inventario solo ve Existencias; un rol normal ve todo el módulo', () => {
    const nav: NavItem[] = [
      {
        name: 'Inventario',
        href: '/admin/inventario',
        icon: Icon,
        permissions: ['inventory', 'inventory.stock', 'inventory:read'],
        children: [
          { name: 'Existencias General', href: '/admin/inventario' },
          { name: 'Entradas', href: '/admin/inventario/entradas', hideWhenBranchScoped: true },
          { name: 'Traspasos', href: '/admin/inventario/traspasos', hideWhenBranchScoped: true },
          { name: 'Ajustes', href: '/admin/inventario/ajustes', hideWhenBranchScoped: true },
        ],
      },
      { name: 'Viáticos', href: '/admin/viaticos', icon: Icon, permissions: ['viaticos', 'viaticos:request'] },
    ];
    const perms = ['viaticos', 'viaticos:request', 'reports', 'reports.sales', 'reports:read', 'inventory', 'inventory.stock', 'inventory:read'];
    expect(names(filterNavigation(nav, { isSuperAdmin: false, permissions: perms, branchScoped: true }))).toEqual([
      'Inventario[Existencias General]',
      'Viáticos',
    ]);
    expect(names(filterNavigation(nav, { isSuperAdmin: false, permissions: perms }))).toEqual([
      'Inventario[Existencias General,Entradas,Traspasos,Ajustes]',
      'Viáticos',
    ]);
  });

  it('se conserva el filtrado por permisos de padres e hijos', () => {
    expect(
      names(filterNavigation(NAV, { isSuperAdmin: false, permissions: ['config'] })),
    ).toEqual(['Panel Principal', 'Configuración[General]']);
    expect(
      names(filterNavigation(NAV, { isSuperAdmin: false, permissions: ['fulfillment:read'] })),
    ).toEqual(['Panel Principal', 'Configuración[Almacenes y envíos]']);
    const onlyParent = filterNavigation(
      [{ ...NAV[2], children: [NAV[2].children![1]] }],
      { isSuperAdmin: false, permissions: ['config'] },
    );
    expect(onlyParent).toEqual([{ ...NAV[2], children: undefined }]);
  });

  it('Facturación con solo billing:read (consulta, mig 236): sin las pantallas de captura', () => {
    // Misma forma que el apartado real del AdminSidebar: lo de captura pide billing:manage.
    const nav: NavItem[] = [
      {
        name: 'Facturación',
        href: '/admin/facturacion',
        icon: Icon,
        permissions: ['billing:read', 'reports.invoices', 'config'],
        children: [
          { name: 'Preparación fiscal', href: '/admin/facturacion/preparacion', permissions: ['billing:manage'] },
          { name: 'Facturas', href: '/admin/facturacion' },
          { name: 'Ventas por facturar', href: '/admin/facturacion?tab=por-facturar' },
          { name: 'Reporte Folios', href: '/admin/facturacion/reporte-folios' },
          { name: 'Datos Fiscales', href: '/admin/facturacion/datos-fiscales', permissions: ['billing:manage'] },
          { name: 'Factura Global', href: '/admin/facturacion/global' },
          { name: 'Complemento de Pago', href: '/admin/facturacion/complemento-pago', permissions: ['billing:manage'] },
          { name: 'Facturación libre', href: '/admin/facturacion/libre', permissions: ['billing:manual'] },
        ],
      },
    ];
    // Operaciones: consulta.
    expect(
      names(filterNavigation(nav, { isSuperAdmin: false, permissions: ['billing:read', 'reports:read'] })),
    ).toEqual(['Facturación[Facturas,Ventas por facturar,Reporte Folios,Factura Global]']);
    // Tesorería: opera, sin Facturación libre.
    expect(
      names(filterNavigation(nav, { isSuperAdmin: false, permissions: ['billing:read', 'billing:manage'] })),
    ).toEqual([
      'Facturación[Preparación fiscal,Facturas,Ventas por facturar,Reporte Folios,Datos Fiscales,Factura Global,Complemento de Pago]',
    ]);
    // Contabilidad: todo.
    expect(
      names(
        filterNavigation(nav, {
          isSuperAdmin: false,
          permissions: ['billing:read', 'billing:manage', 'billing:manual'],
        }),
      )[0],
    ).toContain('Facturación libre');
    // Sin permisos de facturación: el apartado no aparece.
    expect(filterNavigation(nav, { isSuperAdmin: false, permissions: ['reports:read'] })).toEqual([]);
  });
});

describe('módulo con acceso por sonda (Conector de IA)', () => {
  const nav: NavItem[] = [
    { name: 'Panel Principal', href: '/admin', icon: Icon },
    {
      name: 'Conector de IA',
      href: '/admin/conector-ia',
      icon: Icon,
      access: 'mcpReady',
      permissions: ['mcp:manage'],
    },
  ];

  it('apagado en el servidor: el personal no lo ve', () => {
    expect(names(filterNavigation(nav, { isSuperAdmin: false, permissions: ['billing:read'] }))).toEqual([
      'Panel Principal',
    ]);
    expect(
      names(
        filterNavigation(nav, {
          isSuperAdmin: false,
          permissions: ['billing:read'],
          access: { mcpReady: false },
        }),
      ),
    ).toEqual(['Panel Principal']);
  });

  it('encendido: lo ve cualquier persona del admin, aun sin permisos', () => {
    expect(
      names(filterNavigation(nav, { isSuperAdmin: false, permissions: [], access: { mcpReady: true } })),
    ).toEqual(['Panel Principal', 'Conector de IA']);
  });

  it('Sistemas (mcp:manage) y super_admin lo ven aunque esté apagado', () => {
    expect(names(filterNavigation(nav, { isSuperAdmin: false, permissions: ['mcp:manage'] }))).toEqual([
      'Panel Principal',
      'Conector de IA',
    ]);
    expect(names(filterNavigation(nav, { isSuperAdmin: true, permissions: [] }))).toEqual([
      'Panel Principal',
      'Conector de IA',
    ]);
  });

  it('la sonda de otro módulo no lo enciende', () => {
    expect(
      names(filterNavigation(nav, { isSuperAdmin: false, permissions: [], access: { legacySyncRead: true } })),
    ).toEqual(['Panel Principal']);
  });
});

describe('hasAnyPermission', () => {
  it('exacto, comodín de módulo y global', () => {
    expect(hasAnyPermission([], undefined)).toBe(true);
    expect(hasAnyPermission(['products:read'], ['products:read'])).toBe(true);
    expect(hasAnyPermission(['products:*'], ['products:update'])).toBe(true);
    expect(hasAnyPermission(['*'], ['x:y'])).toBe(true);
    expect(hasAnyPermission(['*:*'], ['x:y'])).toBe(true);
    expect(hasAnyPermission(['orders:read'], ['products:read'])).toBe(false);
  });
});
