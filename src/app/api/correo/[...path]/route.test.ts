import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET, POST } from './route';

const ID = '3f0c2a5e-8a51-4a0e-9b1d-0c6f0c1f2a3b';
const call = (handler: typeof GET, path: string) =>
  handler(new Request(`http://web.test/api/correo/${path}`), { params: Promise.resolve({ path: path.split('/') }) });

function stubApi(response: Response) {
  const api = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', api);
  return api;
}

afterEach(() => vi.unstubAllGlobals());

describe('/api/correo', () => {
  it('la descarga pasa el enlace temporal al navegador sin seguirlo', async () => {
    const api = stubApi(
      new Response(null, {
        status: 302,
        headers: { Location: 'https://almacen.test/a.pdf', 'Cache-Control': 'no-store', 'X-Interno': '1' },
      }),
    );
    const response = await call(GET, `d/${ID}/1`);
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('https://almacen.test/a.pdf');
    expect(response.headers.get('x-interno')).toBeNull();
    expect(api.mock.calls[0][0]).toMatch(new RegExp(`/public/correos/d/${ID}/1$`));
    expect(api.mock.calls[0][1]).toMatchObject({ method: 'GET', redirect: 'manual' });
  });

  it('entrega la imagen con su tipo y su caché', async () => {
    stubApi(new Response('bytes', { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'max-age=604800' } }));
    const response = await call(GET, `imagen/${ID}`);
    expect(response.headers.get('content-type')).toBe('image/jpeg');
    expect(response.headers.get('cache-control')).toContain('604800');
    expect(await response.text()).toBe('bytes');
  });

  it('entrega cada franja de la imagen por su número', async () => {
    const api = stubApi(new Response('franja', { headers: { 'Content-Type': 'image/jpeg' } }));
    const response = await call(GET, `imagen/${ID}/3`);
    expect(await response.text()).toBe('franja');
    expect(api.mock.calls[0][0]).toMatch(new RegExp(`/public/correos/imagen/${ID}/3$`));
  });

  it('la baja de un clic llega como POST', async () => {
    const api = stubApi(new Response('ok'));
    expect((await call(POST, `baja/${ID}`)).status).toBe(200);
    expect(api.mock.calls[0][1]).toMatchObject({ method: 'POST' });
  });

  it('no deja pasar ninguna otra ruta al servidor', async () => {
    const api = stubApi(new Response('x'));
    for (const path of ['eventos', `d/${ID}`, `d/${ID}/10`, 'imagen/../../users', `imagen/${ID}/10`, `imagen/${ID}/x`, `baja/${ID}/x`, `d/${ID}/1?x`]) {
      expect((await call(GET, path)).status).toBe(404);
    }
    for (const path of ['eventos', `d/${ID}/1`, `imagen/${ID}`]) {
      expect((await call(POST, path)).status).toBe(404);
    }
    expect(api).not.toHaveBeenCalled();
  });

  it('si el servidor no contesta, lo dice sin tronar', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('sin red')));
    const response = await call(GET, `d/${ID}/0`);
    expect(response.status).toBe(502);
    expect(await response.text()).toContain('Inténtalo de nuevo');
  });
});
