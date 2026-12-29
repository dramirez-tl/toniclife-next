import { describe, expect, it } from 'vitest';
import type { HealthCatalogRow, HealthQuestion } from '@/types/health-catalog';
import {
  allowedGoalTags,
  catalogSheetHeaders,
  catalogSheetRows,
  detectDelimiter,
  issuesFromApi,
  parseCatalogSheet,
  parseDelimited,
  splitGoalTags,
} from './catalog-sheet';

const QUESTIONS: HealthQuestion[] = [
  {
    key: 'goals',
    number: 1,
    text: { es: '¿Qué buscas?', en: 'What are you looking for?' },
    multiple: true,
    options: [
      { value: 'energy', label: { es: 'Energía', en: 'Energy' } },
      { value: 'digestion', label: { es: 'Digestión', en: 'Digestion' } },
    ],
  },
  {
    key: 'energy_level',
    number: 2,
    text: { es: '¿Cómo andas de energía?', en: 'How is your energy?' },
    multiple: false,
    options: [{ value: 'low', label: { es: 'Baja', en: 'Low' } }],
  },
];
const ALLOWED = allowedGoalTags(QUESTIONS);

describe('parseDelimited', () => {
  it('detecta el separador por el renglón de encabezados', () => {
    expect(detectDelimiter('Clave\tRecomendar')).toBe('\t');
    expect(detectDelimiter('Clave;Recomendar;Grupo')).toBe(';');
    expect(detectDelimiter('Clave,Recomendar')).toBe(',');
    expect(detectDelimiter('Clave')).toBe(',');
  });

  it('entiende comillas, comillas dobles y saltos dentro de una celda', () => {
    const text = 'Clave,Notas\r\nA1,"Sin azúcar, con ""fibra"""\r\nA2,"dos\nlíneas"\r\n';
    expect(parseDelimited(text)).toEqual([
      ['Clave', 'Notas'],
      ['A1', 'Sin azúcar, con "fibra"'],
      ['A2', 'dos\nlíneas'],
    ]);
  });

  it('quita el BOM y acepta el último renglón sin salto final', () => {
    expect(parseDelimited('\uFEFFClave;Grupo\nA1;shake')).toEqual([
      ['Clave', 'Grupo'],
      ['A1', 'shake'],
    ]);
  });

  it('lee lo pegado desde Excel (tabuladores) con celdas vacías', () => {
    expect(parseDelimited('Clave\tRecomendar\tSabor\nA1\t\tVainilla\n')).toEqual([
      ['Clave', 'Recomendar', 'Sabor'],
      ['A1', '', 'Vainilla'],
    ]);
  });
});

describe('splitGoalTags', () => {
  it('separa por coma, punto y coma, barra o salto y quita repetidos', () => {
    expect(splitGoalTags('goals:energy, Energy_Level : low; goals:energy | goals:digestion')).toEqual([
      'goals:energy',
      'energy_level:low',
      'goals:digestion',
    ]);
    expect(splitGoalTags('  ')).toEqual([]);
  });
});

describe('parseCatalogSheet', () => {
  it('arma los renglones marcados y omite los que vienen sin marcar', () => {
    const sheet = [
      'Clave\tRecomendar\tGrupo\tNombre del grupo\tSabor\tObjetivos\tNotas\tOrden',
      'A1\tSí\tshake\tShake 24\tVainilla\tgoals:energy, energy_level:low\tSin azúcar\t10',
      'A2\tx\tshake\tShake 24\tChocolate\tgoals:energy\t\t',
      'A3\t\t\t\t\t\t\t',
      'A4\tNo\t\t\t\t\t\t',
    ].join('\n');
    const parsed = parseCatalogSheet(sheet, { allowedTags: ALLOWED });
    expect(parsed.errors).toEqual([]);
    expect(parsed.skipped).toBe(1);
    expect(parsed.lines).toEqual([2, 3, 5]);
    expect(parsed.rows).toEqual([
      {
        code: 'A1',
        recommend: true,
        publicSale: false,
        goalTags: ['goals:energy', 'energy_level:low'],
        groupKey: 'shake',
        groupName: 'Shake 24',
        variantLabel: 'Vainilla',
        aiNotes: 'Sin azúcar',
        sortOrder: 10,
      },
      {
        code: 'A2',
        recommend: true,
        publicSale: false,
        goalTags: ['goals:energy'],
        groupKey: 'shake',
        groupName: 'Shake 24',
        variantLabel: 'Chocolate',
      },
      { code: 'A4', recommend: false, publicSale: false, goalTags: [] },
    ]);
  });

  it('reconoce encabezados sin acentos, en otro orden, y avisa de los que no conoce', () => {
    const parsed = parseCatalogSheet('SABOR;clave;Precio;RECOMENDAR\nFresa;B1;120;si\n');
    expect(parsed.columns).toEqual(['variantLabel', 'code', 'recommend']);
    expect(parsed.unknownHeaders).toEqual(['Precio']);
    expect(parsed.rows).toEqual([
      { code: 'B1', recommend: true, publicSale: false, goalTags: [], variantLabel: 'Fresa' },
    ]);
  });

  it('sin columna «Recomendar», todo renglón con clave se recomienda', () => {
    const parsed = parseCatalogSheet('Clave,Grupo\nC1,te\nC2,te\n');
    expect(parsed.skipped).toBe(0);
    expect(parsed.rows.map((r) => [r.code, r.recommend])).toEqual([
      ['C1', true],
      ['C2', true],
    ]);
  });

  it('un renglón marcado solo en «Venta al público» entra sin recomendarse', () => {
    const parsed = parseCatalogSheet('Clave,Recomendar,Venta al público\nD1,,sí\n');
    expect(parsed.rows).toEqual([{ code: 'D1', recommend: false, publicSale: true, goalTags: [] }]);
  });

  it('señala cada renglón con problema, con su número de renglón de la hoja', () => {
    const sheet = [
      'Clave,Recomendar,Objetivos,Orden',
      ',sí,,',
      'E1,tal vez,,',
      'E2,sí,goals:sleep,',
      'E3,sí,,1.5',
      'E4,sí,,',
      'E4,sí,,',
    ].join('\n');
    const parsed = parseCatalogSheet(sheet, { allowedTags: ALLOWED });
    expect(parsed.errors.map((e) => [e.line, e.code])).toEqual([
      [2, ''],
      [3, 'E1'],
      [4, 'E2'],
      [5, 'E3'],
      [7, 'E4'],
    ]);
    expect(parsed.errors[2].message).toContain('goals:sleep');
    expect(parsed.errors[4].message).toContain('renglón 6');
  });

  it('sin lista de objetivos permitidos no los valida (los valida el API)', () => {
    const parsed = parseCatalogSheet('Clave,Recomendar,Objetivos\nF1,sí,goals:lo-que-sea\n');
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows[0].goalTags).toEqual(['goals:lo-que-sea']);
  });

  it('rechaza la hoja vacía, sin columna de clave o sin renglones marcados', () => {
    expect(parseCatalogSheet('  \n').errors[0].message).toBe('La lista viene vacía');
    expect(parseCatalogSheet('Producto,Grupo\nX,y\n').errors[0].message).toContain('«Clave»');
    expect(parseCatalogSheet('Clave,Recomendar\nG1,\nG2,\n').errors[0].message).toContain('marcado');
    expect(parseCatalogSheet('Clave,Recomendar\n').errors[0].message).toContain('no trae renglones');
  });

  it('respeta los topes de largo y de renglones por carga', () => {
    const long = 'n'.repeat(501);
    expect(parseCatalogSheet(`Clave,Recomendar,Notas\nH1,sí,${long}\n`).errors[0].message).toContain('500');
    const many = ['Clave'].concat(Array.from({ length: 601 }, (_, i) => `K${i}`)).join('\n');
    const parsed = parseCatalogSheet(many);
    expect(parsed.rows).toHaveLength(601);
    expect(parsed.errors[0].message).toContain('600');
  });
});

describe('issuesFromApi', () => {
  it('convierte la posición en la lista enviada al renglón de la hoja', () => {
    expect(
      issuesFromApi(
        [
          { row: 2, code: 'A2', message: 'No existe un producto con esa clave' },
          { row: 9, code: 'Z9', message: 'otro' },
        ],
        [2, 5, 6],
      ),
    ).toEqual([
      { line: 5, code: 'A2', message: 'No existe un producto con esa clave' },
      { line: 0, code: 'Z9', message: 'otro' },
    ]);
  });
});

describe('descarga del catálogo', () => {
  const row: HealthCatalogRow = {
    productId: 'p-1',
    code: 'A1',
    name: 'Shake Vainilla',
    categoryName: 'Nutrición',
    recommend: true,
    publicSale: false,
    groupKey: 'shake',
    groupName: 'Shake 24',
    variantLabel: 'Vainilla',
    goalTags: ['goals:energy', 'energy_level:low'],
    aiNotes: null,
    sortOrder: 10,
    updatedAt: null,
    onlineAudience: 'members',
    sellable: true,
    publicPrice: 500,
    distributorPrice: 350,
    currencyCode: 'MXN',
    marginPct: 30,
    stock: 12,
    hasContent: true,
    eligible: true,
  };

  it('sale con los mismos encabezados que entiende la carga', () => {
    const headers = catalogSheetHeaders();
    const cells = catalogSheetRows([row])[0];
    expect(headers).toHaveLength(cells.length);
    // Ida y vuelta: lo descargado se puede volver a cargar tal cual.
    const text = [headers, cells.map((c) => (typeof c === 'boolean' ? (c ? 'Sí' : 'No') : String(c)))]
      .map((line) => line.join('\t'))
      .join('\n');
    const parsed = parseCatalogSheet(text, { allowedTags: ALLOWED });
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toEqual([
      {
        code: 'A1',
        recommend: true,
        publicSale: false,
        goalTags: ['goals:energy', 'energy_level:low'],
        groupKey: 'shake',
        groupName: 'Shake 24',
        variantLabel: 'Vainilla',
        sortOrder: 10,
      },
    ]);
  });
});
