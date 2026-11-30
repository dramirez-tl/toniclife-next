import { describe, expect, it } from 'vitest';
import {
  BRANCH_KIND_OPTIONS,
  branchKindHint,
  branchKindOf,
  branchKindParam,
  branchKindSuffix,
  groupBranchesByKind,
  parseBranchKindFilter,
} from './branch-kind';

describe('filtro CEDIS / CEDEAS de los reportes', () => {
  it('ofrece Todas, CEDIS y CEDEAS, en ese orden', () => {
    expect(BRANCH_KIND_OPTIONS.map((o) => [o.value, o.label])).toEqual([
      ['all', 'Todas'],
      ['cedis', 'CEDIS'],
      ['cedea', 'CEDEAS'],
    ]);
  });

  it('al API solo viaja el tipo elegido; con todas no viaja nada', () => {
    expect(branchKindParam('all')).toBeUndefined();
    expect(branchKindParam(undefined)).toBeUndefined();
    expect(branchKindParam(null)).toBeUndefined();
    expect(branchKindParam('cedis')).toBe('cedis');
    expect(branchKindParam('cedea')).toBe('cedea');
  });

  it('el nombre del archivo lleva el tipo, igual que el API', () => {
    expect(branchKindSuffix('all')).toBe('');
    expect(branchKindSuffix(undefined)).toBe('');
    expect(branchKindSuffix('cedis')).toBe('_CEDIS');
    expect(branchKindSuffix('cedea')).toBe('_CEDEAS');
  });

  it('lee el filtro de un texto; lo que no conoce es "todas"', () => {
    expect(parseBranchKindFilter(' CEDEA ')).toBe('cedea');
    expect(parseBranchKindFilter('cedis')).toBe('cedis');
    expect(parseBranchKindFilter('cedeas')).toBe('all');
    expect(parseBranchKindFilter('')).toBe('all');
    expect(parseBranchKindFilter(null)).toBe('all');
  });

  it('la ayuda dice qué se está viendo', () => {
    expect(branchKindHint('all')).toContain('depositan día con día');
    expect(branchKindHint('cedis')).toContain('sin CEDEAS');
    expect(branchKindHint('cedea')).toContain('no llega al momento');
  });
});

describe('bloques por tipo de sucursal', () => {
  const branches = [
    { name: 'Teziutlán', isCedea: true, total: 300 },
    { name: 'Zacatelco', isCedea: false, total: 200 },
    { name: 'Tulsa', branchKind: 'cedea', total: 100 },
    { name: 'Call Center', total: 50 },
  ];

  it('CEDEA es la sucursal marcada; sin dato es CEDIS', () => {
    expect(branches.map(branchKindOf)).toEqual(['cedea', 'cedis', 'cedea', 'cedis']);
    expect(branchKindOf({ isCedea: null })).toBe('cedis');
  });

  it('primero CEDIS y luego CEDEAS, conservando el orden dentro de cada bloque', () => {
    const groups = groupBranchesByKind(branches);
    expect(groups.map((g) => [g.kind, g.label, g.branches.map((b) => b.name)])).toEqual([
      ['cedis', 'CEDIS', ['Zacatelco', 'Call Center']],
      ['cedea', 'CEDEAS', ['Teziutlán', 'Tulsa']],
    ]);
    expect(groups[0].description).toContain('día con día');
    expect(groups[1].description).toContain('no llega al momento');
  });

  it('un tipo sin sucursales no lleva bloque', () => {
    expect(groupBranchesByKind([branches[0]]).map((g) => g.kind)).toEqual(['cedea']);
    expect(groupBranchesByKind([])).toEqual([]);
  });
});
