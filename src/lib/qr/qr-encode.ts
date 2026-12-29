// lib/qr/qr-encode.ts — Código QR generado en la propia página, sin servicios externos.
//
// Antes el QR del distribuidor se pedía a un servicio de terceros con la liga (y su número)
// en la dirección. Aquí se calcula en el navegador: modo byte (UTF-8), corrección de errores
// nivel M, versiones 1 a 10 (hasta 213 bytes, de sobra para una liga). Sigue la norma
// ISO/IEC 18004; la prueba (qr-encode.test.ts) compara la matriz contra códigos de referencia.

/** Matriz cuadrada: true = módulo oscuro. `matrix[fila][columna]`. */
export type QrMatrix = boolean[][];

interface VersionSpec {
  /** Códigos totales (datos + corrección). */
  total: number;
  /** Códigos de corrección por bloque (nivel M). */
  eccPerBlock: number;
  /** Bloques (nivel M). */
  blocks: number;
  /** Centros de los patrones de alineación. */
  align: number[];
}

// Nivel M, versiones 1..10 (índice 0 sin uso).
const VERSIONS: (VersionSpec | null)[] = [
  null,
  { total: 26, eccPerBlock: 10, blocks: 1, align: [] },
  { total: 44, eccPerBlock: 16, blocks: 1, align: [6, 18] },
  { total: 70, eccPerBlock: 26, blocks: 1, align: [6, 22] },
  { total: 100, eccPerBlock: 18, blocks: 2, align: [6, 26] },
  { total: 134, eccPerBlock: 24, blocks: 2, align: [6, 30] },
  { total: 172, eccPerBlock: 16, blocks: 4, align: [6, 34] },
  { total: 196, eccPerBlock: 18, blocks: 4, align: [6, 22, 38] },
  { total: 242, eccPerBlock: 22, blocks: 4, align: [6, 24, 42] },
  { total: 292, eccPerBlock: 22, blocks: 5, align: [6, 26, 46] },
  { total: 346, eccPerBlock: 26, blocks: 5, align: [6, 28, 50] },
];

export const QR_MAX_VERSION = 10;
/** Bits de formato del nivel M. */
const FORMAT_BITS_M = 0;

function spec(version: number): VersionSpec {
  const s = VERSIONS[version];
  if (!s) throw new RangeError(`Versión de QR fuera de rango: ${version}`);
  return s;
}

function dataCodewords(version: number): number {
  const s = spec(version);
  return s.total - s.eccPerBlock * s.blocks;
}

/** Bytes de texto que caben en esa versión (modo byte, nivel M). */
export function qrByteCapacity(version: number): number {
  const countBits = version >= 10 ? 16 : 8;
  return Math.floor((dataCodewords(version) * 8 - 4 - countBits) / 8);
}

// ── Campo de Galois GF(256), polinomio 0x11D ───────────────────────────────
function gfMul(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z & 0xff;
}

function rsDivisor(degree: number): number[] {
  const result = new Array<number>(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      result[j] = gfMul(result[j], root);
      if (j + 1 < degree) result[j] ^= result[j + 1];
    }
    root = gfMul(root, 0x02);
  }
  return result;
}

function rsRemainder(data: number[], divisor: number[]): number[] {
  const result = new Array<number>(divisor.length).fill(0);
  for (const byte of data) {
    const factor = byte ^ (result.shift() as number);
    result.push(0);
    for (let i = 0; i < divisor.length; i++) result[i] ^= gfMul(divisor[i], factor);
  }
  return result;
}

// ── Datos ──────────────────────────────────────────────────────────────────
function utf8Bytes(text: string): number[] {
  return Array.from(new TextEncoder().encode(text));
}

/** La versión más chica (1..10) donde cabe el texto, o null si no cabe. */
export function qrVersionFor(byteLength: number): number | null {
  for (let v = 1; v <= QR_MAX_VERSION; v++) {
    if (byteLength <= qrByteCapacity(v)) return v;
  }
  return null;
}

function buildDataCodewords(bytes: number[], version: number): number[] {
  const capacityBits = dataCodewords(version) * 8;
  const bits: number[] = [];
  const push = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(0b0100, 4); // modo byte
  push(bytes.length, version >= 10 ? 16 : 8);
  for (const b of bytes) push(b, 8);
  push(0, Math.min(4, capacityBits - bits.length)); // terminador
  push(0, (8 - (bits.length % 8)) % 8); // a byte completo
  for (let pad = 0xec; bits.length < capacityBits; pad ^= 0xec ^ 0x11) push(pad, 8);

  const out: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    out.push(byte);
  }
  return out;
}

function addEccAndInterleave(data: number[], version: number): number[] {
  const { total, eccPerBlock, blocks: numBlocks } = spec(version);
  const numShortBlocks = numBlocks - (total % numBlocks);
  const shortBlockLen = Math.floor(total / numBlocks);
  const divisor = rsDivisor(eccPerBlock);

  const blocks: number[][] = [];
  let k = 0;
  for (let i = 0; i < numBlocks; i++) {
    const dat = data.slice(k, k + shortBlockLen - eccPerBlock + (i < numShortBlocks ? 0 : 1));
    k += dat.length;
    const ecc = rsRemainder(dat, divisor);
    if (i < numShortBlocks) dat.push(0); // hueco de los bloques cortos
    blocks.push(dat.concat(ecc));
  }

  const result: number[] = [];
  for (let i = 0; i < blocks[0].length; i++) {
    blocks.forEach((block, j) => {
      if (i !== shortBlockLen - eccPerBlock || j >= numShortBlocks) result.push(block[i]);
    });
  }
  return result;
}

// ── Matriz ─────────────────────────────────────────────────────────────────
class Grid {
  readonly size: number;
  readonly modules: boolean[][];
  readonly isFunction: boolean[][];

  constructor(readonly version: number) {
    this.size = version * 4 + 17;
    this.modules = Array.from({ length: this.size }, () => new Array<boolean>(this.size).fill(false));
    this.isFunction = Array.from({ length: this.size }, () => new Array<boolean>(this.size).fill(false));
  }

  private setFunction(x: number, y: number, dark: boolean): void {
    this.modules[y][x] = dark;
    this.isFunction[y][x] = true;
  }

  drawFunctionPatterns(): void {
    const size = this.size;
    for (let i = 0; i < size; i++) {
      this.setFunction(6, i, i % 2 === 0);
      this.setFunction(i, 6, i % 2 === 0);
    }
    this.drawFinder(3, 3);
    this.drawFinder(size - 4, 3);
    this.drawFinder(3, size - 4);

    const align = spec(this.version).align;
    const n = align.length;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const onFinder = (i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0);
        if (!onFinder) this.drawAlignment(align[i], align[j]);
      }
    }
    this.drawFormatBits(0); // se reserva el lugar; el valor real va al elegir la máscara
    this.drawVersion();
  }

  private drawFinder(cx: number, cy: number): void {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        const x = cx + dx;
        const y = cy + dy;
        if (x >= 0 && x < this.size && y >= 0 && y < this.size) {
          this.setFunction(x, y, dist !== 2 && dist !== 4);
        }
      }
    }
  }

  private drawAlignment(cx: number, cy: number): void {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        this.setFunction(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }
  }

  drawFormatBits(mask: number): void {
    const data = (FORMAT_BITS_M << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;
    const bit = (i: number) => ((bits >>> i) & 1) !== 0;
    const size = this.size;

    for (let i = 0; i <= 5; i++) this.setFunction(8, i, bit(i));
    this.setFunction(8, 7, bit(6));
    this.setFunction(8, 8, bit(7));
    this.setFunction(7, 8, bit(8));
    for (let i = 9; i < 15; i++) this.setFunction(14 - i, 8, bit(i));

    for (let i = 0; i < 8; i++) this.setFunction(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) this.setFunction(8, size - 15 + i, bit(i));
    this.setFunction(8, size - 8, true); // módulo siempre oscuro
  }

  private drawVersion(): void {
    if (this.version < 7) return;
    let rem = this.version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = (this.version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) !== 0;
      const a = this.size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      this.setFunction(a, b, dark);
      this.setFunction(b, a, dark);
    }
  }

  drawCodewords(codewords: number[]): void {
    const size = this.size;
    const totalBits = codewords.length * 8;
    let i = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          const upward = ((right + 1) & 2) === 0;
          const y = upward ? size - 1 - vert : vert;
          if (!this.isFunction[y][x] && i < totalBits) {
            this.modules[y][x] = ((codewords[i >>> 3] >>> (7 - (i & 7))) & 1) !== 0;
            i++;
          }
        }
      }
    }
  }

  applyMask(mask: number): void {
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        if (this.isFunction[y][x]) continue;
        let invert: boolean;
        switch (mask) {
          case 0: invert = (x + y) % 2 === 0; break;
          case 1: invert = y % 2 === 0; break;
          case 2: invert = x % 3 === 0; break;
          case 3: invert = (x + y) % 3 === 0; break;
          case 4: invert = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break;
          case 5: invert = ((x * y) % 2) + ((x * y) % 3) === 0; break;
          case 6: invert = (((x * y) % 2) + ((x * y) % 3)) % 2 === 0; break;
          case 7: invert = (((x + y) % 2) + ((x * y) % 3)) % 2 === 0; break;
          default: throw new RangeError(`Máscara de QR fuera de rango: ${mask}`);
        }
        if (invert) this.modules[y][x] = !this.modules[y][x];
      }
    }
  }

  /** Penalización de la norma: menos es mejor (más fácil de leer). */
  penalty(): number {
    const size = this.size;
    const m = this.modules;
    let result = 0;

    const addHistory = (run: number, history: number[]) => {
      if (history[0] === 0) run += size;
      history.pop();
      history.unshift(run);
    };
    const countPatterns = (h: number[]): number => {
      const n = h[1];
      const core = n > 0 && h[2] === n && h[3] === n * 3 && h[4] === n && h[5] === n;
      return (core && h[0] >= n * 4 && h[6] >= n ? 1 : 0) + (core && h[6] >= n * 4 && h[0] >= n ? 1 : 0);
    };
    const terminate = (color: boolean, run: number, history: number[]): number => {
      if (color) {
        addHistory(run, history);
        run = 0;
      }
      addHistory(run + size, history);
      return countPatterns(history);
    };
    const scanLine = (get: (i: number) => boolean) => {
      let color = false;
      let run = 0;
      const history = [0, 0, 0, 0, 0, 0, 0];
      for (let i = 0; i < size; i++) {
        if (get(i) === color) {
          run++;
          if (run === 5) result += 3;
          else if (run > 5) result++;
        } else {
          addHistory(run, history);
          if (!color) result += countPatterns(history) * 40;
          color = get(i);
          run = 1;
        }
      }
      result += terminate(color, run, history) * 40;
    };

    for (let y = 0; y < size; y++) scanLine((x) => m[y][x]);
    for (let x = 0; x < size; x++) scanLine((y) => m[y][x]);

    for (let y = 0; y < size - 1; y++) {
      for (let x = 0; x < size - 1; x++) {
        const c = m[y][x];
        if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) result += 3;
      }
    }

    let dark = 0;
    for (const row of m) for (const cell of row) if (cell) dark++;
    const total = size * size;
    result += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
    return result;
  }
}

export interface QrOptions {
  /** Forzar una máscara (0..7). Sin ella se elige la de menor penalización. */
  mask?: number;
  /** Versión mínima (1..10). */
  minVersion?: number;
}

export interface QrCode {
  version: number;
  mask: number;
  size: number;
  matrix: QrMatrix;
}

/** Codifica un texto (una liga) como QR. Lanza RangeError si no cabe en la versión 10. */
export function encodeQr(text: string, options: QrOptions = {}): QrCode {
  const bytes = utf8Bytes(text);
  const fit = qrVersionFor(bytes.length);
  if (fit === null) throw new RangeError('El texto es demasiado largo para el código QR');
  const version = Math.min(QR_MAX_VERSION, Math.max(fit, options.minVersion ?? 1));

  const codewords = addEccAndInterleave(buildDataCodewords(bytes, version), version);
  const grid = new Grid(version);
  grid.drawFunctionPatterns();
  grid.drawCodewords(codewords);

  let mask = options.mask ?? -1;
  if (mask < 0 || mask > 7 || !Number.isInteger(mask)) {
    let best = Infinity;
    for (let candidate = 0; candidate < 8; candidate++) {
      grid.applyMask(candidate);
      grid.drawFormatBits(candidate);
      const score = grid.penalty();
      if (score < best) {
        best = score;
        mask = candidate;
      }
      grid.applyMask(candidate); // XOR: aplicar otra vez la quita
    }
  }
  grid.applyMask(mask);
  grid.drawFormatBits(mask);

  return { version, mask, size: grid.size, matrix: grid.modules.map((row) => row.slice()) };
}

/** Margen en blanco que la norma pide alrededor del código (en módulos). */
export const QR_QUIET_ZONE = 4;

/**
 * Trazo SVG de los módulos oscuros, en unidades de módulo e incluyendo el margen. Se dibuja
 * con `viewBox="0 0 n n"` donde n = size + 2 × margen.
 */
export function qrSvgPath(matrix: QrMatrix, quietZone: number = QR_QUIET_ZONE): string {
  const parts: string[] = [];
  matrix.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (!row[x]) {
        x++;
        continue;
      }
      let end = x;
      while (end < row.length && row[end]) end++;
      parts.push(`M${x + quietZone} ${y + quietZone}h${end - x}v1h-${end - x}z`);
      x = end;
    }
  });
  return parts.join('');
}
