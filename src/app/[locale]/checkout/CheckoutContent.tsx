// app/checkout/CheckoutContent.tsx - Checkout client component
// Extracted from page.tsx to allow Suspense boundary for useSearchParams
'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  CheckCircleIcon,
  TruckIcon,
  CreditCardIcon,
  ShieldCheckIcon,
  ArrowLeftIcon,
  UserIcon,
  BuildingStorefrontIcon,
  IdentificationIcon,
} from '@heroicons/react/24/outline';
import { Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PhoneInput } from '@/components/ui/PhoneInput';
import { Label } from '@/components/ui/label';
import { LinePersonalization } from '@/components/storefront/LinePersonalization';
import { PickupBranchPicker } from '@/components/storefront/PickupBranchPicker';
import { PickupZoneNotice } from '@/components/storefront/PickupZoneNotice';
import { usePickupZoneSync } from '@/hooks/usePickupZoneSync';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { BuyForOtherBox } from '@/components/checkout/BuyForOtherBox';
import { RetailSponsorBox } from '@/components/checkout/RetailSponsorBox';
import { CheckoutSignInGate } from '@/components/checkout/CheckoutSignInGate';
import { PaymentMethodPicker } from '@/components/checkout/PaymentMethodPicker';
import { SavedAddressPicker, SavedAddressPickerSkeleton } from '@/components/checkout/SavedAddressPicker';
import { ShippingAddressForm, addressFieldId, useAddressFormTexts } from '@/components/checkout/ShippingAddressForm';
import {
  useCart,
  useCartGiftsOnOpen,
  useCartMergeStatus,
  useCheckoutSummary,
  useCompleteCartGifts,
  useGuestCheckout,
  useAuthenticatedCheckout,
  useCustomerAddresses,
  useDeleteCustomerAddress,
  usePickupBranches,
} from '@/hooks/useCart';
import { getReferralCode } from '@/hooks/useReferralCode';
import { pilotKeys, usePilotPublicState } from '@/hooks/usePilot';
import { useRetailConfig } from '@/hooks/useRetail';
import { formatCurrency } from '@/lib/currency';
import { useStoreCountry } from '@/hooks/useStoreCountry';
import { useActiveCountries } from '@/hooks/useConfig';
import { useStates } from '@/hooks/useStates';
import { buyerDistributorNumber, fillContactFromBuyer } from '@/lib/checkout/buyer';
import {
  beneficiaryErrorKey,
  beneficiaryLabel,
  beneficiaryPayload,
  canBuyForOther,
  isBeneficiaryRejection,
} from '@/lib/checkout/buy-for-other';
import { standardShippingInfo } from '@/lib/checkout/shipping-method';
import { isDeliveryBlocked, isHomeDeliveryUnavailable, shouldWaitForStoreCountry, storeCountryName } from '@/lib/checkout/delivery-gates';
import { oxxoOption, readOxxoConfig } from '@/lib/checkout/payment-options';
import {
  boundSponsorName,
  initialSponsorDraft,
  isPublicBuyer,
  retailSponsorFields,
  shouldAskSponsor,
  type RetailSponsorDraft,
} from '@/lib/checkout/retail-sponsor';
import { forgetHealthPurchase, recallHealthPurchase } from '@/lib/health/purchase';
import { recallSponsor } from '@/lib/health/sponsor';
import {
  findPickupBranch,
  isPickupBranchSelectable,
  isPickupCheckoutRejection,
  noPickupBranchAvailable,
  pickupAddressLine,
  pickupCartSignature,
  pickupPlace,
  pickupSelectionProblem,
} from '@/lib/checkout/pickup-branches';
import {
  INITIAL_SHIPPING_ADDRESS_STATE,
  activeAddressDraft,
  addressFormMode,
  buildCheckoutAddress,
  buildShippingAddressPayload,
  chooseAddress,
  clearDraftStates,
  draftAddressParts,
  editAddressDraft,
  formatAddressLine,
  pinAddressChoice,
  rejectSavedAddress,
  resolveAddressChoice,
  sameAddressChoice,
  savedAddressOptions,
  shippingAreaOf,
  stateSelectOptions,
  stateValueIsCode,
  validateAddressDraft,
  type AddressDraftError,
  type SavedAddressContext,
  type ShippingAddressState,
  type ShippingRecipient,
} from '@/lib/checkout/shipping-address';
import { cartDisplayCurrency } from '@/lib/storefront/cart-country';
import { cartMayStillFill } from '@/lib/storefront/cart-merge-status';
import { cartKeys } from '@/lib/storefront/cart-query-keys';
import { cartSummaryMismatch } from '@/lib/storefront/cart-sync';
import { reportCheckoutCountryMismatch } from '@/lib/storefront/cart-country-dialog-store';
import { catalogErrorCode, catalogErrorMessage, catalogErrorStatus } from '@/lib/storefront/errors';
import { useAppSelector } from '@/store/hooks';
import { selectIsInitialized, selectUser } from '@/store/slices/authSlice';
import {
  PaymentMethod,
  ShippingMethod,
  type InvoiceData,
  type GuestCheckoutInput,
  type AuthenticatedCheckoutInput,
  type CheckoutBeneficiary,
  type CheckoutResponse,
  type SavedAddress,
} from '@/types/cart';

function CheckoutProductImage({ src, name }: { src?: string; name: string }) {
  const [error, setError] = useState(false);
  const initials = (() => {
    const words = name.split(/\s+/).filter(w => w.length > 0);
    return words.length >= 2
      ? (words[0][0] + words[1][0]).toUpperCase()
      : name.substring(0, 2).toUpperCase();
  })();

  if (src && !error) {
    return (
      <img
        src={src}
        alt={name}
        className="w-full h-full object-cover"
        onError={() => setError(true)}
      />
    );
  }

  return (
    <div className="w-full h-full bg-gradient-to-br from-[#C8DDF2]/30 to-[#3E667D]/20 flex items-center justify-center">
      <span className="text-sm font-bold text-[#3E667D]/70">{initials}</span>
    </div>
  );
}

type CheckoutStep = 'info' | 'shipping' | 'payment' | 'confirmation';

// Nombre del país que viaja en `shippingAddress.country`. Los estados ya no son listas
// fijas: salen del catálogo del API (GET /states), ver lib/checkout/shipping-address.
const COUNTRY_NAMES: Record<string, string> = {
  MX: 'México',
  US: 'United States',
  CO: 'Colombia',
  GT: 'Guatemala',
};

export default function CheckoutContent() {
  const router = useRouter();
  const t = useTranslations('checkout');
  // País + idioma de la tienda (locale): moneda, impuesto, envío y estados.
  const { countryId, countryCode, currency, lang, locale } = useStoreCountry();
  const fmt = (n: number | string) => formatCurrency(n, cartDisplayCurrency(cart?.currencyCode, currency), lang);
  const taxIncluded = countryCode === 'MX';
  const [currentStep, setCurrentStep] = useState<CheckoutStep>('info');
  const currentUser = useAppSelector(selectUser);
  const isAuthenticated = !!currentUser;
  const authInitialized = useAppSelector(selectIsInitialized);
  // COMPRA SIN CUENTA y VENTA AL PÚBLICO (29-dic-2026). Con la venta al público encendida en
  // el API (`GET /retail/config`), quien no tiene sesión paga como invitado: sus datos, la
  // entrega y el pago, sin crear cuenta. Apagada (o con un API anterior) esta página es la
  // de siempre: sin sesión se pinta la puerta de acceso y no viaja ningún campo nuevo.
  const retailConfig = useRetailConfig();
  const retailEnabled = retailConfig.data?.enabled === true;
  const guestMode = !isAuthenticated && retailConfig.data?.guestCheckout === true;
  // Compra sin cuenta con un correo que ya tiene cuenta (409 del API): se avisa en «Datos».
  const [guestEmailTaken, setGuestEmailTaken] = useState<string | null>(null);
  // Modo de entrega: envío a domicilio (default) o recoger en sucursal.
  const [deliveryMode, setDeliveryMode] = useState<'delivery' | 'pickup'>(
    'delivery',
  );
  const [pickupBranchId, setPickupBranchId] = useState<string>('');
  // Aviso por mostrar cuando la sucursal elegida deja de poder elegirse (un objeto nuevo por aviso).
  const [pickupNotice, setPickupNotice] = useState<{ text: string } | null>(null);
  const [orderResult, setOrderResult] = useState<{
    orderId: string;
    orderNumber: string;
    total: string;
    /** Sucursal donde se recoge (solo en "recoger"); se guarda aquí porque la lista deja de consultarse. */
    pickupBranchName?: string;
    /** Comprado para otro distribuidor: a nombre de quién quedó ("#1771306 ANA PEREZ"). */
    purchasedFor?: string;
  } | null>(null);

  // Form data states
  const [customerInfo, setCustomerInfo] = useState({
    email: '',
    name: '',
    phone: '',
  });

  // Envío a domicilio: quién recibe (editable siempre) y la dirección, que es una
  // guardada o una capturada. Qué se ofrece, qué queda elegido y qué viaja en el
  // pedido lo decide lib/checkout/shipping-address.
  const [recipient, setRecipient] = useState<ShippingRecipient>({ name: '', phone: '' });
  const [shipping, setShipping] = useState<ShippingAddressState>(INITIAL_SHIPPING_ADDRESS_STATE);
  const [addressError, setAddressError] = useState<AddressDraftError | null>(null);

  const [selectedShippingMethod, setSelectedShippingMethod] = useState<ShippingMethod>(ShippingMethod.STANDARD);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<PaymentMethod>(PaymentMethod.STRIPE);
  const [requiresInvoice, setRequiresInvoice] = useState(false);
  const [invoiceData, setInvoiceData] = useState<InvoiceData>({
    rfc: '',
    name: '',
    regime: '',
    useCfdi: 'G03',
    postalCode: '',
    email: '',
  });
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [notes, setNotes] = useState('');

  // API hooks. El carrito se relee SIEMPRE al entrar y al volver a la ventana: es uno
  // por cuenta y otra pestaña u otro dispositivo pudo cambiarlo (lib/storefront/cart-sync).
  const queryClient = useQueryClient();
  const { data: cart, isLoading: cartLoading, isFetching: cartFetching } = useCart({ fresh: true });
  // Carrito armado antes de que arrancara la promoción del día (17-nov-2026): su pieza gratis
  // entra al abrir esta página y, por si la página lleva horas abierta, otra vez justo antes
  // de pagar (`handlePaymentSubmit`).
  useCartGiftsOnOpen(cart);
  const completeGifts = useCompleteCartGifts();
  const tGifts = useTranslations('storefront.cart.autoGift');
  // Un segundo clic en "Pagar" mientras se revisan las piezas gratis no manda otro pedido.
  const checkingGifts = useRef(false);
  // Quien inicia sesión o crea su cuenta desde aquí vuelve con el carrito de invitado aún
  // sin pasar a su cuenta (lo mezcla `CartMergeOnLogin`): el carrito de la cuenta puede
  // llegar vacío un instante. Mientras la sesión no se ha leído, la mezcla sigue en curso
  // o el carrito se está volviendo a pedir, "vacío" todavía no significa vacío.
  const mergeStatus = useCartMergeStatus();
  const cartEmpty = !cart || cart.items.length === 0;
  const cartSettling = cartFetching || cartMayStillFill({ authInitialized, mergeStatus });

  // Direcciones guardadas del comprador y catálogo de estados del país de la tienda.
  // De ahí sale la elección VIGENTE: la que eligió el cliente o, si aún no elige, la
  // primera guardada que se puede usar tal cual (si no hay, una dirección nueva).
  const savedAddressesQuery = useCustomerAddresses();
  const deleteSavedAddress = useDeleteCustomerAddress();
  const statesQuery = useStates({ countryId, isActive: true }, { enabled: !!countryId });
  const addressCtx = useMemo<SavedAddressContext>(
    () => ({ countryCode, states: statesQuery.data, rejectedIds: shipping.rejectedIds }),
    [countryCode, statesQuery.data, shipping.rejectedIds],
  );
  const addressOptions = useMemo(
    () => savedAddressOptions(savedAddressesQuery.data, addressCtx),
    [savedAddressesQuery.data, addressCtx],
  );
  const addressChoice = useMemo(
    () => resolveAddressChoice(shipping.choice, addressOptions),
    [shipping.choice, addressOptions],
  );
  const addressDraft = useMemo(
    () => activeAddressDraft(shipping, addressChoice, addressOptions, addressCtx),
    [shipping, addressChoice, addressOptions, addressCtx],
  );
  const selectedSavedAddress =
    addressChoice.kind === 'saved'
      ? addressOptions.find((option) => option.address.id === addressChoice.id)?.address
      : undefined;
  const addressTexts = useAddressFormTexts(countryCode);
  const shippingCountry = useMemo(
    () => ({ code: countryCode, name: COUNTRY_NAMES[countryCode] || 'México' }),
    [countryCode],
  );

  // El envío y el impuesto del resumen se cotizan con el C. P. y el estado de la
  // dirección vigente. Recoger en sucursal sigue como siempre: con lo capturado.
  const shippingArea = useMemo(
    () =>
      deliveryMode === 'pickup'
        ? { postalCode: shipping.newDraft.zipCode, state: shipping.newDraft.state }
        : shippingAreaOf(addressChoice, addressOptions, addressDraft),
    [deliveryMode, shipping.newDraft, addressChoice, addressOptions, addressDraft],
  );
  const { data: checkoutSummary, isFetching: summaryFetching } = useCheckoutSummary(
    selectedShippingMethod,
    shippingArea.postalCode,
    countryId,
    shippingArea.state,
    // Para recoger, el impuesto es el de la sucursal elegida (en Estados Unidos, el mismo de su caja).
    deliveryMode === 'pickup' && pickupBranchId ? pickupBranchId : undefined,
  );
  // Las líneas salen del carrito y los montos del resumen: son dos respuestas del API. Si
  // dejan de coincidir (11-nov-2026: otra sesión de la misma cuenta vació el carrito y
  // aquí se vio Subtotal $363.00 con Total $150.00), el carrito en pantalla es viejo: se
  // vuelve a pedir UNA vez por desacuerdo y, mientras llega, no se muestran montos.
  const summaryMismatch = orderResult ? null : cartSummaryMismatch(cart, checkoutSummary);
  const resyncedMismatch = useRef<string | null>(null);
  useEffect(() => {
    if (!summaryMismatch || resyncedMismatch.current === summaryMismatch) return;
    resyncedMismatch.current = summaryMismatch;
    void queryClient.invalidateQueries({ queryKey: cartKeys.cart() });
  }, [summaryMismatch, queryClient]);
  const amountsSyncing = !!summaryMismatch && (cartFetching || summaryFetching);
  // Envío estándar a domicilio (el único que se ofrece): lo que se va a cobrar y en
  // cuántos días llega, tal como lo da el resumen del API.
  const standardShipping = standardShippingInfo(checkoutSummary, selectedShippingMethod);
  const guestCheckout = useGuestCheckout();
  const authenticatedCheckout = useAuthenticatedCheckout();
  // El pedido va en camino al API (con cuenta o sin ella).
  const placingOrder = authenticatedCheckout.isPending || guestCheckout.isPending;
  // Piloto: compras del checkout gateadas globalmente desde /admin/sistema.
  const { data: pilotState } = usePilotPublicState();
  const checkoutEnabled = pilotState?.checkoutEnabled ?? false;

  // Pago en efectivo en OXXO (lib/checkout/payment-options; solo interfaz, no cambia montos):
  // se ofrece en la tienda de México, en pesos, con sesión (o en la compra sin cuenta) y si
  // el servidor lo tiene encendido. Para saber si se puede elegir se compara el total que ya se muestra con los
  // límites de Stripe; mientras los montos se ponen al día no hay total que comparar.
  const oxxoConfig = readOxxoConfig(pilotState);
  const oxxo = oxxoOption({
    pilotOxxo: isAuthenticated || guestMode ? oxxoConfig : null,
    storeCountryCode: countryCode,
    currencyCode: cartDisplayCurrency(cart?.currencyCode, currency),
    total: amountsSyncing ? null : checkoutSummary ? checkoutSummary.total : cart?.total,
  });
  // OXXO estaba elegido y dejó de poder elegirse (el total salió del rango o se apagó desde
  // el panel): se vuelve a tarjeta y se avisa. Se ajusta al renderizar; el aviso sale en un
  // efecto. Con el pedido en camino al API o ya creado no se toca nada.
  const [oxxoNotice, setOxxoNotice] = useState<{ text: string } | null>(null);
  if (
    selectedPaymentMethod === PaymentMethod.OXXO &&
    !oxxo.selectable &&
    !orderResult &&
    !placingOrder
  ) {
    setSelectedPaymentMethod(PaymentMethod.STRIPE);
    setOxxoNotice({ text: t('oxxo.noLongerAvailable') });
  }
  useEffect(() => {
    if (oxxoNotice) toast.warning(oxxoNotice.text, { id: 'checkout-oxxo', duration: 9000 });
  }, [oxxoNotice]);

  // Rutas de surtido (solo interfaz; no cambia montos ni el cuerpo del pedido):
  //  · si el API dice que ningún almacén envía a este país, "Envío a domicilio" se
  //    deshabilita (recoger en sucursal sigue igual). Campo ausente = como siempre.
  //  · mientras la lista de países CARGA (misma consulta que useStoreCountry, con su
  //    único reintento) pagar espera; si FALLÓ se paga sin countryId, como hoy.
  const { isLoading: countriesLoading } = useActiveCountries();
  const homeDeliveryUnavailable = isHomeDeliveryUnavailable(checkoutSummary);
  const deliveryBlocked = isDeliveryBlocked(deliveryMode, checkoutSummary);
  // Sin sesión y sin compra sin cuenta no hay pedido que mandar: nada que esperar.
  const waitingForCountry = shouldWaitForStoreCountry({
    countryId,
    isLoading: (isAuthenticated || guestMode) && countriesLoading,
  });
  const homeDeliveryUnavailableText = t('deliveryHomeUnavailable', {
    country: storeCountryName(countryCode, lang),
  });

  // Recoger en sucursal (lib/checkout/pickup-branches): las sucursales de la zona del
  // comprador con la disponibilidad de SU carrito. Se piden al elegir "recoger", con el país
  // de la tienda: mientras ese país carga se espera (sin él el API manda las de todos los
  // países) y, si no se pudo cargar, se pide la lista de siempre. La firma del carrito va en
  // la clave: si el carrito cambia, aquí o en otra sesión, la disponibilidad se vuelve a pedir.
  const pickupQuery = usePickupBranches({
    countryId,
    cartSignature: pickupCartSignature(cart?.items),
    enabled: deliveryMode === 'pickup' && !orderResult && (!!countryId || !countriesLoading),
  });
  const pickupBranches = pickupQuery.data;
  const selectedPickupBranch = findPickupBranch(pickupBranches, pickupBranchId);
  // Sin sucursal elegida, o con una que no tiene existencias, no se continúa ni se paga.
  const pickupReady = !!selectedPickupBranch && isPickupBranchSelectable(selectedPickupBranch);
  // Nombre y dirección de la elegida: se repiten en el paso de pago, antes de cobrar.
  const selectedPickupPlace = selectedPickupBranch ? pickupPlace(selectedPickupBranch) : null;
  const selectedPickupAddress = selectedPickupPlace
    ? pickupAddressLine(selectedPickupPlace, (code) => t('pickup.zip', { code }))
    : '';
  // Zonas de precios (16-nov-2026): "para recoger pagas la lista de la zona donde recoges,
  // igual que en su caja". Al elegir una sucursal de OTRA zona (cuenta de México que recoge en
  // Frontera, o al revés) el API re-cotiza el carrito con esa lista; al volver a su zona o a
  // envío a domicilio, con la de siempre. Mientras se re-cotiza no se continúa ni se paga. Si
  // no se pudo (p. ej. un producto no se vende en esa zona) se quita la sucursal y se avisa.
  const zoneSync = usePickupZoneSync({
    enabled: isAuthenticated && !orderResult && !authenticatedCheckout.isPending,
    countryId,
    cart,
    deliveryMode,
    selectedBranch: selectedPickupBranch,
    onError: (error) => {
      setPickupBranchId('');
      setCurrentStep((step) => (step === 'payment' ? 'shipping' : step));
      toast.error(catalogErrorMessage(error, t('pickup.zoneError'), { useApiMessage: lang === 'es' }), {
        id: 'checkout-pickup-zone',
        duration: 9000,
      });
    },
  });
  const zoneChange = zoneSync.lastChange;
  useEffect(() => {
    // Volvió a su lista de siempre (cambió a envío a domicilio o a una sucursal de su zona).
    if (zoneChange && !zoneChange.pickupZone) {
      toast.info(t('pickup.zoneBackToOwn'), { id: 'checkout-pickup-zone' });
    }
  }, [zoneChange, t]);
  // Lo que se le dice entonces: que elija una; o, si no hay sucursales en su zona o ninguna
  // tiene todo su pedido, eso mismo (no hay nada que elegir).
  const pickupMissingText =
    pickupBranches?.length === 0
      ? t('pickup.empty')
      : noPickupBranchAvailable(pickupBranches)
        ? t('pickup.allUnavailableTitle')
        : t('toasts.selectPickup');

  // La lista se vuelve a pedir sola: cuando cambia el carrito y al volver a la ventana
  // pasados 30 s. Si con la lista NUEVA la sucursal elegida ya no se puede elegir (se quedó
  // sin existencias o dejó de ofrecerse), se quita la selección, se avisa y, si ya iba en
  // "Pago", se regresa a "Envío". Se ajusta al renderizar; el aviso sale en un efecto.
  // Con el pedido en camino al API no se toca nada: ahí decide su respuesta.
  const pickupProblem =
    deliveryMode === 'pickup' && !orderResult && !placingOrder && !pickupQuery.isPlaceholderData
      ? pickupSelectionProblem(pickupBranches, pickupBranchId)
      : null;
  if (pickupProblem) {
    setPickupBranchId('');
    setPickupNotice({
      text:
        pickupProblem.kind === 'unavailable'
          ? t('pickup.noLongerAvailable', { branch: pickupProblem.name })
          : t('pickup.noLongerOffered'),
    });
    if (currentStep === 'payment') setCurrentStep('shipping');
  }
  useEffect(() => {
    if (pickupNotice) toast.warning(pickupNotice.text, { id: 'checkout-pickup-branch', duration: 9000 });
  }, [pickupNotice]);

  // Mientras cargan las guardadas (y, donde el estado viaja como código, su catálogo)
  // aún no se sabe qué dirección queda elegida: va un esqueleto, no el formulario.
  const addressBookLoading =
    savedAddressesQuery.isLoading ||
    (stateValueIsCode(countryCode) && (countriesLoading || statesQuery.isLoading));

  // Quién compra (resumen del API). A un distribuidor se le muestra su número: la
  // compra y sus puntos se registran a su cuenta. Ya no se pide código de referido a
  // nadie. No depende del código postal: se recuerda mientras el resumen se recotiza.
  const summaryDistributorNumber = buyerDistributorNumber(checkoutSummary);
  const [distributorNumber, setDistributorNumber] = useState<string | null>(null);
  if (checkoutSummary && summaryDistributorNumber !== distributorNumber) {
    setDistributorNumber(summaryDistributorNumber);
  }

  // COMPRAR PARA OTRO DISTRIBUIDOR (lib/checkout/buy-for-other): si el servidor lo ofrece,
  // en "Datos" se puede escribir el número de otro distribuidor; la compra y sus puntos se
  // registran a esa persona y quien está en sesión la paga. `beneficiary` vacío = compra
  // normal, y entonces nada de esto viaja ni se pinta distinto.
  const buyForOtherAvailable = canBuyForOther(checkoutSummary);
  const [beneficiary, setBeneficiary] = useState<CheckoutBeneficiary | null>(null);
  const [beneficiaryPending, setBeneficiaryPending] = useState(false);
  const [beneficiaryNotice, setBeneficiaryNotice] = useState<{ text: string } | null>(null);
  // Con el beneficiario ya elegido el resumen dice que dejó de ofrecerse (se apagó, o el
  // carrito ahora trae un kit de inscripción): la compra vuelve a ser para la cuenta en
  // sesión, se avisa y se regresa a "Datos". Con el pedido en camino decide el API.
  if (beneficiary && checkoutSummary && !buyForOtherAvailable && !orderResult && !authenticatedCheckout.isPending) {
    setBeneficiary(null);
    setBeneficiaryNotice({ text: t('buyForOther.removed') });
    if (currentStep !== 'info') setCurrentStep('info');
  }
  useEffect(() => {
    if (beneficiaryNotice) toast.warning(beneficiaryNotice.text, { id: 'checkout-beneficiary', duration: 9000 });
  }, [beneficiaryNotice]);

  // «¿QUIÉN TE ATENDIÓ?» (lib/checkout/retail-sponsor): a quien compra como público (sin
  // cuenta o con cuenta de cliente) se le pregunta qué distribuidor lo atendió. Llega lleno
  // con el de la liga de su Evaluación de salud; es opcional y nunca detiene la compra. Si
  // el cliente ya quedó ligado a un distribuidor, el resumen lo dice y no se pregunta. No
  // depende del código postal: se recuerda mientras el resumen se recotiza.
  const [healthPurchase] = useState(() => recallHealthPurchase());
  const [sponsorDraft, setSponsorDraft] = useState<RetailSponsorDraft>(() =>
    initialSponsorDraft(healthPurchase?.sponsor ?? recallSponsor()),
  );
  const summaryAsk = shouldAskSponsor(retailEnabled, checkoutSummary);
  const summaryBound = boundSponsorName(retailEnabled, checkoutSummary);
  const summaryPublic = isPublicBuyer(checkoutSummary);
  const [retailBuyer, setRetailBuyer] = useState<{ ask: boolean; bound: string | null; isPublic: boolean }>({
    ask: false,
    bound: null,
    isPublic: false,
  });
  if (
    checkoutSummary &&
    (retailBuyer.ask !== summaryAsk || retailBuyer.bound !== summaryBound || retailBuyer.isPublic !== summaryPublic)
  ) {
    setRetailBuyer({ ask: summaryAsk, bound: summaryBound, isPublic: summaryPublic });
  }
  const boundSponsor = retailBuyer.bound;
  // Quien compra sin cuenta siempre compra como público: se le pregunta desde el primer momento.
  const askSponsor = !boundSponsor && (retailBuyer.ask || (guestMode && retailEnabled));
  const publicBuyer = guestMode || retailBuyer.isPublic;
  const loginHref = `/login?redirect=${encodeURIComponent(`/${locale}/checkout`)}`;

  // Pre-llenar datos de contacto del usuario autenticado (no los reescribe). Se
  // ajusta al renderizar cuando cambia el usuario en sesión, no en un efecto.
  const [contactUser, setContactUser] = useState<typeof currentUser>(null);
  if (currentUser && contactUser !== currentUser) {
    setContactUser(currentUser);
    const fullName = [currentUser.firstName, currentUser.lastName]
      .filter(Boolean)
      .join(' ')
      .trim();
    setCustomerInfo((prev) => ({
      email: prev.email || currentUser.email || '',
      name: prev.name || fullName,
      phone: prev.phone || currentUser.phone || '',
    }));
  }

  // Lo que siga vacío se completa UNA vez con la ficha del comprador que manda el
  // resumen (un distribuidor suele tener el teléfono en su ficha y no en su usuario).
  const buyerName = checkoutSummary?.buyer?.name ?? null;
  const buyerPhone = checkoutSummary?.buyer?.phone ?? null;
  const [buyerContactApplied, setBuyerContactApplied] = useState(false);
  if (!buyerContactApplied && (buyerName || buyerPhone)) {
    setBuyerContactApplied(true);
    setCustomerInfo((prev) => fillContactFromBuyer(prev, { name: buyerName, phone: buyerPhone }));
  }

  // Check if cart is empty, ya asentado (ver `cartSettling`). Con el pedido ya creado el
  // carrito queda vacío (se convirtió en pedido): ahí no se regresa al carrito, se muestra
  // la confirmación.
  useEffect(() => {
    if (orderResult) return;
    if (!cartLoading && !cartSettling && cartEmpty) {
      router.push('/carrito');
    }
  }, [cartEmpty, cartLoading, cartSettling, router, orderResult]);

  // Si cambia el país de la tienda se limpia el estado capturado (un estado MX no
  // aplica a US y viceversa). El país de la dirección sale siempre de `shippingCountry`.
  const [draftsCountry, setDraftsCountry] = useState(countryCode);
  if (draftsCountry !== countryCode) {
    setDraftsCountry(countryCode);
    setShipping((state) => clearDraftStates(state));
  }

  const steps = [
    { id: 'info', name: t('steps.info'), icon: UserIcon },
    { id: 'shipping', name: t('steps.shipping'), icon: TruckIcon },
    { id: 'payment', name: t('steps.payment'), icon: CreditCardIcon },
    { id: 'confirmation', name: t('steps.confirm'), icon: CheckCircleIcon },
  ];

  const getStepIndex = (step: CheckoutStep) => {
    return steps.findIndex(s => s.id === step);
  };

  const handleInfoSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!customerInfo.email || !customerInfo.name || !customerInfo.phone) {
      toast.error(t('toasts.fillRequired'));
      return;
    }

    // Hay un número de distribuidor escrito que aún no se busca: no se sigue a medias (la
    // persona creería que la compra ya es para el otro distribuidor).
    if (beneficiaryPending) {
      toast.error(t('buyForOther.pendingSearch'));
      return;
    }

    // Quién recibe: por defecto quien compra (se puede cambiar en el siguiente paso).
    if (!recipient.name) {
      setRecipient({ name: customerInfo.name, phone: customerInfo.phone });
    }

    setCurrentStep('shipping');
  };

  // Eliminar una dirección guardada (ya confirmado en el diálogo). Si era la elegida,
  // la elección vuelve sola a la siguiente guardada o a una dirección nueva.
  const handleDeleteAddress = async (address: SavedAddress) => {
    try {
      await deleteSavedAddress.mutateAsync(address.id);
      toast.success(t('addressBook.deleted'));
    } catch (error) {
      toast.error(catalogErrorMessage(error, t('addressBook.deleteError'), { useApiMessage: lang === 'es' }));
    }
  };

  const handleShippingSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (deliveryMode === 'pickup') {
      // Sin sucursal elegida (o con una que ya no tiene existencias) no se continúa.
      if (!pickupReady) {
        toast.error(pickupMissingText);
        return;
      }
      // Los precios se están poniendo al día con la zona de la sucursal elegida.
      if (zoneSync.syncing) {
        toast.info(t('pickup.zoneWait'), { id: 'checkout-pickup-zone' });
        return;
      }
      setCurrentStep('payment');
      toast.success(t('toasts.pickupSelected'));
      return;
    }

    if (deliveryBlocked) {
      toast.error(homeDeliveryUnavailableText);
      return;
    }

    // Las guardadas aún cargan: todavía no hay dirección que validar.
    if (addressBookLoading) return;

    if (!recipient.name.trim() || !recipient.phone) {
      toast.error(t('toasts.fillRequired'));
      return;
    }

    // Una guardada que se puede usar ya está completa; una nueva (o una guardada por
    // completar) se revisa con los campos y el formato de código postal del país.
    if (addressChoice.kind !== 'saved') {
      const problem = validateAddressDraft(countryCode, addressDraft, addressFormMode(addressChoice));
      if (problem) {
        setAddressError(problem);
        toast.error(addressTexts.errorText(problem));
        document.getElementById(addressFieldId(problem.field))?.focus();
        return;
      }
    }

    // Se fija la dirección con la que el cliente continúa: si la lista de guardadas
    // cambia después, no se cambia sola por otra.
    setShipping((state) => pinAddressChoice(state, addressChoice, addressOptions, addressCtx));
    setAddressError(null);
    setCurrentStep('payment');
    toast.success(t('toasts.shippingSaved'));
  };

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Piloto: compras bloqueadas globalmente (el server también lo valida).
    if (!checkoutEnabled) {
      toast.error(t('pilot.blocked'));
      return;
    }

    if (!acceptTerms) {
      toast.error(t('toasts.mustAcceptTerms'));
      return;
    }

    // Sin almacén que envíe a este país no se paga con envío a domicilio.
    if (deliveryBlocked) {
      toast.error(homeDeliveryUnavailableText);
      return;
    }

    // El pedido se está re-cotizando con la lista de donde se recibe: aún no hay total que cobrar.
    if (zoneSync.syncing) {
      toast.info(t('pickup.zoneWait'), { id: 'checkout-pickup-zone' });
      return;
    }
    // El país de la tienda aún está cargando: el botón ya espera; esto cubre el Enter.
    if (waitingForCountry) return;

    const isPickup = deliveryMode === 'pickup';

    // Recoger: la sucursal debe seguir elegida y con existencias. Si se quitó (la lista se
    // vuelve a pedir sola), se regresa a "Envío" a elegir otra en vez de pagar sin sucursal.
    if (isPickup && !pickupReady) {
      setCurrentStep('shipping');
      toast.error(pickupMissingText);
      return;
    }

    // Envío a domicilio: la dirección debe ser la MISMA con la que se continuó en
    // "Envío". Si la guardada ya no está (se eliminó en otra pestaña), dejó de poder
    // usarse o a lo capturado le falta algo, se regresa a ese paso en vez de pagar
    // con otra dirección.
    if (!isPickup) {
      const addressProblem =
        addressChoice.kind === 'saved'
          ? null
          : validateAddressDraft(countryCode, addressDraft, addressFormMode(addressChoice));
      if (
        addressBookLoading ||
        !sameAddressChoice(shipping.choice, addressChoice) ||
        addressProblem ||
        !recipient.name.trim() ||
        !recipient.phone
      ) {
        setAddressError(addressProblem);
        setCurrentStep('shipping');
        toast.error(t('toasts.reviewAddress'));
        return;
      }
    }

    // Antes de pagar: si alguna línea quedó pagando sin su regalo (la promoción arrancó con
    // esta página ya abierta), la pieza gratis entra ahora. El pedido cambió, así que se
    // muestra y se pide pagar de nuevo: nunca se manda un pedido distinto al que se vio.
    if (checkingGifts.current) return;
    checkingGifts.current = true;
    try {
      const gifts = await completeGifts.mutateAsync({ announce: false });
      if (gifts.added > 0) {
        toast.success(tGifts('reviewBeforePaying', { count: gifts.added }), { id: 'cart-auto-gift', duration: 12_000 });
        return;
      }
    } catch {
      // La pieza gratis nunca detiene el pago.
    } finally {
      checkingGifts.current = false;
    }

    try {
      // Venta al público: quién atendió la compra y de qué evaluación salió. Con la venta al
      // público apagada, o si quien compra es distribuidor o cliente preferente, no agrega nada.
      const retailFields = retailSponsorFields({
        retailEnabled,
        publicBuyer,
        ask: askSponsor,
        draft: sponsorDraft,
        healthSessionToken: healthPurchase?.sessionToken,
      });
      // Usuarios autenticados (distribuidores/clientes) van por el checkout
      // autenticado; los invitados por el de invitado. En recoger se manda
      // pickupBranchId; en envío, la dirección: una guardada (su id + quién recibe)
      // o una nueva (con la casilla "guardar para mis próximas compras").
      let result: CheckoutResponse;
      if (isAuthenticated) {
        const authData: AuthenticatedCheckoutInput = {
          countryId,
          ...(isPickup
            ? { pickupBranchId, saveShippingAddress: false }
            : buildShippingAddressPayload({
                choice: addressChoice,
                draft: addressDraft,
                recipient,
                country: shippingCountry,
                saveAddress: shipping.saveAddress,
              })),
          // Comprar para otro distribuidor: su número y, si es para recoger, quién pasa
          // por el pedido. Sin beneficiario no agrega nada.
          ...beneficiaryPayload(beneficiary, { isPickup, name: recipient.name, phone: recipient.phone }),
          paymentMethod: selectedPaymentMethod,
          shippingMethod: selectedShippingMethod,
          requiresInvoice,
          invoiceData: requiresInvoice ? invoiceData : undefined,
          notes: notes || undefined,
          ...retailFields,
        };
        result = await authenticatedCheckout.mutateAsync(authData);
      } else {
        // Compra sin cuenta: el país de la tienda y la entrega (a domicilio, la dirección;
        // para recoger, la sucursal). El API abre la ficha de quien compra con estos datos.
        const checkoutData: GuestCheckoutInput = {
          email: customerInfo.email.trim(),
          name: customerInfo.name.trim(),
          phone: customerInfo.phone,
          ...(countryId ? { countryId } : {}),
          ...(isPickup
            ? { pickupBranchId }
            : { shippingAddress: buildCheckoutAddress(addressDraft, recipient, shippingCountry) }),
          paymentMethod: selectedPaymentMethod,
          shippingMethod: selectedShippingMethod,
          requiresInvoice,
          invoiceData: requiresInvoice ? invoiceData : undefined,
          notes: notes || undefined,
          // Al público no se le pide código: solo viaja el del enlace con el que llegó
          // a la tienda (ReferralCodeCapture), si lo hay.
          referralCode: getReferralCode() || undefined,
          acceptTerms,
          ...retailFields,
        };
        result = await guestCheckout.mutateAsync(checkoutData);
      }

      if (result.success) {
        // El pedido ya se creó: la siguiente compra no hereda esta evaluación.
        forgetHealthPurchase();
        setOrderResult({
          orderId: result.orderId,
          orderNumber: result.orderNumber,
          total: result.total,
          pickupBranchName: isPickup ? selectedPickupPlace?.name : undefined,
          purchasedFor: isAuthenticated && beneficiary ? beneficiaryLabel(beneficiary) : undefined,
        });
        setCurrentStep('confirmation');
        toast.success(t('toasts.orderCreated'));

        // If there's a real payment URL (not a placeholder), redirect
        // Placeholder URLs contain "placeholder" and won't work
        if (result.paymentUrl && !result.paymentUrl.includes('placeholder')) {
          window.location.href = result.paymentUrl;
        }
      }
    } catch (error: unknown) {
      // 409 CHK_COUNTRY_MISMATCH (C2): el API no creó el pedido; aviso con enlace al carrito y a su tienda.
      if (reportCheckoutCountryMismatch(error)) return;
      // 409 CHK_GUEST_EMAIL_HAS_ACCOUNT (compra sin cuenta): ese correo ya tiene una cuenta.
      // No se creó el pedido ni se cobró: se regresa a «Datos», donde queda el aviso con el
      // enlace para iniciar sesión (el carrito se conserva al entrar).
      if (catalogErrorCode(error) === 'CHK_GUEST_EMAIL_HAS_ACCOUNT') {
        setGuestEmailTaken(customerInfo.email.trim().toLowerCase());
        setCurrentStep('info');
        toast.error(t('guest.emailHasAccount'), { duration: 9000 });
        return;
      }
      // 422 CHK_ADDRESS_NOT_USABLE: el API no aceptó la dirección guardada (es de otro
      // país o le faltan datos). No se creó el pedido: se regresa a "Envío" con esa
      // dirección abierta en el formulario para completarla; ya no se ofrece tal cual.
      if (catalogErrorCode(error) === 'CHK_ADDRESS_NOT_USABLE' && addressChoice.kind === 'saved') {
        const rejectedId = addressChoice.id;
        setShipping((state) => rejectSavedAddress(state, rejectedId));
        setCurrentStep('shipping');
      }
      // 422 por el distribuidor beneficiario (ya no puede recibir la compra, la función se
      // apagó o el carrito ahora trae un kit). No se creó el pedido ni se cobró: la compra
      // vuelve a ser para la cuenta en sesión, se regresa a "Datos" y se dice por qué.
      if (isBeneficiaryRejection(error)) {
        setBeneficiary(null);
        setCurrentStep('info');
        void queryClient.invalidateQueries({ queryKey: cartKeys.checkout() });
        toast.error(t(`buyForOther.errors.${beneficiaryErrorKey(error)}`), { duration: 9000 });
        return;
      }
      // 422 CHK_PAYMENT_METHOD_UNAVAILABLE: OXXO se apagó, no aplica a este pedido o el
      // monto quedó fuera del rango. No se creó el pedido: se queda en "Pago" con tarjeta
      // elegida, se vuelve a pedir el interruptor de OXXO y abajo se muestra lo que dijo el API.
      if (catalogErrorCode(error) === 'CHK_PAYMENT_METHOD_UNAVAILABLE') {
        setSelectedPaymentMethod(PaymentMethod.STRIPE);
        void queryClient.invalidateQueries({ queryKey: pilotKeys.publicState() });
      }
      const apiMessage = (error as { response?: { data?: { message?: string | string[] } } } | null)?.response
        ?.data?.message;
      // 400 al pagar para RECOGER: la sucursal ya no se le ofrece al comprador
      // (CHK_PICKUP_BRANCH_UNAVAILABLE) o ya no tiene existencias ("Stock insuficiente
      // para: …"). No se creó el pedido: se regresa a "Envío" sin sucursal elegida, con las
      // sucursales recién pedidas, y abajo se muestra lo que dijo el API.
      if (
        isPickupCheckoutRejection(
          { status: catalogErrorStatus(error), code: catalogErrorCode(error), message: apiMessage },
          isPickup,
        )
      ) {
        setPickupBranchId('');
        setCurrentStep('shipping');
        void queryClient.invalidateQueries({ queryKey: cartKeys.pickupBranches() });
      }
      // 409 CHK_PICKUP_ZONE_MISMATCH: el carrito está cotizado con la lista de una zona y el
      // pedido se entrega en otra. No se creó el pedido: se vuelve a pedir el carrito (con él
      // se re-cotiza solo) y se regresa a "Envío" para que vea el total antes de pagar.
      if (catalogErrorCode(error) === 'CHK_PICKUP_ZONE_MISMATCH') {
        setCurrentStep('shipping');
        void queryClient.invalidateQueries({ queryKey: cartKeys.cart() });
        void queryClient.invalidateQueries({ queryKey: cartKeys.checkoutSummary() });
      }
      toast.error(apiMessage || t('toasts.orderError'));
    }
  };

  // Loading state: el carrito aún carga; la sesión aún no se lee (evita pintar la puerta de
  // acceso a quien ya entró); o el carrito está vacío: todavía puede llenarse con el de
  // invitado (`cartSettling`) o ya se regresa al carrito (p. ej. lo vació otra sesión de la
  // misma cuenta). No se pinta un resumen sin productos; con el pedido ya creado, sí la
  // confirmación.
  const emptyCartPending = !orderResult && (cart?.items.length === 0 || (cartEmpty && cartSettling));
  // Sin sesión todavía no se sabe si se puede comprar sin cuenta: se espera esa respuesta
  // en vez de pintar la puerta de acceso y quitarla un instante después.
  const guestModePending = authInitialized && !isAuthenticated && retailConfig.isPending;
  if (cartLoading || !authInitialized || emptyCartPending || guestModePending) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#3E667D]"></div>
      </div>
    );
  }

  // El checkout requiere sesión (el pago se procesa sobre la cuenta).
  // Gate amable en vez de dejar fallar el envío del pedido: Google, iniciar sesión o
  // crear la cuenta. Al entrar con Google aquí mismo, esta puerta deja de pintarse.
  // Con la compra sin cuenta encendida no hay puerta: se pasa directo a los pasos.
  if (!isAuthenticated && !guestMode) {
    return <CheckoutSignInGate locale={locale} countryCode={countryCode} />;
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <Link
            href="/carrito"
            className="inline-flex items-center gap-2 text-gray-500 hover:text-[#3E667D] transition-colors mb-4"
          >
            <ArrowLeftIcon className="h-4 w-4" />
            {t('backToCart')}
          </Link>
          <h1 className="text-3xl font-bold text-[#3E667D]">{t('title')}</h1>
        </div>

        {/* Piloto: aviso de compras deshabilitadas (el botón de pagar
            también queda apagado; el server rechaza igualmente). */}
        {!checkoutEnabled && (
          <div className="mb-8 rounded-xl border border-amber-200 bg-amber-50 p-4">
            <p className="font-semibold text-amber-800">
              {t('pilot.bannerTitle')}
            </p>
            <p className="text-sm text-amber-700">{t('pilot.bannerBody')}</p>
          </div>
        )}

        {/* Progress Steps */}
        <div className="mb-8">
          <div className="flex items-center justify-between">
            {steps.map((step, index) => {
              const StepIcon = step.icon;
              const isActive = step.id === currentStep;
              const isCompleted = getStepIndex(currentStep) > index;

              return (
                <div key={step.id} className="flex items-center flex-1">
                  <div className="flex flex-col items-center flex-1">
                    <div
                      className={`w-12 h-12 rounded-full flex items-center justify-center transition-all ${
                        isCompleted
                          ? 'bg-[#3E667D] text-white'
                          : isActive
                          ? 'bg-[#3E667D] text-white'
                          : 'bg-gray-200 text-gray-400'
                      }`}
                    >
                      {isCompleted ? (
                        <CheckCircleIcon className="h-6 w-6" />
                      ) : (
                        <StepIcon className="h-6 w-6" />
                      )}
                    </div>
                    <span
                      className={`text-sm font-medium mt-2 ${
                        isActive || isCompleted ? 'text-gray-900' : 'text-gray-400'
                      }`}
                    >
                      {step.name}
                    </span>
                  </div>
                  {index < steps.length - 1 && (
                    <div
                      className={`h-1 flex-1 mx-4 ${
                        isCompleted ? 'bg-[#C8DDF2]' : 'bg-gray-200'
                      }`}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main Content */}
          <div className="lg:col-span-2">
            {/* Info Step */}
            {currentStep === 'info' && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <UserIcon className="h-6 w-6 text-[#3E667D]" />
                    {t('contactTitle')}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleInfoSubmit} className="space-y-6">
                    {/* Compra sin cuenta: se dice de entrada, con el atajo para quien ya tiene cuenta. */}
                    {guestMode && (
                      <div className="rounded-lg border border-[#a7c1e2]/40 bg-[#C8DDF2]/15 p-4 text-sm">
                        <p className="font-semibold text-[#2f5165]">{t('guest.title')}</p>
                        <p className="mt-0.5 text-gray-600">
                          {t('guest.body')}{' '}
                          <Link
                            href={loginHref}
                            className="font-medium text-[#3E667D] underline underline-offset-2 hover:text-[#2f5165]"
                          >
                            {t('guest.signIn')}
                          </Link>
                        </p>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <Label>{t('email')}</Label>
                      <Input
                        type="email"
                        value={customerInfo.email}
                        onChange={(e) => setCustomerInfo({ ...customerInfo, email: e.target.value })}
                        placeholder={t('emailPlaceholder')}
                        required
                      />
                      {guestMode &&
                        (guestEmailTaken && guestEmailTaken === customerInfo.email.trim().toLowerCase() ? (
                          <p role="alert" className="text-sm text-red-600">
                            {t('guest.emailHasAccount')}{' '}
                            <Link href={loginHref} className="font-medium underline underline-offset-2">
                              {t('guest.signIn')}
                            </Link>
                          </p>
                        ) : (
                          <p className="text-xs text-gray-500">{t('guest.emailHint')}</p>
                        ))}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label>{t('fullName')}</Label>
                        <Input
                          type="text"
                          value={customerInfo.name}
                          onChange={(e) => setCustomerInfo({ ...customerInfo, name: e.target.value })}
                          placeholder={t('fullNamePlaceholder')}
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>{t('phone')}</Label>
                        <PhoneInput
                          value={customerInfo.phone}
                          onChange={(v) => setCustomerInfo({ ...customerInfo, phone: v })}
                        />
                      </div>
                    </div>

                    {/* Distribuidor: su número, solo lectura. La compra y sus puntos se
                        registran a su cuenta; al público en general no se le muestra nada
                        (ya no se pide código de referido). */}
                    {/* Si el servidor lo ofrece, la misma tarjeta trae "Comprar para otro
                        distribuidor": se escribe su número y la compra y sus puntos se
                        registran a esa persona (components/checkout/BuyForOtherBox). */}
                    {distributorNumber && (
                      <BuyForOtherBox
                        ownNumber={distributorNumber}
                        available={buyForOtherAvailable}
                        beneficiary={beneficiary}
                        onChange={setBeneficiary}
                        onPendingChange={setBeneficiaryPending}
                        countryId={countryId}
                      />
                    )}

                    {/* Venta al público: «¿Quién te atendió?» (opcional) o, si el cliente ya
                        quedó ligado a un distribuidor, quién lo atiende
                        (components/checkout/RetailSponsorBox). */}
                    {(askSponsor || boundSponsor) && (
                      <RetailSponsorBox draft={sponsorDraft} onChange={setSponsorDraft} boundName={boundSponsor} />
                    )}

                    <Button type="submit" size="lg" className="w-full">
                      {t('continueToShipping')}
                    </Button>
                  </form>
                </CardContent>
              </Card>
            )}

            {/* Shipping Step */}
            {currentStep === 'shipping' && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <TruckIcon className="h-6 w-6 text-[#3E667D]" />
                    {t('shippingTitle')}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleShippingSubmit} className="space-y-6">
                    {/* Selector: recoger en sucursal vs envío a domicilio */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        disabled={homeDeliveryUnavailable}
                        onClick={() => {
                          setDeliveryMode('delivery');
                          setSelectedShippingMethod(ShippingMethod.STANDARD);
                        }}
                        className={`flex items-center gap-3 rounded-lg border-2 p-4 text-left transition-all disabled:cursor-not-allowed disabled:opacity-70 ${
                          deliveryMode === 'delivery' && !homeDeliveryUnavailable
                            ? 'border-[#a7c1e2] bg-[#C8DDF2]/10'
                            : 'border-gray-200 hover:border-gray-300'
                        }`}
                      >
                        <TruckIcon className="h-5 w-5 flex-shrink-0 text-[#3E667D]" />
                        <div>
                          <p className="font-medium text-gray-900">{t('deliveryHome')}</p>
                          <p className={`text-xs ${homeDeliveryUnavailable ? 'text-gray-700' : 'text-gray-500'}`}>
                            {homeDeliveryUnavailable ? homeDeliveryUnavailableText : t('deliveryHomeDesc')}
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeliveryMode('pickup');
                          setSelectedShippingMethod(ShippingMethod.PICKUP);
                        }}
                        className={`flex items-center gap-3 rounded-lg border-2 p-4 text-left transition-all ${
                          deliveryMode === 'pickup'
                            ? 'border-[#a7c1e2] bg-[#C8DDF2]/10'
                            : 'border-gray-200 hover:border-gray-300'
                        }`}
                      >
                        <BuildingStorefrontIcon className="h-5 w-5 flex-shrink-0 text-[#3E667D]" />
                        <div>
                          <p className="font-medium text-gray-900">{t('deliveryPickup')}</p>
                          <p className="text-xs text-gray-500">{t('deliveryPickupDesc')}</p>
                        </div>
                      </button>
                    </div>

                    {/* Sucursal donde se recoge: buscador y tarjetas con la disponibilidad del
                        carrito en cada una; la elegida se detalla abajo (PickupBranchPicker). */}
                    {deliveryMode === 'pickup' && (
                      <PickupBranchPicker
                        branches={pickupBranches}
                        loading={pickupQuery.isPending}
                        refreshing={pickupQuery.isFetching && !pickupQuery.isPending}
                        failed={pickupQuery.isError}
                        onRetry={() => void pickupQuery.refetch()}
                        value={pickupBranchId}
                        onChange={setPickupBranchId}
                        onChooseDelivery={
                          homeDeliveryUnavailable
                            ? undefined
                            : () => {
                                setDeliveryMode('delivery');
                                setSelectedShippingMethod(ShippingMethod.STANDARD);
                              }
                        }
                      />
                    )}

                    {/* Otra zona de precios: se avisa que el pedido se cotizó con ese catálogo, con el
                        total de antes y el de ahora; mientras se re-cotiza, que está en eso. */}
                    {deliveryMode === 'pickup' && zoneSync.syncing && (
                      <p role="status" className="text-sm text-gray-600">
                        {t('pickup.zoneSyncing')}
                      </p>
                    )}
                    {deliveryMode === 'pickup' && cart?.pickupZone && !zoneSync.syncing && (
                      <PickupZoneNotice zone={cart.pickupZone} change={zoneChange} formatAmount={fmt} />
                    )}

                    {/* Comprado para otro distribuidor y para RECOGER: quién pasa por el
                        pedido. Por omisión quien paga (sus datos de "Datos"); se puede poner
                        a otra persona. La sucursal ve ese nombre y ese teléfono. */}
                    {deliveryMode === 'pickup' && beneficiary && (
                      <div className="rounded-lg border border-gray-200 p-4 space-y-3">
                        <div>
                          <p className="text-sm font-semibold text-gray-900">{t('buyForOther.pickupWho')}</p>
                          <p className="text-xs text-gray-500">{t('buyForOther.pickupWhoHint')}</p>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="space-y-1.5">
                            <Label htmlFor="checkout-pickup-recipient-name">{t('buyForOther.pickupName')}</Label>
                            <Input
                              id="checkout-pickup-recipient-name"
                              type="text"
                              value={recipient.name}
                              onChange={(e) => setRecipient({ ...recipient, name: e.target.value })}
                              maxLength={200}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label>{t('buyForOther.pickupPhone')}</Label>
                            <PhoneInput
                              value={recipient.phone}
                              onChange={(v) => setRecipient((current) => ({ ...current, phone: v }))}
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {deliveryMode === 'delivery' && !homeDeliveryUnavailable && (
                      <>
                    {/* Quién recibe: se puede cambiar siempre, también con una dirección guardada */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="checkout-recipient-name">{t('recipientName')}</Label>
                        <Input
                          id="checkout-recipient-name"
                          type="text"
                          value={recipient.name}
                          onChange={(e) => setRecipient({ ...recipient, name: e.target.value })}
                          maxLength={200}
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>{t('phone')}</Label>
                        <PhoneInput
                          value={recipient.phone}
                          onChange={(v) => setRecipient((current) => ({ ...current, phone: v }))}
                        />
                      </div>
                    </div>

                    {/* Dirección: una guardada o una nueva (lib/checkout/shipping-address) */}
                    {addressBookLoading ? (
                      <SavedAddressPickerSkeleton />
                    ) : (
                      <>
                        {addressOptions.length > 0 && (
                          <SavedAddressPicker
                            options={addressOptions}
                            choice={addressChoice}
                            onChoose={(choice) => {
                              setShipping((state) => chooseAddress(state, choice));
                              setAddressError(null);
                            }}
                            onDelete={handleDeleteAddress}
                            deletingId={deleteSavedAddress.isPending ? deleteSavedAddress.variables : null}
                          />
                        )}
                        {addressChoice.kind !== 'saved' && (
                          <div
                            className={
                              addressOptions.length > 0
                                ? 'rounded-lg border border-gray-200 bg-gray-50/60 p-4'
                                : undefined
                            }
                          >
                            <ShippingAddressForm
                              countryCode={countryCode}
                              mode={addressFormMode(addressChoice)}
                              draft={addressDraft}
                              onChange={(patch) => {
                                setShipping((state) =>
                                  editAddressDraft(state, addressChoice, patch, addressOptions, addressCtx),
                                );
                                setAddressError(null);
                              }}
                              stateOptions={stateSelectOptions(statesQuery.data, countryCode, addressDraft.state)}
                              statesLoading={statesQuery.isLoading || (!countryId && countriesLoading)}
                              error={addressError}
                              saveAddress={shipping.saveAddress}
                              onSaveAddressChange={(save) => setShipping((state) => ({ ...state, saveAddress: save }))}
                              canSaveAddress={!guestMode}
                              title={
                                addressOptions.length === 0
                                  ? undefined
                                  : addressChoice.kind === 'complete'
                                    ? t('addressForm.completeTitle')
                                    : t('addressForm.newTitle')
                              }
                              hint={addressChoice.kind === 'complete' ? t('addressForm.completeHint') : undefined}
                            />
                          </div>
                        )}
                      </>
                    )}

                    {/* Método de envío. El único envío a domicilio es el ESTÁNDAR: el exprés
                        se dejó de ofrecer (11-nov-2026) y recoger en sucursal se elige arriba.
                        No hay nada que escoger, así que se informa, con el costo que se va a
                        cobrar (el del resumen: ya trae el envío gratis por monto o por cupón). */}
                    <div className="pt-4 border-t border-gray-200">
                      <p className="block text-sm font-medium text-gray-700 mb-3">{t('shippingMethod')}</p>
                      <div className="flex items-center justify-between gap-3 rounded-lg border-2 border-[#a7c1e2] bg-[#C8DDF2]/5 p-4">
                        <div className="flex min-w-0 items-center gap-3">
                          <TruckIcon className="h-5 w-5 flex-shrink-0 text-[#3E667D]" />
                          <div className="min-w-0">
                            <p className="font-medium text-gray-900">{t('standardShipping')}</p>
                            {standardShipping.days > 0 && (
                              <p className="text-xs text-gray-500">{t('businessDays', { days: standardShipping.days })}</p>
                            )}
                          </div>
                        </div>
                        <span className="flex-shrink-0 font-bold text-[#3E667D]">
                          {standardShipping.cost === null
                            ? '…'
                            : standardShipping.cost === 0
                              ? t('free')
                              : fmt(standardShipping.cost)}
                        </span>
                      </div>
                    </div>
                      </>
                    )}

                    {/* Notas del pedido: personalización (nombre a estampar) y otras indicaciones.
                        Viajan en orders.observation y Almacén las ve en la entrega (30-oct-2026). */}
                    <div className="pt-4 border-t border-gray-200">
                      <Label htmlFor="checkout-notes">{t('notesLabel')}</Label>
                      <Textarea
                        id="checkout-notes"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value.slice(0, 500))}
                        maxLength={500}
                        rows={3}
                        placeholder={t('notesPlaceholder')}
                        className="mt-1"
                      />
                      <p className="mt-1 text-xs text-gray-500">{t('notesHint')}</p>
                    </div>

                    <div className="flex gap-3">
                      <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        onClick={() => setCurrentStep('info')}
                        className="flex-1"
                      >
                        {t('back')}
                      </Button>
                      <Button
                        type="submit"
                        size="lg"
                        className="flex-1"
                        disabled={
                          deliveryBlocked ||
                          (deliveryMode === 'delivery' && addressBookLoading) ||
                          (deliveryMode === 'pickup' && pickupQuery.isPending)
                        }
                      >
                        {t('continueToPayment')}
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            )}

            {/* Payment Step — temporarily disabled */}
            {currentStep === 'payment' && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <CreditCardIcon className="h-6 w-6 text-[#3E667D]" />
                    {t('paymentTitle')}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handlePaymentSubmit} className="space-y-6">
                    {/* Recoger en sucursal: antes de pagar se repite DÓNDE se recoge, con un atajo para cambiarla. */}
                    {deliveryMode === 'pickup' && selectedPickupPlace && (
                      <div className="flex items-start gap-3 rounded-lg border border-[#a7c1e2] bg-[#C8DDF2]/15 p-4">
                        <BuildingStorefrontIcon aria-hidden="true" className="h-6 w-6 flex-shrink-0 text-[#3E667D]" />
                        <div className="min-w-0 flex-1 text-sm">
                          <p className="text-xs font-semibold uppercase tracking-wide text-[#2f5165]">
                            {t('pickup.selectedTitle')}
                          </p>
                          <p className="break-words font-semibold text-gray-900">{selectedPickupPlace.name}</p>
                          {selectedPickupAddress && <p className="break-words text-gray-600">{selectedPickupAddress}</p>}
                        </div>
                        <button
                          type="button"
                          onClick={() => setCurrentStep('shipping')}
                          className="inline-flex min-h-11 flex-shrink-0 cursor-pointer items-center rounded-sm text-sm font-medium text-[#3E667D] underline-offset-4 hover:text-[#2f5165] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3E667D]"
                        >
                          {t('pickup.change')}
                        </button>
                      </div>
                    )}
                    {/* Y, si esa sucursal es de otra zona de precios, con qué catálogo se cotizó. */}
                    {deliveryMode === 'pickup' && cart?.pickupZone && (
                      <PickupZoneNotice zone={cart.pickupZone} change={zoneChange} formatAmount={fmt} />
                    )}

                    {/* Comprado para otro distribuidor: antes de pagar se repite PARA QUIÉN es. */}
                    {beneficiary && (
                      <div className="flex items-start gap-3 rounded-lg border border-[#a7c1e2] bg-[#C8DDF2]/15 p-4">
                        <IdentificationIcon aria-hidden="true" className="h-6 w-6 flex-shrink-0 text-[#3E667D]" />
                        <div className="min-w-0 flex-1 text-sm">
                          <p className="text-xs font-semibold uppercase tracking-wide text-[#2f5165]">
                            {t('buyForOther.payingFor')}
                          </p>
                          <p className="break-words font-semibold text-gray-900">{beneficiaryLabel(beneficiary)}</p>
                          <p className="text-gray-600">{t('buyForOther.payingForNote')}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCurrentStep('info')}
                          className="inline-flex min-h-11 flex-shrink-0 cursor-pointer items-center rounded-sm text-sm font-medium text-[#3E667D] underline underline-offset-2 hover:text-[#2f5165]"
                        >
                          {t('buyForOther.change')}
                        </button>
                      </div>
                    )}

                    <div className="bg-[#C8DDF2]/10 border border-[#a7c1e2]/30 rounded-lg p-4 flex items-start gap-3">
                      <ShieldCheckIcon className="h-6 w-6 text-[#3E667D] flex-shrink-0" />
                      <div className="text-sm">
                        <p className="font-semibold text-[#3E667D]">{t('securePayment')}</p>
                        <p className="text-gray-600">
                          {t('stripeNote')}
                        </p>
                      </div>
                    </div>

                    {/* Forma de pago. Donde la tienda ofrece OXXO (México, encendido en el servidor)
                        se elige entre tarjeta y efectivo en OXXO. En cualquier otro caso queda
                        el único método de siempre: tarjeta vía Stripe. */}
                    {oxxo.offered && oxxoConfig ? (
                      <PaymentMethodPicker
                        value={selectedPaymentMethod}
                        onChange={setSelectedPaymentMethod}
                        oxxo={oxxo}
                        config={oxxoConfig}
                        formatAmount={fmt}
                        lang={lang}
                        disabled={placingOrder}
                      />
                    ) : (
                      <div className="flex items-center gap-3 rounded-lg border-2 border-[#a7c1e2] bg-[#C8DDF2]/5 p-4">
                        <CreditCardIcon className="h-6 w-6 text-[#3E667D]" />
                        <div>
                          <p className="font-medium text-gray-900">
                            {t('card')}
                          </p>
                          <p className="text-xs text-gray-500">
                            {t('cardDesc')}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Términos */}
                    <label className="flex items-start gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={acceptTerms}
                        onChange={(e) => setAcceptTerms(e.target.checked)}
                        className="w-5 h-5 mt-0.5 text-[#3E667D] border-gray-300 rounded focus:ring-[#a7c1e2]"
                      />
                      <span className="text-sm text-gray-600">
                        {t('acceptTerms')}
                      </span>
                    </label>

                    <div className="flex gap-3 pt-4 border-t border-gray-200">
                      <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        onClick={() => setCurrentStep('shipping')}
                        className="flex-1"
                      >
                        {t('back')}
                      </Button>
                      <Button
                        type="submit"
                        size="lg"
                        className="flex-1"
                        disabled={
                          !checkoutEnabled ||
                          deliveryBlocked ||
                          waitingForCountry ||
                          completeGifts.isPending ||
                          authenticatedCheckout.isPending ||
                          guestCheckout.isPending
                        }
                        title={
                          !checkoutEnabled
                            ? t('pilot.blocked')
                            : deliveryBlocked
                              ? homeDeliveryUnavailableText
                              : undefined
                        }
                      >
                        {(completeGifts.isPending || authenticatedCheckout.isPending || guestCheckout.isPending) && (
                          <Loader2 className="mr-2 size-4 animate-spin" />
                        )}
                        {selectedPaymentMethod === PaymentMethod.OXXO ? (
                          // En celular el texto completo no cabe junto a "Regresar": va el corto.
                          <>
                            <span className="sm:hidden">{t('oxxo.submitShort')}</span>
                            <span className="hidden sm:inline">{t('oxxo.submit')}</span>
                          </>
                        ) : (
                          t('placeOrder')
                        )}
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            )}

            {/* Confirmation Step */}
            {currentStep === 'confirmation' && orderResult && (
              <Card>
                <CardContent className="p-8 text-center">
                  <div className="w-20 h-20 bg-emerald-500 rounded-full flex items-center justify-center mx-auto mb-6">
                    <CheckCircleIcon className="h-12 w-12 text-white" />
                  </div>

                  <h2 className="text-3xl font-bold text-gray-900 mb-2">{t('confirmedTitle')}</h2>
                  <p className="text-lg text-gray-600 mb-6">
                    {t('confirmedBody')}
                  </p>

                  <div className="bg-gray-50 rounded-lg p-6 mb-6">
                    <p className="text-sm text-gray-600 mb-1">{t('orderNumber')}</p>
                    <p className="text-2xl font-bold text-[#3E667D]">{orderResult.orderNumber}</p>
                  </div>

                  <div className="border-t border-gray-200 pt-6 mb-6">
                    <div className="text-left space-y-3">
                      {orderResult.purchasedFor && (
                        <div className="flex justify-between gap-4">
                          <span className="text-gray-600">{t('buyForOther.confirmedFor')}</span>
                          <span className="font-medium text-gray-900 text-right max-w-xs break-words">
                            {orderResult.purchasedFor}
                          </span>
                        </div>
                      )}
                      {deliveryMode === 'pickup' ? (
                        <div className="flex justify-between">
                          <span className="text-gray-600">{t('pickupAt')}</span>
                          <span className="font-medium text-gray-900 text-right max-w-xs">
                            {orderResult.pickupBranchName || t('selectedBranch')}
                          </span>
                        </div>
                      ) : (
                        <>
                          <div className="flex justify-between">
                            <span className="text-gray-600">{t('shipTo')}</span>
                            <span className="font-medium text-gray-900">
                              {recipient.name}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-gray-600">{t('address')}</span>
                            <span className="font-medium text-gray-900 text-right max-w-xs">
                              {formatAddressLine(selectedSavedAddress ?? draftAddressParts(addressDraft))}
                            </span>
                          </div>
                        </>
                      )}
                      <div className="flex justify-between">
                        <span className="text-gray-600">{t('email')}</span>
                        <span className="font-medium text-gray-900">{customerInfo.email}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-600">{t('orderTotal')}</span>
                        <span className="font-bold text-[#3E667D] text-lg">
                          {fmt(orderResult.total)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Pago en línea: redirección a la pasarela segura (Stripe). Con OXXO esa
                      página es donde se genera la ficha. */}
                  {(selectedPaymentMethod === PaymentMethod.STRIPE ||
                    selectedPaymentMethod === PaymentMethod.OXXO ||
                    selectedPaymentMethod === PaymentMethod.PAYPAL ||
                    selectedPaymentMethod === PaymentMethod.MERCADOPAGO) && (
                    <div className="bg-[#C8DDF2]/20 border border-[#a7c1e2]/40 rounded-lg p-4 mb-4 flex items-center justify-center gap-2 text-[#3E667D]">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <p className="text-sm font-medium">
                        {selectedPaymentMethod === PaymentMethod.OXXO ? t('oxxo.redirecting') : t('redirecting')}
                      </p>
                    </div>
                  )}

                  {/* Transfer payment instructions */}
                  {selectedPaymentMethod === PaymentMethod.TRANSFER && (
                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-4">
                      <p className="text-sm text-gray-700">
                        <strong>{t('transferTitle')}</strong><br />
                        {t('transferBody')}
                      </p>
                    </div>
                  )}

                  <div className="bg-green-50 border border-green-200 rounded-lg p-4 mb-6">
                    <p className="text-sm text-gray-700">
                      <strong>{t('whatsNext')}</strong><br />
                      {deliveryMode === 'pickup' ? t('pickup.whatsNextBody') : t('whatsNextBody')}
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3">
                    <Button
                      variant="outline"
                      size="lg"
                      onClick={() => router.push('/')}
                      className="flex-1"
                    >
                      {t('backHome')}
                    </Button>
                    <Button
                      size="lg"
                      onClick={() => router.push('/productos')}
                      className="flex-1"
                    >
                      {t('keepShopping')}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>

          {/* Order Summary Sidebar */}
          <div className="lg:col-span-1">
            <Card className="sticky top-8">
              <CardHeader>
                <CardTitle>{t('summaryTitle')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Cart Items */}
                <div className="space-y-3">
                  {cart?.items.map((item) => (
                    <div key={item.id} className="flex gap-3">
                      <div className="w-16 h-16 bg-gray-100 rounded-lg flex-shrink-0 relative overflow-hidden">
                        <CheckoutProductImage src={item.productImageUrl} name={item.productName} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-gray-900 text-sm truncate">
                          {item.productName}
                        </p>
                        <LinePersonalization text={item.personalization} />
                        <p className="text-sm text-gray-500">{t('qty', { count: item.quantity })}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold text-gray-900">
                          {fmt(item.lineTotal)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="border-t border-gray-200 pt-4 space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">{t('subtotal')}</span>
                    <span className="font-medium text-gray-900">
                      {/* Mismo origen que el total: el resumen del API (el carrito solo mientras llega). */}
                      {amountsSyncing
                        ? t('calculating')
                        : checkoutSummary
                          ? fmt(checkoutSummary.subtotal)
                          : cart ? fmt(cart.subtotal) : '-'}
                    </span>
                  </div>

                  {checkoutSummary?.seasonalDiscountAmount && parseFloat(checkoutSummary.seasonalDiscountAmount) > 0 && (
                    <div className="flex justify-between text-sm text-emerald-700">
                      <span>{t('seasonalSavings')}</span>
                      <span>{fmt(checkoutSummary.seasonalDiscountAmount)}</span>
                    </div>
                  )}

                  {checkoutSummary && parseFloat(checkoutSummary.discountAmount) > 0 && (
                    <div className="flex justify-between text-sm text-green-600">
                      <span>{t('discount')}</span>
                      <span>-{fmt(checkoutSummary.discountAmount)}</span>
                    </div>
                  )}

                  {checkoutSummary?.coupon && (
                    <div className="flex justify-between text-sm text-green-600">
                      <span>{t('coupon', { code: checkoutSummary.coupon.code })}</span>
                      <span>-{checkoutSummary.coupon.discount}</span>
                    </div>
                  )}

                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">{t('shipping')}</span>
                    <span className="font-medium text-gray-900">
                      {checkoutSummary
                        ? parseFloat(checkoutSummary.shippingAmount) === 0
                          ? <span className="text-[#3E667D]">{t('freeExcl')}</span>
                          : fmt(checkoutSummary.shippingAmount)
                        : t('calculating')
                      }
                    </span>
                  </div>

                  {taxIncluded ? (
                    <div className="flex justify-between text-xs text-gray-500">
                      <span>{t('taxIncluded')}</span>
                    </div>
                  ) : (
                    checkoutSummary &&
                    parseFloat(checkoutSummary.taxAmount) > 0 && (
                      <div className="flex justify-between text-sm">
                        <span className="text-gray-600">{t('tax')}</span>
                        <span className="font-medium text-gray-900">
                          {fmt(checkoutSummary.taxAmount)}
                        </span>
                      </div>
                    )
                  )}
                </div>

                <div className="border-t border-gray-200 pt-4">
                  <div className="flex justify-between">
                    <span className="text-lg font-bold text-gray-900">{t('total')}</span>
                    <span className="text-2xl font-bold text-[#3E667D]">
                      {amountsSyncing
                        ? t('calculating')
                        : checkoutSummary
                          ? fmt(checkoutSummary.total)
                          : fmt(cart?.total || '0')
                      }
                    </span>
                  </div>

                  {/* Points */}
                  {checkoutSummary && checkoutSummary.totalPoints > 0 && (
                    <p className="text-sm text-[#3E667D] mt-2 text-center">
                      {/* Comprado para otro distribuidor: los puntos son de esa persona. */}
                      {beneficiary
                        ? t('buyForOther.pointsFor', {
                            points: checkoutSummary.totalPoints,
                            name: beneficiaryLabel(beneficiary),
                          })
                        : t('earnPoints', { points: checkoutSummary.totalPoints })}
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
