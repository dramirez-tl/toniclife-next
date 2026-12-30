import { describe, expect, it } from 'vitest';
import {
  ZOOM_MAX,
  ZOOM_MIN,
  canZoomIn,
  canZoomOut,
  displaySize,
  fileExtension,
  filePreviewKind,
  fileSizeLabel,
  fileTypeLabel,
  neighbors,
  rotate,
  rotatedSize,
  zoomIn,
  zoomLabel,
  zoomOut,
} from './viaticos-file-preview';

describe('fileExtension', () => {
  it('saca la extensión en minúsculas', () => {
    expect(fileExtension('Ticket Gasolina.JPG')).toBe('jpg');
    expect(fileExtension('factura.v2.pdf')).toBe('pdf');
  });

  it('sin extensión devuelve vacío', () => {
    expect(fileExtension('comprobante')).toBe('');
    expect(fileExtension('.oculto')).toBe('');
    expect(fileExtension('raro.')).toBe('');
    expect(fileExtension(null)).toBe('');
  });
});

describe('filePreviewKind', () => {
  it('las fotos comunes se ven como imagen', () => {
    expect(filePreviewKind({ mimeType: 'image/jpeg', fileName: 'ticket.jpg' })).toBe('image');
    expect(filePreviewKind({ mimeType: 'image/png', fileName: 'captura.png' })).toBe('image');
    expect(filePreviewKind({ mimeType: 'IMAGE/WEBP', fileName: 'foto' })).toBe('image');
  });

  it('el PDF se ve en el visor del navegador', () => {
    expect(filePreviewKind({ mimeType: 'application/pdf', fileName: 'F-1001.pdf' })).toBe('pdf');
    expect(filePreviewKind({ mimeType: 'application/pdf; charset=binary', fileName: 'F-1001' })).toBe('pdf');
  });

  it('HEIC, XML, Excel y comprimidos solo se descargan', () => {
    expect(filePreviewKind({ mimeType: 'image/heic', fileName: 'IMG_0001.HEIC' })).toBe('other');
    expect(filePreviewKind({ mimeType: 'image/tiff', fileName: 'escaneo.tiff' })).toBe('other');
    expect(filePreviewKind({ mimeType: 'application/xml', fileName: 'F-1001.xml' })).toBe('other');
    expect(filePreviewKind({ mimeType: 'text/xml', fileName: 'F-1001.xml' })).toBe('other');
    expect(filePreviewKind({ mimeType: 'application/zip', fileName: 'todo.zip' })).toBe('other');
    expect(
      filePreviewKind({
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        fileName: 'gastos.xlsx',
      }),
    ).toBe('other');
  });

  it('con el tipo genérico decide la extensión', () => {
    expect(filePreviewKind({ mimeType: 'application/octet-stream', fileName: 'ticket.jpeg' })).toBe('image');
    expect(filePreviewKind({ mimeType: '', fileName: 'F-1001.PDF' })).toBe('pdf');
    expect(filePreviewKind({ mimeType: null, fileName: 'IMG_0001.heic' })).toBe('other');
    expect(filePreviewKind({ mimeType: 'application/octet-stream', fileName: 'sin-extension' })).toBe('other');
  });

  it('un tipo declarado manda sobre la extensión', () => {
    // Un XML que alguien nombró .jpg no se intenta pintar como imagen.
    expect(filePreviewKind({ mimeType: 'application/xml', fileName: 'factura.jpg' })).toBe('other');
  });
});

describe('fileTypeLabel', () => {
  it('usa la extensión cuando es corta', () => {
    expect(fileTypeLabel({ mimeType: 'application/pdf', fileName: 'F-1001.pdf' })).toBe('PDF');
    expect(fileTypeLabel({ mimeType: 'text/xml', fileName: 'F-1001.xml' })).toBe('XML');
    expect(fileTypeLabel({ mimeType: 'image/heic', fileName: 'IMG_0001.HEIC' })).toBe('HEIC');
  });

  it('sin extensión útil se guía por el tipo', () => {
    expect(fileTypeLabel({ mimeType: 'application/pdf', fileName: 'factura' })).toBe('PDF');
    expect(fileTypeLabel({ mimeType: 'application/zip', fileName: 'comprobantes.backup' })).toBe('ZIP');
    expect(fileTypeLabel({ mimeType: 'application/octet-stream', fileName: 'algo' })).toBe('ARCHIVO');
  });
});

describe('zoom', () => {
  it('sube y baja por los pasos', () => {
    expect(zoomIn(1)).toBe(1.5);
    expect(zoomIn(1.5)).toBe(2);
    expect(zoomOut(1)).toBe(0.75);
    expect(zoomOut(3)).toBe(2);
  });

  it('desde un valor intermedio cae al paso vecino', () => {
    expect(zoomIn(1.2)).toBe(1.5);
    expect(zoomOut(1.2)).toBe(1);
  });

  it('se detiene en los topes', () => {
    expect(zoomIn(ZOOM_MAX)).toBe(ZOOM_MAX);
    expect(zoomOut(ZOOM_MIN)).toBe(ZOOM_MIN);
    expect(canZoomIn(ZOOM_MAX)).toBe(false);
    expect(canZoomOut(ZOOM_MIN)).toBe(false);
    expect(canZoomIn(1)).toBe(true);
    expect(canZoomOut(1)).toBe(true);
  });

  it('se rotula en porcentaje', () => {
    expect(zoomLabel(1)).toBe('100 %');
    expect(zoomLabel(0.75)).toBe('75 %');
    expect(zoomLabel(6)).toBe('600 %');
  });
});

describe('fileSizeLabel', () => {
  it('en KB hasta un mega y después en MB', () => {
    expect(fileSizeLabel(200)).toBe('1 KB');
    expect(fileSizeLabel(358_400)).toBe('350 KB');
    expect(fileSizeLabel(2_516_582)).toBe('2.4 MB');
  });
});

describe('displaySize con medidas con decimales', () => {
  it('ajustada no rebasa el área', () => {
    const size = displaySize({ width: 3024, height: 4032 }, { width: 913.5, height: 611.25 }, 1, 0);
    expect(size).not.toBeNull();
    expect(size!.width).toBeLessThanOrEqual(913.5);
    expect(size!.height).toBeLessThanOrEqual(611.25);
  });
});

describe('giro', () => {
  it('gira de 90 en 90 y da la vuelta', () => {
    expect(rotate(0)).toBe(90);
    expect(rotate(270)).toBe(0);
    expect(rotate(0, false)).toBe(270);
    expect(rotate(90, false)).toBe(0);
  });

  it('de lado se cruzan ancho y alto', () => {
    expect(rotatedSize({ width: 300, height: 400 }, 0)).toEqual({ width: 300, height: 400 });
    expect(rotatedSize({ width: 300, height: 400 }, 90)).toEqual({ width: 400, height: 300 });
    expect(rotatedSize({ width: 300, height: 400 }, 180)).toEqual({ width: 300, height: 400 });
    expect(rotatedSize({ width: 300, height: 400 }, 270)).toEqual({ width: 400, height: 300 });
  });
});

describe('displaySize', () => {
  const foto = { width: 3000, height: 4000 };
  const area = { width: 900, height: 600 };

  it('sin medidas todavía no pinta', () => {
    expect(displaySize(null, area, 1, 0)).toBeNull();
    expect(displaySize(foto, null, 1, 0)).toBeNull();
    expect(displaySize(foto, { width: 0, height: 600 }, 1, 0)).toBeNull();
  });

  it('ajustada cabe completa en el área', () => {
    // Manda el alto: 600 / 4000 = 0.15
    expect(displaySize(foto, area, 1, 0)).toEqual({ width: 450, height: 600 });
  });

  it('girada se ajusta con el ancho y el alto cruzados', () => {
    // De lado mide 4000 x 3000: 900 / 4000 = 0.225 y 600 / 3000 = 0.2 → 0.2
    expect(displaySize(foto, area, 1, 90)).toEqual({ width: 600, height: 800 });
  });

  it('el zoom multiplica el tamaño ajustado', () => {
    expect(displaySize(foto, area, 2, 0)).toEqual({ width: 900, height: 1200 });
    expect(displaySize(foto, area, 0.5, 0)).toEqual({ width: 225, height: 300 });
  });

  it('una imagen chica no se agranda al ajustarla', () => {
    const chica = { width: 200, height: 100 };
    expect(displaySize(chica, area, 1, 0)).toEqual({ width: 200, height: 100 });
    expect(displaySize(chica, area, 3, 0)).toEqual({ width: 600, height: 300 });
  });
});

describe('neighbors', () => {
  const lista = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

  it('da el anterior y el siguiente', () => {
    expect(neighbors(lista, 'b')).toEqual({ index: 1, previous: { id: 'a' }, next: { id: 'c' } });
  });

  it('en las orillas no hay vecino de ese lado', () => {
    expect(neighbors(lista, 'a')).toEqual({ index: 0, previous: null, next: { id: 'b' } });
    expect(neighbors(lista, 'c')).toEqual({ index: 2, previous: { id: 'b' }, next: null });
  });

  it('si el archivo no está en la lista no hay vecinos', () => {
    expect(neighbors(lista, 'z')).toEqual({ index: -1, previous: null, next: null });
    expect(neighbors(lista, null)).toEqual({ index: -1, previous: null, next: null });
  });
});
