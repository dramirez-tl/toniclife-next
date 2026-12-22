import { configureStore } from '@reduxjs/toolkit';
import { describe, expect, it, vi } from 'vitest';
import { customersService } from '@/services/customers.service';
import type { Customer, CustomerListResponse } from '@/types/customer';
import reducer, { fetchCustomers } from './customersSlice';

vi.mock('@/services/customers.service', () => ({
  customersService: { getAll: vi.fn() },
}));

// Lista de «Distribuidores y clientes» (Sistemas, 22-dic-2026): al buscar un número mientras la
// lista completa seguía cargando, la búsqueda contestaba primero y la lista completa, que llegaba
// después, la tapaba (los totales decían 1 y la tabla mostraba a todos).
// Los datos de estas pruebas son inventados.

const page = (ids: string[], total: number): CustomerListResponse =>
  ({
    data: ids.map((id) => ({ id }) as Customer),
    total,
    page: 1,
    limit: 10,
    totalPages: Math.ceil(total / 10),
  }) as CustomerListResponse;

const start = (requestId: string, params: Record<string, unknown> = {}) =>
  fetchCustomers.pending(requestId, params as never);
const done = (requestId: string, payload: CustomerListResponse) =>
  fetchCustomers.fulfilled(payload, requestId, {} as never);
const failed = (requestId: string, message: string) =>
  fetchCustomers.rejected(null, requestId, {} as never, message);

const ALL = page(['a', 'b', 'c'], 225_000);
const ONE = page(['buscado'], 1);

describe('lista de clientes: solo cuenta la última petición', () => {
  it('la lista completa que llega tarde NO tapa el resultado de la búsqueda', () => {
    let state = reducer(undefined, start('lista-completa'));
    state = reducer(state, start('busqueda', { customerNumber: '900001' }));
    state = reducer(state, done('busqueda', ONE));
    expect(state.customers.map((c) => c.id)).toEqual(['buscado']);
    expect(state.isLoading).toBe(false);

    state = reducer(state, done('lista-completa', ALL));
    expect(state.customers.map((c) => c.id)).toEqual(['buscado']);
    expect(state.total).toBe(1);
    expect(state.isLoading).toBe(false);
  });

  it('si la anterior llega primero, la pantalla sigue cargando hasta que llega la buscada', () => {
    let state = reducer(undefined, start('lista-completa'));
    state = reducer(state, start('busqueda'));
    state = reducer(state, done('lista-completa', ALL));
    expect(state.customers).toEqual([]);
    expect(state.isLoading).toBe(true);

    state = reducer(state, done('busqueda', ONE));
    expect(state.total).toBe(1);
    expect(state.isLoading).toBe(false);
  });

  it('el error de una petición anterior tampoco se muestra', () => {
    let state = reducer(undefined, start('lista-completa'));
    state = reducer(state, start('busqueda'));
    state = reducer(state, failed('lista-completa', 'Error de conexión'));
    expect(state.error).toBeNull();
    expect(state.isLoading).toBe(true);

    state = reducer(state, done('busqueda', ONE));
    expect(state.error).toBeNull();
    expect(state.customers.map((c) => c.id)).toEqual(['buscado']);
  });

  it('una sola petición se comporta como siempre, con o sin error', () => {
    let state = reducer(undefined, start('unica'));
    expect(state.isLoading).toBe(true);
    state = reducer(state, done('unica', ALL));
    expect(state.total).toBe(225_000);
    expect(state.isLoading).toBe(false);

    state = reducer(state, start('otra'));
    state = reducer(state, failed('otra', 'Error de conexión'));
    expect(state.error).toBe('Error de conexión');
    expect(state.isLoading).toBe(false);
  });
});

describe('lo que pasaba en la pantalla, con el servidor contestando en desorden', () => {
  it('busca un número mientras carga la lista completa: queda el resultado de la búsqueda', async () => {
    // Cada petición se contesta cuando la prueba lo decide, como un servidor lento y uno rápido.
    const answers: Array<(response: CustomerListResponse) => void> = [];
    vi.mocked(customersService.getAll).mockImplementation(
      () => new Promise<CustomerListResponse>((resolve) => answers.push(resolve)),
    );
    const store = configureStore({ reducer: { customers: reducer } });

    const full = store.dispatch(fetchCustomers({ page: 1, limit: 10 }));
    const search = store.dispatch(
      fetchCustomers({ page: 1, limit: 10, customerNumber: '900001' }),
    );
    answers[1](ONE); // la búsqueda contesta en un instante…
    await search;
    answers[0](ALL); // …y la lista completa, segundos después.
    await full;

    const { customers, total, isLoading } = store.getState().customers;
    expect(customers.map((c) => c.id)).toEqual(['buscado']);
    expect(total).toBe(1);
    expect(isLoading).toBe(false);
  });
});
