// /api/correo/* - Lo que abre quien recibe un correo de Comercial: la imagen, los botones de
// descarga y "ya no quiero recibir estos correos". Solo pasa la petición al API.
//
// Por qué aquí y no directo al API: los enlaces de un correo deben ser del mismo dominio que quien
// lo manda. Con el dominio del servidor, los filtros de correo no deseado lo castigan y la gente
// desconfía.

import { storefrontApiBase } from '@/lib/storefront/server';

export const dynamic = 'force-dynamic';

const UUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
/** Nada más puede pasar por aquí. `imagen/<id>/<n>` es una franja de la imagen: así sale cuando trae botones dibujados. */
const READ = new RegExp(`^(?:d/${UUID}/\\d|imagen/${UUID}(?:/\\d)?|baja/${UUID})$`, 'i');
const WRITE = new RegExp(`^baja/${UUID}$`, 'i');
const PASSED_HEADERS = ['content-type', 'cache-control', 'location', 'cross-origin-resource-policy'];
const TIMEOUT_MS = 15_000;

type Context = { params: Promise<{ path: string[] }> };

async function forward(method: 'GET' | 'POST', allowed: RegExp, context: Context): Promise<Response> {
  const path = (await context.params).path.join('/');
  if (!allowed.test(path)) return new Response('No encontrado', { status: 404 });
  try {
    const upstream = await fetch(`${storefrontApiBase()}/public/correos/${path}`, {
      method,
      // La descarga responde con un enlace temporal: lo sigue el navegador, no este servidor.
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const headers = new Headers();
    for (const name of PASSED_HEADERS) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch {
    return new Response('No se pudo abrir en este momento. Inténtalo de nuevo en unos minutos.', {
      status: 502,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
}

export const GET = (_request: Request, context: Context): Promise<Response> => forward('GET', READ, context);
export const POST = (_request: Request, context: Context): Promise<Response> => forward('POST', WRITE, context);
