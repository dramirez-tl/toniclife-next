import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import createMiddleware from 'next-intl/middleware';
import { routing } from './i18n/routing';
import { LOCALES, isSupportedLocale } from './i18n/config';
import { isCrawlerLike, resolveVisitorLocale } from './lib/storefront/visitor-locale';

// next-intl middleware para las rutas públicas localizadas.
const intlMiddleware = createMiddleware(routing);
// Cookie de país+idioma (misma que escribe el selector en lib/store-locale.ts).
const LOCALE_COOKIE = 'NEXT_LOCALE';

// ¿La ruta ya viene con prefijo de locale? (/es-mx, /en-us/productos, …)
const LOCALE_PREFIX_RE = new RegExp(`^/(${LOCALES.join('|')})(/|$)`);
// Bases públicas que SÍ se localizan (home, productos, quiz, salud, carrito, checkout).
// El resto (faq, admin, distribuidor, etc.) NO pasa por i18n.
// `salud` = Evaluación de salud (/salud y /salud/{número}, la liga del distribuidor).
const LOCALIZABLE_BASE_RE = /^\/(productos|quiz|salud|carrito|checkout)(\/|$)/;
// Rutas que los subdominios de formularios (formulario.* / induccion.*) sirven
// tal cual en vez de reescribirlas al formulario: las páginas legales que
// enlaza el bloque de consentimiento y los archivos de rastreo.
const SUBDOMAIN_PASSTHROUGH_RE = /^\/(terminos|privacidad|robots\.txt|sitemap\.xml)(\/|$)/;

// ── Candado de lanzamiento / contador ─────────────────────────────────────
// Con LAUNCH_DATE en las variables del entorno (producción en Vercel:
// LAUNCH_DATE=2026-11-02T06:00:00-06:00 = lunes 2-nov-2026 6:00 a. m. CDMX,
// junto con NEXT_PUBLIC_LAUNCH_DATE para el contador de /mantenimiento) todo
// visitante ve /mantenimiento ("Estamos trabajando para ti" + contador) hasta
// esa hora; después el candado se apaga solo, sin redeploy. El equipo puede
// saltárselo con la cookie de /config_sistemas. Staging no define la variable.
const LAUNCH_DATE = process.env.LAUNCH_DATE || '';
// Lo que un rastreador necesita aun con el candado puesto.
const LAUNCH_GATE_PASSTHROUGH_RE = /^\/(robots\.txt|sitemap\.xml|manifest\.webmanifest)$/;

function isBeforeLaunch(): boolean {
  if (!LAUNCH_DATE) return false;
  return new Date().getTime() < new Date(LAUNCH_DATE).getTime();
}

// Routes that require authentication
const protectedRoutes = [
  '/distribuidor',
  '/admin',
  // "Mis pedidos" de la cuenta del público (cliente final), con el encabezado de la tienda.
  '/mis-pedidos',
];

// Routes that are only accessible when NOT authenticated
const authRoutes = [
  '/login',
  '/forgot-password',
  '/vincular-correo',
];

// Public registration routes that should be accessible even when authenticated
// (e.g., distributor registration via referral link)
const publicRegistrationRoutes = [
  '/registro/distribuidor',
];

// Auth-only registration routes (login/register selection page)
const authOnlyRoutes = [
  '/registro',
];

// ── Portal de la sesión ────────────────────────────────────────────────────
// El ruteo se decide por el PORTAL ('admin' | 'distributor'), que el cliente
// escribe en la cookie authPortal derivándolo de la CATEGORÍA del rol
// (roles.category en el JWT: colaborador→admin, cliente→distributor). Las
// listas legacy de auth-roles.ts solo cubren sesiones con token viejo.
// Tercer valor, 'store' (11-nov-2026): la cuenta que abre el público en la
// tienda (cliente final). No tiene panel: nunca entra a /distribuidor ni a
// /admin; sus pedidos viven en /mis-pedidos (ver lib/auth-area.ts).
// Un portal 'unknown' NUNCA se queda ciclando: se le limpian las cookies y se
// le deja ver /login (antes, un rol fuera de las listas quemadas quedaba
// atrapado en /login→/distribuidor→/ durante 7 días y el usuario tenía que
// borrar caché — bug de roles corporativos, ago-2026).
import { resolvePortal, type Portal } from './lib/auth-roles';
import { STORE_HOME, storePathInsteadOf } from './lib/auth-area';
import { getStorefrontAccessEdge, STORE_ROUTE_RE } from './lib/storefront/access';

const AUTH_COOKIES = ['accessToken', 'authRole', 'authPortal'];

/** Redirige limpiando las cookies de sesión (el escape de la trampa). */
function redirectClearingSession(request: NextRequest, to: string): NextResponse {
  const res = NextResponse.redirect(new URL(to, request.url));
  for (const c of AUTH_COOKIES) res.cookies.delete(c);
  return res;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // ── Subdominios de los formularios públicos de marketing ──────────────
  // formulario.<dominio> sirve SOLO "Oportunidad de Negocio" (app/formulario)
  // e induccion.<dominio> SOLO "Taller de Inducción" (app/induccion), sin gate
  // de mantenimiento ni auth: cualquier ruta del subdominio se reescribe a su
  // página CONSERVANDO el query (la invitación por WhatsApp al taller trae
  // ?id=NUMERO (o ?p= legado) para prellenar el número de distribuidor del
  // asistente). En el dominio principal, /formulario e
  // /induccion también son públicos (útil para probar sin DNS).
  const host = (request.headers.get('host') ?? '').toLowerCase();
  const publicFormBySubdomain = host.startsWith('formulario.')
    ? '/formulario'
    : host.startsWith('induccion.')
      ? '/induccion'
      : null;
  if (publicFormBySubdomain) {
    // /terminos y /privacidad (href relativos con target=_blank en el bloque
    // de consentimiento) deben abrir las páginas legales, no otra copia del
    // formulario.
    if (
      pathname === publicFormBySubdomain ||
      SUBDOMAIN_PASSTHROUGH_RE.test(pathname)
    ) {
      return NextResponse.next();
    }
    const target = request.nextUrl.clone();
    target.pathname = publicFormBySubdomain;
    return NextResponse.rewrite(target);
  }
  if (/^\/(formulario|induccion)(\/|$)/.test(pathname)) {
    return NextResponse.next();
  }

  // ── Maintenance gate ──────────────────────────────────────────────────
  // Redirect all visitors to /mantenimiento UNLESS:
  //   1. They're on /mantenimiento or /config_sistemas (always allowed)
  //   2. They have the bypass cookie (set via /config_sistemas toggle)
  //   3. The launch date has passed (or is not configured)
  const bypassCountdown = request.cookies.get('bypass_countdown')?.value === '1';
  if (
    pathname !== '/mantenimiento' &&
    pathname !== '/config_sistemas' &&
    !LAUNCH_GATE_PASSTHROUGH_RE.test(pathname) &&
    isBeforeLaunch() &&
    !bypassCountdown
  ) {
    return NextResponse.redirect(new URL('/mantenimiento', request.url));
  }
  // Pasada la fecha (o sin candado, como en staging) /mantenimiento manda al
  // inicio, salvo ?preview=1 para revisar la página antes del lanzamiento.
  if (
    pathname === '/mantenimiento' &&
    !isBeforeLaunch() &&
    !request.nextUrl.searchParams.has('preview')
  ) {
    return NextResponse.redirect(new URL('/', request.url));
  }

  // ── Localización (tienda pública: home, productos, quiz) ──────────────
  // Rutas ya prefijadas (/es-mx/…) o bases localizables (/, /productos, /quiz)
  // las maneja next-intl: redirige al locale (cookie NEXT_LOCALE) y sirve
  // app/[locale]/…. Lo demás sigue con la lógica de auth/roles de abajo.
  if (
    LOCALE_PREFIX_RE.test(pathname) ||
    pathname === '/' ||
    LOCALIZABLE_BASE_RE.test(pathname)
  ) {
    // ── Tienda solo para distribuidores (storefront.access_mode = members) ──
    // Catálogo, detalle, carrito, checkout y quiz exigen sesión: sin la cookie
    // accessToken se manda a /login y, al entrar, el login regresa aquí
    // (?redirect= neutral). El home del locale sigue público (landing). El
    // API aplica el mismo candado (401 STF_MEMBERS_ONLY), esto es solo la UX.
    const storePath = pathname.replace(LOCALE_PREFIX_RE, '/');
    if (
      STORE_ROUTE_RE.test(storePath) &&
      !request.cookies.get('accessToken')?.value
    ) {
      const access = await getStorefrontAccessEdge();
      if (access.membersOnly) {
        const loginUrl = new URL('/login', request.url);
        loginUrl.searchParams.set('redirect', pathname + request.nextUrl.search);
        loginUrl.searchParams.set('tienda', '1');
        return NextResponse.redirect(loginUrl);
      }
    }
    // ── País por ubicación del visitante (3-nov-2026) ──────────────────────
    // Sin prefijo de locale y sin elección previa (cookie), el PAÍS lo da la IP
    // (Vercel: x-vercel-ip-country) y el IDIOMA el navegador. next-intl solo
    // miraba Accept-Language: un navegador en inglés o en "Español (Estados
    // Unidos)" mandaba a la tienda de EE. UU. (sin artículos de venta al
    // público) aunque el visitante estuviera en México. Rastreadores y
    // previsualizadores (IP de EE. UU., sin Accept-Language) siguen con la
    // detección de next-intl (default es-mx). La cookie se escribe DE SESIÓN para
    // que el selector del encabezado y el resto del sitio coincidan con la tienda
    // servida sin fijar un año una adivinanza (VPN, viajes); con cookie válida,
    // next-intl la respeta como siempre.
    if (!LOCALE_PREFIX_RE.test(pathname)) {
      const cookie = request.cookies.get(LOCALE_COOKIE)?.value;
      const acceptLanguage = request.headers.get('accept-language');
      if (
        (!cookie || !isSupportedLocale(cookie)) &&
        !isCrawlerLike({ acceptLanguage, userAgent: request.headers.get('user-agent') })
      ) {
        const { locale } = resolveVisitorLocale({
          cookie,
          acceptLanguage,
          geoCountry: request.headers.get('x-vercel-ip-country'),
        });
        const url = request.nextUrl.clone();
        url.pathname = `/${locale}${pathname === '/' ? '' : pathname}`;
        const res = NextResponse.redirect(url, 307);
        res.cookies.set(LOCALE_COOKIE, locale, { path: '/', sameSite: 'lax' });
        return res;
      }
    }
    return intlMiddleware(request);
  }

  // The client stores three small cookies for the middleware:
  //   accessToken = "1"                    → the user is logged-in
  //   authPortal  = "admin"|"distributor"  → portal por CATEGORÍA del rol
  //               = "store"                → cuenta del público (cliente final)
  //   authRole    = "administrador" (…)    → solo fallback de sesiones viejas
  // The full JWT lives only in web storage (it can exceed the 4 KB cookie
  // limit when it embeds many permissions).
  const isLoggedIn = !!request.cookies.get('accessToken')?.value;
  const role = request.cookies.get('authRole')?.value || null;
  const portalCookie = request.cookies.get('authPortal')?.value || null;
  const portal: Portal =
    portalCookie === 'admin' || portalCookie === 'distributor'
      ? portalCookie
      : resolvePortal(null, role);
  // Cuenta del público (cliente final): su sitio es la tienda, no un panel.
  const storeSession = portalCookie === 'store';

  // Check if the current path is protected
  const isProtectedRoute = protectedRoutes.some((route) =>
    pathname.startsWith(route)
  );

  // Check if the current path is an auth route (login, etc.)
  const isAuthRoute = authRoutes.some((route) => pathname.startsWith(route));

  // Check if this is a public registration route (accessible even when authenticated)
  const isPublicRegistrationRoute = publicRegistrationRoutes.some((route) =>
    pathname.startsWith(route)
  );

  // Check if this is an auth-only registration route (only when NOT authenticated)
  const isAuthOnlyRoute = authOnlyRoutes.some((route) =>
    pathname === route || pathname === route + '/'
  );

  // If trying to access protected route without being logged in, redirect to login
  if (isProtectedRoute && !isLoggedIn) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('redirect', pathname);
    return NextResponse.redirect(loginUrl);
  }

  // ── Cuenta del público (cliente final) ─────────────────────────────────
  // Con sesión no ve las páginas de acceso (ya entró: va a la tienda) y NUNCA
  // entra al panel del distribuidor ni al admin: ahí la esperarían la compra del
  // kit de inscripción, el tutorial y "Mi red", que no son para ella. El enlace
  // "ver mi pedido" de los correos (/distribuidor/pedidos) la lleva a sus pedidos
  // en la tienda. Va ANTES de las reglas por portal: con rol de categoría
  // 'cliente' caería en las del distribuidor.
  if (isLoggedIn && storeSession) {
    if ((isAuthRoute || isAuthOnlyRoute) && !isPublicRegistrationRoute) {
      return NextResponse.redirect(new URL(STORE_HOME, request.url));
    }
    if (pathname.startsWith('/admin') || pathname.startsWith('/distribuidor')) {
      return NextResponse.redirect(new URL(storePathInsteadOf(pathname), request.url));
    }
    return NextResponse.next();
  }

  // If already authenticated and trying to access auth routes, redirect to dashboard
  // But allow public registration routes (like /registro/distribuidor for referrals)
  if ((isAuthRoute || isAuthOnlyRoute) && isLoggedIn && !isPublicRegistrationRoute) {
    if (portal === 'admin') {
      return NextResponse.redirect(new URL('/admin', request.url));
    }
    if (portal === 'distributor') {
      return NextResponse.redirect(new URL('/distribuidor', request.url));
    }
    // Sesión inclasificable: DEJAR VER el login y soltar las cookies para que
    // pueda re-loguearse (con el token nuevo llegará roleCategory y el portal
    // quedará bien clasificado). Jamás redirigir: eso era la trampa.
    const res = NextResponse.next();
    for (const c of AUTH_COOKIES) res.cookies.delete(c);
    return res;
  }

  // ── Portal-based access control ────────────────────────────────────────
  if (isLoggedIn && (pathname.startsWith('/admin') || pathname.startsWith('/distribuidor'))) {
    // /admin/* — colaboradores (portal admin)
    if (pathname.startsWith('/admin')) {
      if (portal === 'distributor') {
        return NextResponse.redirect(new URL('/distribuidor', request.url));
      }
      if (portal !== 'admin') {
        // Sesión inclasificable → a re-loguear con cookies limpias.
        return redirectClearingSession(request, '/login');
      }
    }

    // /distribuidor/* — clientes, y colaboradores para impersonación/soporte
    if (pathname.startsWith('/distribuidor')) {
      if (portal !== 'distributor' && portal !== 'admin') {
        return redirectClearingSession(request, '/login');
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  // Match all routes except static files and API routes
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api (API routes)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - images (public images)
     * - icons (public icons)
     * - og/ (imagen Open Graph de productos, app/og/imagen: ni i18n ni candados)
     */
    '/((?!api|_next/static|_next/image|favicon.ico|images|icons|og/).*)',
  ],
};
