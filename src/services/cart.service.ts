// cart.service.ts - Service for e-commerce cart and checkout API
// Ref: TONIC_LIFE_2.0_MASTER.md - Sección 5.4 E-commerce

import api from '@/lib/api';
import { normalizeSavedAddresses } from '@/lib/checkout/shipping-address';
import { addWithStoreCountry, createCountrySupportMemo } from '@/lib/storefront/cart-country';
import { GUEST_SESSION_KEY, newGuestSessionId } from '@/lib/storefront/cart-merge';
import type {
  Cart,
  CartSummary,
  AddCartItemInput,
  UpdateCartItemInput,
  ApplyCouponInput,
  CouponValidationResult,
  GuestCheckoutInput,
  AuthenticatedCheckoutInput,
  CheckoutResponse,
  CheckoutBeneficiary,
  CheckoutSummary,
  SavedAddress,
  ShippingMethod,
  PickupBranch,
  PickupZoneResult,
} from '@/types/cart';

// Helper to get/create session ID for guest carts
const getSessionId = (): string => {
  if (typeof window === 'undefined') return '';

  let sessionId = localStorage.getItem('cart_session_id');
  if (!sessionId) {
    // Solo para un invitado NUEVO: un identificador ya guardado se conserva tal cual.
    sessionId = newGuestSessionId();
    localStorage.setItem('cart_session_id', sessionId);
  }
  return sessionId;
};

// Un API previo a C2 rechaza `country` (400 del validador): se recuerda 5 min para no
// pagar ese 400 en cada alta, y caduca solo para empezar a mandarlo tras el despliegue.
const countrySupport = createCountrySupportMemo(5 * 60 * 1000);

class CartService {
  // ================================
  // CART ENDPOINTS
  // ================================

  async getCart(): Promise<Cart> {
    const sessionId = getSessionId();
    const response = await api.get<Cart>('/cart', {
      headers: { 'x-session-id': sessionId },
    });
    return response.data;
  }

  async getCartSummary(): Promise<CartSummary> {
    const sessionId = getSessionId();
    const response = await api.get<CartSummary>('/cart/summary', {
      headers: { 'x-session-id': sessionId },
    });
    return response.data;
  }

  // ================================
  // CART ITEMS
  // ================================

  /**
   * `data.country` (ISO2, C2) = país de la TIENDA elegida; el API lo persiste en el
   * carrito. Contra un API que aún no lo conoce se reintenta UNA vez sin él (la petición
   * de siempre). Sin `country` la petición es idéntica a la de antes.
   */
  async addItem(data: AddCartItemInput): Promise<Cart> {
    const sessionId = getSessionId();
    const { result } = await addWithStoreCountry(
      data,
      async (body) => {
        const response = await api.post<Cart>('/cart/items', body, {
          headers: { 'x-session-id': sessionId },
        });
        return response.data;
      },
      countrySupport,
    );
    return result;
  }

  /**
   * C2, "Vaciar y cambiar": `PUT /cart/country { country, clearItems: true }` vacía el carrito y
   * le fija el país de la tienda en UNA transacción del API.
   */
  async switchCountry(country: string): Promise<Cart> {
    const sessionId = getSessionId();
    const response = await api.put<Cart>(
      '/cart/country',
      { country, clearItems: true },
      { headers: { 'x-session-id': sessionId } },
    );
    return response.data;
  }

  async updateItem(itemId: string, data: UpdateCartItemInput): Promise<Cart> {
    const sessionId = getSessionId();
    const response = await api.patch<Cart>(`/cart/items/${itemId}`, data, {
      headers: { 'x-session-id': sessionId },
    });
    return response.data;
  }

  async removeItem(itemId: string): Promise<Cart> {
    const sessionId = getSessionId();
    const response = await api.delete<Cart>(`/cart/items/${itemId}`, {
      headers: { 'x-session-id': sessionId },
    });
    return response.data;
  }

  async clearCart(): Promise<Cart> {
    const sessionId = getSessionId();
    const response = await api.delete<Cart>('/cart/items', {
      headers: { 'x-session-id': sessionId },
    });
    return response.data;
  }

  // ================================
  // COUPONS
  // ================================

  // TODO: Endpoint no implementado en backend
  async applyCoupon(data: ApplyCouponInput): Promise<Cart> {
    const sessionId = getSessionId();
    const response = await api.post<Cart>('/cart/coupon', data, {
      headers: { 'x-session-id': sessionId },
    });
    return response.data;
  }

  // TODO: Endpoint no implementado en backend
  async removeCoupon(): Promise<Cart> {
    const sessionId = getSessionId();
    const response = await api.delete<Cart>('/cart/coupon', {
      headers: { 'x-session-id': sessionId },
    });
    return response.data;
  }

  // TODO: Endpoint no implementado en backend
  async validateCoupon(data: ApplyCouponInput): Promise<CouponValidationResult> {
    const sessionId = getSessionId();
    const response = await api.post<CouponValidationResult>('/cart/coupon/validate', data, {
      headers: { 'x-session-id': sessionId },
    });
    return response.data;
  }

  // ================================
  // CART MERGE
  // ================================

  /**
   * C3: mezcla el carrito de invitado (`x-session-id`) en el del cliente con sesión (JWT).
   * SIN cuerpo: el `ValidationPipe` del API rechaza propiedades que no conoce. La
   * respuesta se lee con `normalizeMergeResponse` (no se supone una sola forma).
   */
  async mergeGuestCart(guestSessionId: string): Promise<unknown> {
    const response = await api.post<unknown>('/cart/merge', undefined, {
      headers: { 'x-session-id': guestSessionId },
    });
    return response.data;
  }

  // ================================
  // CHECKOUT
  // ================================

  async getCheckoutSummary(
    shippingMethod?: ShippingMethod,
    postalCode?: string,
    countryId?: string,
    state?: string,
    /** Sucursal elegida para recoger: el API suma el impuesto de esa sucursal (Estados Unidos). */
    pickupBranchId?: string,
  ): Promise<CheckoutSummary> {
    const sessionId = getSessionId();
    const params = new URLSearchParams();
    if (shippingMethod) params.append('shippingMethod', shippingMethod);
    if (postalCode) params.append('postalCode', postalCode);
    if (countryId) params.append('countryId', countryId);
    if (state) params.append('state', state);
    if (pickupBranchId) params.append('pickupBranchId', pickupBranchId);

    const response = await api.get<CheckoutSummary>(`/checkout/summary?${params.toString()}`, {
      headers: { 'x-session-id': sessionId },
    });
    return response.data;
  }

  async guestCheckout(data: GuestCheckoutInput): Promise<CheckoutResponse> {
    const sessionId = getSessionId();
    const response = await api.post<CheckoutResponse>('/checkout/guest', {
      ...data,
      sessionId: sessionId,
    });

    // Clear session ID after successful checkout
    if (response.data.success) {
      localStorage.removeItem('cart_session_id');
    }

    return response.data;
  }

  async authenticatedCheckout(data: AuthenticatedCheckoutInput): Promise<CheckoutResponse> {
    const response = await api.post<CheckoutResponse>('/checkout/authenticated', data);
    return response.data;
  }

  /**
   * Comprar para otro distribuidor: a quién corresponde ese número y si se le puede
   * registrar esta compra. Solo devuelve número y nombre; si no se puede, el API responde
   * 422 con el motivo (CHK_BENEFICIARY_NOT_ELIGIBLE / CHK_BUY_FOR_OTHER_UNAVAILABLE).
   */
  async lookupBeneficiary(customerNumber: string, countryId?: string): Promise<CheckoutBeneficiary> {
    const response = await api.get<CheckoutBeneficiary>(
      `/checkout/beneficiary/${encodeURIComponent(customerNumber)}`,
      countryId ? { params: { countryId } } : undefined,
    );
    return response.data;
  }

  /** Direcciones de envío guardadas del comprador: la predeterminada y las más recientes primero. */
  async getCustomerAddresses(): Promise<SavedAddress[]> {
    const response = await api.get<unknown>('/checkout/addresses');
    return normalizeSavedAddresses(response.data);
  }

  /** Quita (baja lógica) una dirección guardada del comprador. */
  async deleteCustomerAddress(addressId: string): Promise<void> {
    await api.delete(`/checkout/addresses/${encodeURIComponent(addressId)}`);
  }

  /**
   * Sucursales para recoger. Sin `countryId` el API responde como siempre: todas las de
   * recolección, de cualquier país (carrito compartido y confirmación del pedido). Con el
   * país de la tienda (checkout) ofrece solo las de la zona de precios del comprador y, si
   * tiene carrito, dice en cuáles hay existencias para todo el pedido (`availability`).
   */
  async getPickupBranches(countryId?: string): Promise<PickupBranch[]> {
    // Compra sin cuenta: el API calcula las existencias con el carrito de la sesión de
    // invitado (`x-session-id`); con una cuenta en sesión lo ignora. Solo se manda si este
    // navegador YA tiene esa sesión: consultar sucursales no crea un carrito.
    const sessionId = this.peekGuestSessionId();
    const response = await api.get<PickupBranch[]>('/checkout/pickup-branches', {
      ...(countryId ? { params: { countryId } } : {}),
      ...(sessionId ? { headers: { 'x-session-id': sessionId } } : {}),
    });
    return response.data;
  }

  /**
   * Cotiza el carrito según dónde se recibe el pedido: "para recoger pagas la lista de la
   * zona donde recoges, igual que en su caja". Con una sucursal de OTRA zona de precios el
   * carrito se re-cotiza con esa lista; con `null` (envío a domicilio) o una sucursal de la
   * zona propia, vuelve a su lista de siempre. Regresa el total de antes y el de ahora.
   */
  async setPickupZone(countryId: string | undefined, pickupBranchId: string | null): Promise<PickupZoneResult> {
    const response = await api.put<PickupZoneResult>('/checkout/pickup-zone', { countryId, pickupBranchId });
    return response.data;
  }

  // ================================
  // UTILITIES
  // ================================

  formatCurrency(amount: string | number): string {
    const num = typeof amount === 'string' ? parseFloat(amount) : amount;
    return new Intl.NumberFormat('es-MX', {
      style: 'currency',
      currency: 'MXN',
    }).format(num);
  }

  getPaymentMethodLabel(method: string): string {
    const labels: Record<string, string> = {
      stripe: 'Tarjeta de Crédito/Débito',
      paypal: 'PayPal',
      mercadopago: 'Mercado Pago',
      cash: 'Efectivo',
      transfer: 'Transferencia',
    };
    return labels[method] || method;
  }

  getShippingMethodLabel(method: string): string {
    const labels: Record<string, string> = {
      standard: 'Envío Estándar',
      express: 'Envío Express',
      pickup: 'Recoger en Tienda',
      free: 'Envío Gratis',
    };
    return labels[method] || method;
  }

  /** `x-session-id` de invitado que YA existe en este navegador; nunca crea uno (`null` = no hubo carrito de invitado). */
  peekGuestSessionId(): string | null {
    if (typeof window === 'undefined') return null;
    try {
      return localStorage.getItem(GUEST_SESSION_KEY) || null;
    } catch {
      return null;
    }
  }
}

export const cartService = new CartService();
export default cartService;
