# toniclife-next — Contexto del Frontend

> Este archivo complementa `../CLAUDE.md` (raíz del workspace) con reglas y
> detalles técnicos específicos del frontend. En caso de contradicción,
> el más específico (este) gana sobre temas de stack; las advertencias
> críticas del raíz son inmutables.

---

## 📅 REGLA INNEGOCIABLE: Periodos de negocio (hasta sep-2026: 26 → 25; desde nov-2026: mes calendario)

Los **periodos** (comisiones, ventas, MLM, dashboards, reportes, cualquier métrica
"del mes/periodo") se nombran por el mes de FIN y sus fechas las dicta SOLO el API
(tabla `tonic.commission_periods`). Dos regímenes (comunicado DIR-2026/10):

- **Hasta SEPTIEMBRE 2026:** del **26** del mes anterior al **25** del mes que lo nombra
  ("Mayo 2026" = 26-abr → 25-may · "Enero 2026" = 26-dic-2025 → 25-ene-2026).
- **OCTUBRE 2026 (transición):** 26-sep → 31-oct-2026.
- **Desde NOVIEMBRE 2026:** **mes calendario**, del 1 al último día natural.
  Nunca escribas en la UI "del 26 al 25" como regla fija: muestra las fechas que
  devuelve el API.

**En el frontend:**
- Cualquier UI de "mes/periodo" (dashboards, reportes, selectores) debe pedir al
  API datos por **periodo** (rango `[start_date, end_date]`), nunca asumir mes
  calendario ni construir el rango en el cliente.
- La fuente de verdad de periodos vive en el API (tabla `tonic.commission_periods`,
  `periods.service.ts`). El front muestra el `name` del periodo y navega por
  `period_number ± 1` (o por los ids prev/next que devuelva el endpoint).
- Para fechas, recuerda que el cliente `postgres` del API ya entrega timestamps en
  UTC explícito; no re-apliques offsets de TZ en el front.

Antes de mostrar/filtrar por "mes/periodo", **confirma que es el rango del periodo
que devuelve el API** (no un mes calendario ni un 26→25 calculado en el cliente).
Ver también el `../CLAUDE.md` raíz.

---

## 🧱 Stack técnico

- **Framework:** Next.js 16.1.6 (App Router, Turbopack en dev)
- **Lenguaje:** TypeScript
- **React:** 19.2.0
- **Estilos:** Tailwind CSS 4.1.17 (sintaxis v4 — usa `@tailwindcss/postcss`,
  NO hay `tailwind.config.ts` tradicional)
- **Componentes base:** **shadcn/ui** (style new-york) sobre Radix, en
  `src/components/ui/` (lowercase, canónicos). Migrado del DS propio jun-2026.
- **Utilidades de UI:** `clsx`, `tailwind-merge` (combinados en helper `cn`),
  `class-variance-authority` (`cva`, variantes de componentes),
  `lucide-react` (iconos de shadcn) + `@heroicons/react` (legado, aún en uso),
  `sonner` (toasts), `tw-animate-css` (animaciones de overlays shadcn)
- **Fetching/server state:** `@tanstack/react-query` 5.90.16 + devtools
- **Cliente HTTP:** `axios` 1.13.x con interceptores (ver sección abajo)
- **Estado global UI:** Zustand 5 + Redux Toolkit (coexisten, ver deuda técnica)
- **Forms:** `react-hook-form` + `zod` (vía `@hookform/resolvers`)
- **Deploy:** Vercel (output `standalone`, `@vercel/analytics` activos)
- **Pagos:** la web NO carga Stripe (se quitaron `@stripe/stripe-js` y `@stripe/react-stripe-js` el
  7-dic-2026). El pago es por redirección: el API crea el pago y devuelve `paymentUrl`; la web solo
  manda al cliente ahí (checkout, carrito compartido, inscripción).
- **Extras notables:** `@xyflow/react` (visualización de red MLM), `jspdf`
  (exportes), `canvas-confetti`, `date-fns`, `pdfjs-dist` (dibuja en el navegador
  la primera hoja de un PDF para su miniatura; se carga hasta que se usa, desde
  `src/lib/pdf-thumbnail.ts` — no importarlo en otro lado de forma directa).

> ✅ `class-variance-authority` (`cva`) **sí se usa** ahora — es el patrón de
> variantes de shadcn/ui (ej. `buttonVariants`, `badgeVariants`).

---

## 🚨 Regla innegociable de UI

### ✅ USA shadcn/ui (migrado jun-2026)

El proyecto migró del DS propio a **shadcn/ui canónico** (style new-york, iconos
lucide). Antes había un DS hecho a mano; ya no.
- Existe **`components.json`** en la raíz (alias `@/components/ui`, `cssVariables`,
  baseColor slate, rsc:false).
- Los componentes viven en `src/components/ui/` en **lowercase** (`button.tsx`,
  `card.tsx`, `input.tsx`, `badge.tsx`, `label.tsx`, `select.tsx`, `dialog.tsx`,
  `dropdown-menu.tsx`, `table.tsx`, `command.tsx`, `popover.tsx`, `tabs.tsx`,
  `tooltip.tsx`, `checkbox.tsx`, `switch.tsx`, `skeleton.tsx`, `sonner.tsx`, etc.).
- El theme usa **CSS variables mapeadas a la marca** en `src/app/globals.css`
  (`--primary` teal #3E667D, `--secondary`/`--accent` sky #C8DDF2, `--ring`
  #a7c1e2, `--radius` 0.5rem) + `@theme inline` + `@custom-variant dark` +
  `@import "tw-animate-css"`.

**Agregar un componente:** `npx shadcn@latest add <componente> --yes`. NO lo
escribas a mano. Reexpórtalo desde `src/components/ui/index.ts` para el barrel.

**⚠️ Windows (FS case-insensitive):** `Button.tsx` y `button.tsx` son el MISMO
archivo. Para renombrar PascalCase→lowercase usa `git mv -f` (no `mv`/Write). Los
4 que colisionaban (button/card/input/badge) ya se renombraron así.

**Componentes compuestos** = composiciones reutilizables sobre primitivos shadcn
(el patrón oficial de shadcn para Combobox/DataTable), conservando su API previa:
- `SearchableSelect.tsx` = **Combobox** (Popover + Command/cmdk; buscador).
- `DataTable.tsx` = render con **`Table` de shadcn** + lógica propia
  (orden client/server, filtros, selección, paginado). Hay `@tanstack/react-table`
  instalado pero el motor actual NO lo usa (disponible si se quiere el canónico).
- `FileUpload.tsx` = dropzone con primitivos/tokens shadcn.

**Variantes de marca añadidas al `cva`:** `button` → `success` + sizes `md`/`xl`;
`badge` → `success`/`info`/`warning`. shadcn **sí usa `cva`** + `cn()` (ver abajo;
la nota previa de "no usar cva" quedó obsoleta).

---

## 🎨 Brand

- **Primary (Dark Teal):** `#3E667D`
- **Secondary (Sky Blue):** `#C8DDF2`
- Paleta derivada usada en variantes de Button: `#2f5165` (teal oscuro),
  `#a7c1e2` y `#8fb3d9` (azules secundarios), `#abc9ba`/`#96b8a6` (success).
- Logo: SVG en `public/`, variantes (full color, solid green icon, white,
  circle-white).

**Patrón de headers de admin pages (real, tomado de `admin/productos/page.tsx`):**

```tsx
<div className="bg-gradient-to-r from-[#3E667D] to-[#0A4B94] text-white">
  <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
    <div className="flex items-center gap-3 mb-2">
      <ShoppingBagIcon className="h-9 w-9" />
      <h1 className="text-3xl font-bold sm:text-4xl">Gestión de Productos</h1>
    </div>
    <p className="text-base text-white/80 sm:text-lg">Subtítulo</p>
  </div>
</div>
```

---

## 🌐 Cliente HTTP y autenticación

### `src/lib/axios.ts` — configuración real

```ts
const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1',
  headers: { 'Content-Type': 'application/json' },
  withCredentials: true,
});
```

**Import correcto:** `import api from '@/lib/axios';` (default export).

**Request interceptor:** inyecta `Authorization: Bearer <accessToken>` leyendo
el token desde `localStorage` o `sessionStorage` (lo que exista primero).

**Response interceptor — flujo de refresh:**

1. Si la URL matchea un endpoint de auth (`/auth/login`, `/auth/register`,
   `/auth/forgot-password`, `/auth/reset-password`, `/auth/verify-email`,
   `/auth/refresh`, `/auth/link-email`, `/auth/verify-link-email`) → NO
   intenta refresh, propaga el error.
2. Si la URL matchea un endpoint público (`/cart`, `/checkout`, `/products`,
   `/categories`, `/quiz`) → propaga el error sin redirigir a login.
3. Si recibe 401 en cualquier otro endpoint y no está marcado `_retry`:
   - Si ya hay un refresh en vuelo, encola el request.
   - Si no: llama `POST /auth/refresh` con el `refreshToken`, actualiza
     tokens y cookies, reintenta el request original.
4. Si el refresh falla: limpia `localStorage` + `sessionStorage` +
   cookies (`accessToken`, `authRole`) y redirige a `/login` (salvo que ya
   esté ahí).

**API base:** `http://localhost:3001/api/v1` (dev) / variable
`NEXT_PUBLIC_API_URL` apunta a Railway en producción y staging.

### Autenticación — cómo se guarda y lee el JWT

**Almacenamiento dual según `rememberMe`:**
- Si `localStorage.getItem('rememberMe') === '1'` → tokens van a `localStorage`
  (persisten entre cierres de navegador).
- Si no → tokens van a `sessionStorage` (se limpian al cerrar la pestaña).
- La lectura (`getToken`) probará primero `localStorage`, luego `sessionStorage`.

**Claves usadas:**
- `accessToken` — JWT de acceso.
- `refreshToken` — JWT de refresh.
- `rememberMe` — flag `'1'` / ausente.
- `user` — payload del usuario serializado.

**Cookies paralelas:** para que el middleware de Next pueda hacer routing
según rol sin leer storage, el axios también setea:
- `accessToken=1; path=/; max-age=30d; SameSite=Lax` (solo presencia, no el token).
- `authRole=<role>; path=/; max-age=30d; SameSite=Lax` (para guards de rutas).

Al fallar el refresh, ambas cookies se limpian (`max-age=0`).

**Estado de auth en React:** el `authSlice` de Redux mantiene
`{ user, isAuthenticated, isLoading, isInitialized, error, emailLinkRequired }`
y usa `createAsyncThunk` para login/register/refresh. Hay overlap con React
Query aquí — documentado como deuda técnica.

---

## 📡 Patrón de servicios (clase-singleton)

Ubicación: `src/services/`. Patrón confirmado en `products.service.ts:28`:

```ts
import api from '@/lib/axios';
import type { Product, ProductQueryParams, ProductListResponse } from '@/types/product';

class ProductsService {
  async getProducts(params?: ProductQueryParams): Promise<ProductListResponse> {
    const response = await api.get<ProductListResponse>('/products', { params });
    return response.data;
  }

  async getProductById(id: string): Promise<Product> {
    const response = await api.get<Product>(`/products/${id}`);
    return response.data;
  }

  // ... create, update, delete, byCode, bySlug, etc.
}

export const productsService = new ProductsService();
```

**Reglas:**
- Un servicio por recurso del API.
- Clase con métodos públicos, exportada como **instancia singleton**
  (`export const xxxService = new XxxService();`).
- Tipos fuertes en todos los métodos (`Promise<Product[]>`, nunca `any`).
- NO incluyas lógica de caché aquí — eso va en los hooks de React Query.

**⚠️ Inconsistencia de naming heredada:** la mayoría de los 36 archivos de
servicios siguen el patrón `<recurso>.service.ts`
(`products.service.ts`, `users.service.ts`, `orders.service.ts`, etc.),
pero **4 archivos legados** usan `<recurso>Api.ts`:
- `auditApi.ts`
- `commissionsApi.ts`
- `distributorApi.ts`
- `networkApi.ts`

(`securityApi.ts` se eliminó en la limpieza jul-2026: solo lo importaba el
hook muerto `useSecurity`.) Para servicios nuevos usa siempre `.service.ts`.
Renombrar los 4 legados es deuda técnica de refactor menor.

---

## 🔄 React Query — patrón de hooks

Todos los hooks de data-fetching siguen el patrón **key factory + hook**.
Ejemplo canónico real tomado de `src/hooks/useProducts.ts`:

```ts
// 1. Key factory
export const productKeys = {
  all: ['products'] as const,
  lists: () => [...productKeys.all, 'list'] as const,
  list: (params: ProductQueryParams) => [...productKeys.lists(), params] as const,
  details: () => [...productKeys.all, 'detail'] as const,
  detail: (id: string) => [...productKeys.details(), id] as const,
  bySlug: (slug: string) => [...productKeys.all, 'slug', slug] as const,
  byCode: (code: string) => [...productKeys.all, 'code', code] as const,
};

// 2. Query hook
export const useProducts = (params: ProductQueryParams = {}) => {
  return useQuery({
    queryKey: productKeys.list(params),
    queryFn: () => productsService.getProducts(params),
    staleTime: 2 * 60 * 1000, // 2 min
    gcTime: 5 * 60 * 1000,    // 5 min
  });
};

// 3. Mutation hook con invalidación (real, de useProducts.ts:298)
export const useCreateProduct = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateProductDto) => productsService.createProduct(dto),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: productKeys.all });
    },
  });
};

// 4. Mutation que invalida lista + detalle (real, de useProducts.ts:312)
export const useUpdateProduct = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: UpdateProductDto }) =>
      productsService.updateProduct(id, dto),
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: productKeys.all });
      queryClient.invalidateQueries({ queryKey: productKeys.detail(id) });
    },
  });
};
```

**Reglas:**
- Cada entidad tiene su propio hook (`useProducts`, `useUsers`, `useOrders`,
  `usePos`, `useInventory`, `useCommissions`, `useTaxRules`, `useQuiz`,
  `useStates`, etc.). Hay 15+ hooks con este patrón.
- Key factory siempre en el mismo archivo del hook, exportado.
- `staleTime` y `gcTime` explícitos por hook (no dependas del default).
- Mutations invalidan queries relevantes en `onSuccess`.
- **Feedback al usuario (toasts):** la convención dominante es llamar
  `toast.success(...)` / `toast.error(...)` **desde el componente** tras
  `mutate()` o `mutateAsync()`, no dentro del hook. Algunos hooks viejos
  sí ponen toasts en `onSuccess` — no homogeneizar sin plan explícito.
- Para paginación infinita existe `useInfiniteQuery` (ver `useInfiniteProducts`
  en `useProducts.ts:68`).

---

## 🎯 Patrón de páginas de admin

Estructura confirmada en `src/app/admin/productos/page.tsx`:

```tsx
'use client';
import { Suspense } from 'react';
import { Card, CardContent } from '@/components/ui/Card';
import { DataTable } from '@/components/ui';
import { toast } from 'sonner';
import { useProducts, useDeleteProduct } from '@/hooks/useProducts';
import { PermissionGuard } from '@/components/auth';
import { ShoppingBagIcon } from '@heroicons/react/24/outline';

export default function ProductosPage() {
  return (
    <Suspense fallback={<ProductosSkeleton />}>
      <ProductosContent />
    </Suspense>
  );
}

function ProductosContent() {
  const { data, isLoading } = useProducts();
  // ...
  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-gray-50">
      {/* Header con gradient teal → azul */}
      <div className="bg-gradient-to-r from-[#3E667D] to-[#0A4B94] text-white">
        <div className="px-4 py-10 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 mb-2">
            <ShoppingBagIcon className="h-9 w-9" />
            <h1 className="text-3xl font-bold sm:text-4xl">Gestión de Productos</h1>
          </div>
          <p className="text-base text-white/80 sm:text-lg">Subtítulo</p>
        </div>
      </div>

      {/* Contenido en Cards: todo el ancho, con la separación lateral estándar */}
      <div className="px-4 py-8 sm:px-6 lg:px-8">
        <Card>
          <CardContent className="p-6">
            <DataTable columns={cols} data={rows} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
```

### 📐 REGLA: separación lateral del admin (Diego, 19-nov-2026)

El contenido de **toda pantalla del admin** usa el **ancho completo** del área de trabajo con la
separación lateral estándar **`px-4 sm:px-6 lg:px-8`** = **16 px** (celular) / **24 px** (≥ 640 px) /
**32 px** (≥ 1024 px) por lado. La pantalla de referencia es **Entregas a domicilio**
(`src/app/admin/inventario/entregas/page.tsx`): Diego la midió con el inspector ("Padding 0px 32px 32px")
y pidió que esa sea la separación de todos los módulos.

- ❌ **No** poner `mx-auto max-w-7xl` (ni `max-w-[1600px]` u otro tope centrado) en el contenedor de la
  página ni dentro de la banda del encabezado: en monitores anchos deja franjas vacías a los lados
  (caso Sucursales: 101 px de margen por lado además de los 32 px).
- ❌ **No** usar `p-6` / `p-8` como contenedor raíz (da 24 px o 32 px parejos y se sale del estándar).
  Lo vertical es libre (`py-6`, `py-8`, `pb-8`…); lo lateral siempre `px-4 sm:px-6 lg:px-8`.
- ✅ La banda del encabezado va a sangre y su contenedor interior lleva la misma separación lateral,
  para que el título quede alineado con el contenido. Igual las barras fijas (guardar cambios).
- ✅ Dentro de tarjetas, modales y paneles el padding es el del componente: la regla es solo para el
  contenedor de la página.
- Alcance: **solo el admin** (`src/app/admin`, `src/components/admin`, `src/components/inventory`). La
  tienda pública y el panel del distribuidor conservan su ancho (`max-w-7xl`); por eso
  `components/network/NetworkWorkspace.tsx`, que comparten, no se tocó.
- **Fichas y formularios (decisión de Diego, 19-nov-2026):** las **fichas que tienen tablas** también
  van a todo el ancho; los **formularios de captura** (nuevo / editar) se quedan centrados con su
  `mx-auto max-w-*`, porque a todo el ancho los campos quedarían de ~1,500 px.
  - A todo el ancho: activo, insumo, empleado, temporada, campaña de membresía, ajuste / entrada /
    salida de inventario y la ficha del distribuidor (de consulta, tarjetas en 3 columnas). En el
    evento las pestañas con tablas van a todo el ancho y la pestaña "Datos" (formulario) conserva su
    `max-w-5xl`: ese es el modelo cuando una ficha mezcla tabla y formulario en pestañas.
  - Centrados: alta y edición de distribuidor y sus direcciones, alta de evento / membresía /
    promoción / temporada, edición de promoción, datos fiscales, ficha de usuario, comprobación de
    viáticos y las tarjetas de error ("no encontrado").
  - Pantalla nueva: ¿tiene tabla o lista ancha? → todo el ancho. ¿Es solo captura? → centrada.
- Aplicado el 19-nov-2026: 207 contenedores en 95 archivos (pantallas anchas) y 25 contenedores en 9
  fichas con tablas.
- Para revisar que ninguna pantalla se salga: buscar `max-w-7xl` y contenedores raíz con `p-6` en
  `src/app/admin` (deben salir cero); los `mx-auto max-w-*` que queden deben ser formularios de captura.

**Checklist para una página admin nueva:**
- [ ] `'use client'` al inicio.
- [ ] `Suspense` con un skeleton dedicado.
- [ ] Header con `bg-gradient-to-r from-[#3E667D] to-[#0A4B94]` + icono heroicon + título `text-3xl font-bold`.
- [ ] Contenido envuelto en `Card` / `CardContent`.
- [ ] Contenedor de la página y del encabezado con `px-4 sm:px-6 lg:px-8`, **sin** `mx-auto max-w-*` (regla de arriba).
- [ ] Data con hooks de React Query (no fetch manual).
- [ ] Toasts con `import { toast } from 'sonner';`.
- [ ] `PermissionGuard` en acciones que requieran rol específico.

---

## 🗃️ Estado global — situación actual

### React Query
- **Responsabilidad:** todo el server state (listas, detalles, caches de API).
- **Es la fuente de verdad** para cualquier dato que venga del backend.
- **Ubicación:** `src/hooks/*.ts`.

### Zustand
- **Ubicación:** `src/stores/` (carpeta plural — distinta de `src/store/` de Redux).
- **Stores actuales (1):**
  - `pos-cart.store.ts` — estado del carrito del POS con `persist` middleware.
    Maneja items, totales, descuentos, flags `requiresInvoice`, `setCustomer`,
    `setPublicPrice`, `refreshItemPrices`.
- **Uso recomendado:** UI state puro y carritos/wizards que no viven en el
  servidor. Persistencia opcional con middleware `persist`.

### Redux Toolkit
- **Ubicación:** `src/store/` (singular) — `store.ts`, `hooks.ts`,
  `index.ts`, y 3 slices en `src/store/slices/`.
- **Slices actuales (3):**
  - `authSlice.ts` — `{ user, isAuthenticated, isLoading, isInitialized,
    error, emailLinkRequired }`. Usa `createAsyncThunk` para `initializeAuth`,
    login/register/refresh. **Overlap con React Query** (manejo de server-state
    de auth).
  - `uiSlice.ts` — sidebar (open/collapsed), theme, notifications, modalOpen,
    isLoading global. **UI state puro, sin overlap.**
  - `customersSlice.ts` — lista de clientes, paginación, filtros, selected
    customer. **Overlap directo con React Query** — duplica caché de datos
    del backend.
- **⚠️ Deuda técnica:** Redux es previo a la adopción de React Query +
  Zustand. Hay overlap significativo en `authSlice` y `customersSlice`.
  **Sesión dedicada pendiente** para migrar esos a RQ y dejar Redux solo
  para `uiSlice` (o migrar a Zustand completo).

**Regla mientras no se resuelva:**
- Para **datos nuevos del backend** → React Query.
- Para **UI state nuevo** → Zustand (en `src/stores/`).
- **NO agregar slices nuevos a Redux.** Si modificas uno existente, explica
  en el commit por qué no migra a Zustand/RQ.

---

## 🧩 Inventario shadcn/ui

Ubicación: `src/components/ui/`. Archivos **lowercase** (canónicos de shadcn).

Primitivos instalados: `button`, `card`, `input`, `textarea`, `label`, `badge`,
`select`, `checkbox`, `switch`, `radio-group`, `dialog`, `dropdown-menu`,
`popover`, `command`, `tabs`, `tooltip`, `separator`, `accordion`, `avatar`,
`scroll-area`, `skeleton`, `alert`, `sonner`, `table`. Para más:
`npx shadcn@latest add <x> --yes`.

**Compuestos** (composición sobre primitivos shadcn; conservan su API previa para
no romper sus muchos call-sites):

| Archivo | Qué es |
|---------|--------|
| `SearchableSelect.tsx` | **Combobox** (Popover + Command/cmdk) con buscador. Props `{options, value, onChange, placeholder?, allLabel?, showAllOption?, allValue?, disabled?, className?}` |
| `DataTable.tsx` | Tabla sobre `Table` de shadcn; orden client/server, filtros, selección, loading/paginado. Reexporta `DataTablePagination`, `DataTableColumn<T>`, `DataTableSortState` |
| `FileUpload.tsx` | Dropzone (drag&drop + preview) con tokens shadcn |
| `index.ts` | Barrel — reexporta Button/Card/Badge/Input/Textarea/Label/Select + DataTable |

**Variantes de marca** (extendidas en el `cva`): `button` → `success` + sizes
`md`/`xl`; `badge` → `success`/`info`/`warning`. ⚠️ Nombres canónicos: `primary`
NO existe (usa `default`), `danger` NO existe (usa `destructive`).

**Patrón shadcn (usa `cva`):**
```ts
const buttonVariants = cva("clases-base...", {
  variants: { variant: { default: '...', destructive: '...', /* ... */ }, size: { /* ... */ } },
  defaultVariants: { variant: 'default', size: 'default' },
})
// className={cn(buttonVariants({ variant, size, className }))}
```

**Theme/marca:** usa los **tokens** (`bg-primary`, `text-primary-foreground`,
`bg-secondary`, `text-muted-foreground`, `border-border`, `ring-ring`…) definidos
en `src/app/globals.css`. Evita hex arbitrario nuevo (`bg-[#3E667D]`); el token
`--primary` ya ES #3E667D. Soporta dark mode vía la clase `.dark`.

**Primitivos Radix:** ya vienen envueltos por los componentes shadcn de `ui/`
(dialog, dropdown-menu, popover, tabs, tooltip, select, checkbox, switch, etc.).
Consúmelos desde `@/components/ui/*`, no desde `@radix-ui/react-*` directo.

---

## 📢 Toasts y feedback de UI

- Librería: `sonner`.
- Importación: `import { toast } from 'sonner';`
- Uso:
  - `toast.success('Mensaje')` — operación exitosa
  - `toast.error('Mensaje')` — error
  - `toast.loading(...)` + `toast.dismiss(...)` — para operaciones largas
- El `<Toaster />` se monta una sola vez en el layout raíz.
- Convención actual: los toasts se disparan desde el **componente**, tras
  llamar `mutate()` en un hook de React Query (no dentro del `onSuccess`
  del hook, salvo en hooks legados).

---

## 📂 Estructura de carpetas

```
src/
├── app/                    # App Router (156 rutas page.tsx; verificado 06-jul-2026)
│   ├── admin/              # 84 páginas: auditoría, comisiones, distribuidores,
│   │                       #            facturación, inventario, logs, mlm,
│   │                       #            notificaciones, pedidos, productos,
│   │                       #            RRHH, seguridad, sucursales, usuarios
│   ├── distribuidor/       # 27 páginas: portal de distribuidor (i18n ES/EN)
│   ├── [locale]/           # rutas públicas por país/idioma (tienda multipaís):
│   │                       # landing, buscar, carrito, checkout, productos, etc.
│   ├── layout.tsx
│   └── page.tsx            # ⚠️ En main = landing "coming soon" productiva
├── components/
│   ├── ui/                 # shadcn/ui (lowercase) — primitivos + compuestos
│   ├── auth/               # PermissionGuard, AuthProvider, etc.
│   ├── layout/             # Header, Footer, Sidebar
│   ├── pos/                # PaymentModal, etc.
│   └── (muchos más por dominio)
├── hooks/                  # React Query hooks + key factories (15+ hooks)
├── lib/
│   ├── axios.ts            # Cliente HTTP con interceptores
│   └── utils.ts            # cn() helper, formatters
├── services/               # Clases singleton que hablan con el API (36 archivos)
├── store/                  # 🟥 Redux Toolkit (legacy) — 3 slices
├── stores/                 # 🟩 Zustand — 1 store (pos-cart)
├── providers/              # QueryProvider (React Query), etc.
├── types/                  # Types y DTOs (Product, User, Order, POS, etc.)
├── middleware.ts           # Next middleware: gate de countdown + routing por rol
└── public/                 # Assets: logos SVG, imágenes
```

---

## ⚙️ Comandos frecuentes

```bash
npm install
npm run dev              # Next 16 con Turbopack, puerto 3000
npm run build            # build standalone
npm run start            # correr el build local
npm run lint             # ESLint
```

---

## 🚢 Deploy (Vercel)

### 🚦 REGLA INNEGOCIABLE: antes de subir a producción, revisar que no haya operaciones en curso

Regla de Sistemas (Diego, 23-nov-2026): *"siempre revisar antes de subir a
productivo"*. Antes de promover a `main` (www.toniclife.com) se corre la misma
revisión que para el API, desde `toniclife-api`: `npm run predeploy:check`
(solo lee; termina en 0 cuando no hay pedidos en línea a medio pago, facturas
timbrándose ni cajas cobrando). Un despliegue de la web a media compra puede
dejar al cliente con la pantalla de pago rota.

- Publicar solo si terminó en 0, comprobando el código de salida (guardar la
  salida en un archivo y usar `if [ $rc -eq 0 ]`; nunca `… | tail && git push`).
- Si no hay calma: esperar y volver a revisar; si no se da, avisar a Sistemas.
- Si el cambio depende de algo nuevo del API, **primero el API** (probado en
  producción) y después la web: el API rechaza con 400 los parámetros que no
  conoce.
- Nunca un proceso en segundo plano que publique solo "cuando haya calma".

- Producción: rama `main` → `toniclife.com` (actualmente sirve la landing
  "coming soon" — ver advertencia en `../CLAUDE.md`).
- Staging: rama `staging` → preview URL de Vercel.
- **Variables requeridas en Vercel:**
  - `NEXT_PUBLIC_API_URL` — URL del backend (Railway prod/staging).
  - `NODE_ENV`.
  - `NEXT_PUBLIC_BASE_URL` — para `metadataBase` en `app/layout.tsx`.
    **Pendiente documentar en `.env.example`.**
  - `LAUNCH_DATE` / `NEXT_PUBLIC_LAUNCH_DATE` — candado de lanzamiento opcional (producción: `2026-11-02T06:00:00-06:00`, lunes 2-nov-2026 6:00 a. m. CDMX; `/mantenimiento` muestra "Estamos trabajando para ti" + contador y el candado se apaga solo; bypass con la cookie de `/config_sistemas`).
- `vercel.json` NO está en git — config vive en la UI de Vercel.
- Se usa `@vercel/analytics` — el `<Analytics />` está en el layout raíz.
- `next.config.ts` fija `output: 'standalone'` (también listo para Docker
  si alguna vez se mueve).

---

## 📉 Deuda técnica específica del frontend

Ver lista global en `../CLAUDE.md`. Puntos específicos del frontend:

1. **Triple state management** — Redux Toolkit + Zustand + React Query
   coexisten con overlap conocido en `authSlice` y `customersSlice`. Sesión
   dedicada pendiente para mapear responsabilidades y retirar Redux o dejarlo
   solo para UI state global (`uiSlice`).
2. **Conteo de rutas actualizado:** 156 `page.tsx` (verificado 06-jul-2026).
3. **Landing "coming soon" en `main`** — 5 commits exclusivos que NO deben
   propagarse a staging. Ver advertencia en `../CLAUDE.md`.
4. **Naming inconsistente en `src/services/`**: 4 archivos legados usan
   sufijo `Api.ts` (`auditApi`, `commissionsApi`, `distributorApi`,
   `networkApi`) en vez de `.service.ts`. Refactor pendiente.
5. **QA visual post-migración shadcn** (jun-2026): el `Card` canónico trae más
   padding/gap que el viejo y el Combobox ya no muestra "X" para limpiar
   (se limpia eligiendo "Todos"). Revisar espaciados y, si se activa, dark mode.
6. **`NEXT_PUBLIC_BASE_URL`** se usa en `app/layout.tsx` pero no está en
   `.env.example`.
7. **~9 PRs de Dependabot acumulados** en este repo (axios, eslint,
   hook-form, lucide-react, next, react, tailwindcss, tailwindcss/postcss,
   types/node). Revisar en sesión dedicada.
8. **Limpieza jul-2026 (pre-auditoría):** se eliminó código muerto verificado
   sin importadores: `components/network/` completo (NetworkVisualization/
   UserDetailPanel/NetworkGraph/NetworkSearch — la vista real de Mi Red usa
   tabla), `lib/mock-data.ts`, `useSecurity`+`securityApi`, `useAccount`
   (superseded por `useMyOrders`), `CartDrawer` + barrel de cart,
   `PosProductSearch`, 6 secciones viejas de landing y `pdf/` (11 MB sin
   referencias). Si se quiere revivir la vista de grafo de red, recuperar de
   la historia git (previo a este punto).

---

## 🔒 POS — apertura/cierre de caja REMOVIDOS

**Decisión vigente (mayo 2026):** el POS ya NO tiene UI manual de apertura
ni cierre de sesión de caja. Las sesiones se crean automáticamente al
primer cobro con `opening_amount = 0` y nunca se cierran.

### Estado en Next

- ❌ `SessionManager.tsx` eliminado por completo.
- ❌ Hook `useOpenSession` y `useCloseSession` removidos de `usePos.ts`.
- ❌ Hook `useAvailableRegisters` removido (sólo lo usaba el SessionManager).
- ❌ Tipo `CloseSessionInput` removido.
- ✅ `posService.openSession()` y `posService.getAvailableRegisters()` **se
  mantienen** — uso **interno** únicamente por la función `ensureSession()`
  en [admin/pos/page.tsx](src/app/admin/pos/page.tsx) que auto-abre al
  primer cobro. NO usar para construir UI nueva de apertura manual.
- ✅ Tipo `OpenSessionInput` se mantiene con un comentario explícito sobre
  su uso interno.
- ✅ `CorteDiaModal` (corte del día / reporte de ventas) se mantiene — es
  visualización, NO transacción de cierre.

### Reglas para futuros cambios

Si recibes peticiones tipo:
- "Agregar botón abrir/cerrar caja"
- "Restaurar SessionManager"
- "Mostrar widget de caja abierta con apertura"
- "Permitir cambiar monto de apertura"

→ **confirma explícitamente con el usuario antes de restaurar.** La
decisión es intencional. Si necesitas rotación diaria o reconciliación
automática, implementa cron en el backend (`toniclife-api/src/modules/pos`),
NO UI manual.

Detalle del trade-off de schema y trazabilidad en
`../toniclife-api/CLAUDE.md` sección "Apertura/Cierre de caja — UI REMOVIDA".

---

## 🛑 Zonas de máximo cuidado

Cambios en estas áreas requieren confirmación explícita del usuario:

- **Cualquier página bajo `/admin/facturacion/*`** — emite facturas fiscales
  reales vía Facturama.
- **Cualquier página bajo `/admin/comisiones/*` y `/admin/mlm/*`** —
  afectan cálculos que pagan dinero real a distribuidores.
- **Checkout y carrito** (`app/checkout/*`, `app/carrito/*`) — cobros a
  tarjeta real vía Stripe.
- **Autenticación** (login, logout, refresh, middleware de routing,
  `axios.ts`, `authSlice`) — errores aquí bloquean a todos los usuarios.
- **`app/page.tsx`** en `main` — es la landing "coming soon" productiva.
  NO modificar sin coordinar.
