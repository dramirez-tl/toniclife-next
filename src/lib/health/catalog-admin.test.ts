import { describe, expect, it } from 'vitest';
import type { HealthCatalogRow, HealthQuestion } from '@/types/health-catalog';
import {
  aiErrorText,
  catalogInputFromRow,
  catalogRowState,
  catalogRowWarnings,
  catalogSummary,
  filterCatalogRows,
  formatUsd,
  goalTagLabels,
  isHealthPending,
  previewAnswers,
} from './catalog-admin';

function row(over: Partial<HealthCatalogRow> = {}): HealthCatalogRow {
  return {
    productId: 'p-1',
    code: 'A1',
    name: 'Té Verde Limón',
    categoryName: 'Tés',
    recommend: true,
    publicSale: false,
    groupKey: 'te-verde',
    groupName: 'Té Verde',
    variantLabel: 'Limón',
    goalTags: ['goals:energy'],
    aiNotes: null,
    sortOrder: 100,
    updatedAt: null,
    onlineAudience: 'members',
    sellable: true,
    publicPrice: 300,
    distributorPrice: 210,
    currencyCode: 'MXN',
    marginPct: 30,
    stock: 5,
    hasContent: true,
    eligible: true,
    ...over,
  };
}

describe('catalogRowState', () => {
  it('dice el primer motivo por el que no se recomienda', () => {
    expect(catalogRowState(row())).toBe('eligible');
    expect(catalogRowState(row({ recommend: false, publicPrice: null }))).toBe('off');
    expect(catalogRowState(row({ publicPrice: null, sellable: false }))).toBe('no_price');
    expect(catalogRowState(row({ publicPrice: 0, sellable: false }))).toBe('no_price');
    expect(catalogRowState(row({ sellable: false }))).toBe('not_sellable');
    expect(catalogRowState(row({ stock: 0 }))).toBe('no_stock');
  });

  it('un país que no exige existencias (stock null) no lo frena', () => {
    expect(catalogRowState(row({ stock: null }))).toBe('eligible');
  });
});

describe('catalogRowWarnings', () => {
  it('avisa de la ficha y de los objetivos que faltan', () => {
    expect(catalogRowWarnings(row())).toEqual([]);
    expect(catalogRowWarnings(row({ hasContent: false, goalTags: [] }))).toEqual(['no_content', 'no_tags']);
  });
});

describe('catalogSummary', () => {
  it('cuenta los grupos distintos que hoy se pueden recomendar', () => {
    const rows = [
      row(),
      row({ productId: 'p-2', code: 'A2', variantLabel: 'Menta' }),
      row({ productId: 'p-3', code: 'B1', groupKey: 'shake' }),
      row({ productId: 'p-4', code: 'C1', groupKey: 'fibra', eligible: false }),
    ];
    expect(catalogSummary(rows)).toEqual({ products: 4, eligible: 3, eligibleGroups: 2 });
    expect(catalogSummary([])).toEqual({ products: 0, eligible: 0, eligibleGroups: 0 });
  });
});

describe('filterCatalogRows', () => {
  const rows = [row(), row({ productId: 'p-2', code: 'B7', name: 'Fibra Natural', groupKey: 'fibra', groupName: null, variantLabel: null })];

  it('busca sin acentos ni mayúsculas en clave, nombre, grupo y sabor', () => {
    expect(filterCatalogRows(rows, 'te verde').map((r) => r.code)).toEqual(['A1']);
    expect(filterCatalogRows(rows, 'LIMON').map((r) => r.code)).toEqual(['A1']);
    expect(filterCatalogRows(rows, 'b7').map((r) => r.code)).toEqual(['B7']);
    expect(filterCatalogRows(rows, '  ')).toHaveLength(2);
    expect(filterCatalogRows(rows, 'zapato')).toEqual([]);
  });
});

describe('objetivos y perfil de prueba', () => {
  const questions: HealthQuestion[] = [
    {
      key: 'goals',
      number: 1,
      text: { es: '¿Qué buscas?', en: 'Goals' },
      multiple: true,
      options: [{ value: 'energy', label: { es: 'Más energía', en: 'More energy' } }],
    },
  ];

  it('lee un objetivo con el número de su pregunta', () => {
    expect(goalTagLabels(questions).get('goals:energy')).toBe('1. Más energía');
  });

  it('manda solo las preguntas contestadas', () => {
    expect(previewAnswers({ goals: ['energy'], digestion: [], diet: ['poor'] })).toEqual([
      { questionKey: 'goals', values: ['energy'] },
      { questionKey: 'diet', values: ['poor'] },
    ]);
  });

  it('al editar se manda el renglón completo (el API lo reemplaza)', () => {
    expect(catalogInputFromRow(row({ groupName: null, aiNotes: null }))).toEqual({
      recommend: true,
      publicSale: false,
      groupKey: 'te-verde',
      groupName: '',
      variantLabel: 'Limón',
      goalTags: ['goals:energy'],
      aiNotes: '',
      sortOrder: 100,
    });
  });
});

describe('avisos del API', () => {
  it('reconoce la migración pendiente solo por 503 + HEALTH_PENDING', () => {
    expect(isHealthPending({ response: { status: 503, data: { code: 'HEALTH_PENDING' } } })).toBe(true);
    expect(isHealthPending({ response: { status: 503, data: {} } })).toBe(false);
    expect(isHealthPending({ response: { status: 500, data: { code: 'HEALTH_PENDING' } } })).toBe(false);
    expect(isHealthPending(new Error('red'))).toBe(false);
    expect(isHealthPending(null)).toBe(false);
  });

  it('explica por qué la IA no contestó', () => {
    expect(aiErrorText(null)).toBeNull();
    expect(aiErrorText('daily_budget')).toContain('tope de gasto');
    expect(aiErrorText('algo_nuevo')).toContain('algo_nuevo');
  });

  it('muestra los costos chicos con cuatro decimales', () => {
    expect(formatUsd(0.0123)).toBe('$0.0123 USD');
    expect(formatUsd(2.5)).toBe('$2.50 USD');
    expect(formatUsd(0)).toBe('$0.00 USD');
    expect(formatUsd(null)).toBe('—');
  });
});
