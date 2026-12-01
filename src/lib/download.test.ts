import { describe, expect, it } from 'vitest';
import { filenameFromDisposition, withReadableBlobError } from './download';

describe('nombre de archivo que propone el servidor', () => {
  it('lo toma de Content-Disposition, con o sin comillas', () => {
    expect(filenameFromDisposition('attachment; filename="Invitacion-Elevate-2026-Ana-Ejemplo.pdf"')).toBe(
      'Invitacion-Elevate-2026-Ana-Ejemplo.pdf',
    );
    expect(filenameFromDisposition('attachment; filename=lista.xlsx')).toBe('lista.xlsx');
    expect(filenameFromDisposition("attachment; filename*=UTF-8''Invitaci%C3%B3n.pdf")).toBe('Invitación.pdf');
  });

  it('sin encabezado, o sin nombre, no propone nada (se usa el nombre armado en la pantalla)', () => {
    expect(filenameFromDisposition(undefined)).toBeNull();
    expect(filenameFromDisposition(null)).toBeNull();
    expect(filenameFromDisposition('attachment')).toBeNull();
    expect(filenameFromDisposition(123)).toBeNull();
  });

  it('nunca deja una ruta ni símbolos que el sistema de archivos no acepta', () => {
    expect(filenameFromDisposition('attachment; filename="../../etc/passwd"')).toBe('..-..-etc-passwd');
    expect(filenameFromDisposition('attachment; filename="a:b*c?.pdf"')).toBe('a-b-c-.pdf');
  });
});

describe('error de una descarga (el cuerpo llega como Blob)', () => {
  it('deja legible el motivo del servidor', async () => {
    const body = { statusCode: 409, code: 'EVENT_GUEST_REMOVED', message: 'Este invitado está en «Quitados»' };
    const err = {
      message: 'Request failed with status code 409',
      response: { status: 409, data: new Blob([JSON.stringify(body)], { type: 'application/json' }) },
    };
    expect(await withReadableBlobError(err)).toEqual({
      message: 'Request failed with status code 409',
      response: { status: 409, data: body },
    });
  });

  it('un texto plano (de un proxy) se conserva como texto', async () => {
    const err = { response: { status: 502, data: new Blob(['Bad Gateway']) } };
    expect(await withReadableBlobError(err)).toEqual({
      message: undefined,
      response: { status: 502, data: 'Bad Gateway' },
    });
  });

  it('lo que no trae un Blob (sin red, cuerpo vacío) regresa tal cual', async () => {
    const offline = new Error('Network Error');
    expect(await withReadableBlobError(offline)).toBe(offline);
    const empty = { response: { status: 500, data: new Blob([]) } };
    expect(await withReadableBlobError(empty)).toBe(empty);
    const json = { response: { status: 400, data: { message: 'x' } } };
    expect(await withReadableBlobError(json)).toBe(json);
    expect(await withReadableBlobError(null)).toBeNull();
  });
});
