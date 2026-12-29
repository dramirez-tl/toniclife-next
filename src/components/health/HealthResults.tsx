'use client';

// HealthResults — Resultado de la Evaluación de salud: 3 opciones de productos DISTINTOS,
// cada una con su porqué, su precio público y, si el producto tiene sabores, su selector.
//
// Dos modos, según lo que el API diga de quien mira (`canBuy`):
//   · compra: la persona COMPRA desde aquí, sin depender de nadie: «Comprar ahora» en cada
//     opción, «Comprar mis N opciones» y, con algo en el carrito, «Ir a pagar». Con la venta
//     al público encendida esto incluye a quien no tiene cuenta (el pago no la pide);
//   · recomendación: la venta al público sigue apagada → «Pídelos con tu distribuidor», con
//     la lista lista para mandarla por WhatsApp. Sin carrito: nadie compra algo que no se
//     le acreditaría a nadie.
// Al agregar una opción el navegador recuerda de qué evaluación salió la compra y quién la
// atendió (`rememberHealthPurchase`): el pago lo propone en «¿Quién te atendió?».
// No hay «compatibilidad %»: era un número inventado.

import { useMemo, useState } from 'react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowPathIcon,
  ArrowRightIcon,
  ChatBubbleLeftRightIcon,
  ClipboardDocumentIcon,
  EnvelopeIcon,
  ShareIcon,
  ShoppingCartIcon,
  UserCircleIcon,
} from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { Button, Input } from '@/components/ui';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { COUNTRIES, type CountryCode } from '@/i18n/config';
import { useRouter } from '@/i18n/routing';
import { formatCurrency } from '@/lib/currency';
import { useStoreCountry } from '@/hooks/useStoreCountry';
import { cartKeys, useAddCartItem, useCart } from '@/hooks/useCart';
import { usePilotPublicState } from '@/hooks/usePilot';
import { useTrackCartAdd } from '@/hooks/useQuiz';
import { useRetailConfig } from '@/hooks/useRetail';
import {
  addedQuantity,
  bundleAddOutcome,
  bundlePendingAfterCountryChange,
  buyNowDestination,
  mapCartError,
} from '@/lib/storefront/cart-logic';
import { addPendingToCartCountryChange } from '@/lib/storefront/cart-country-dialog-store';
import { missingFromCart, rememberHealthPurchase } from '@/lib/health/purchase';
import { healthEvalUrl } from '@/lib/health/sponsor';
import {
  isRecommendationMode,
  pickLine,
  selectedVariant,
  splitPicks,
  whatsappShareUrl,
  type HealthPick,
} from '@/lib/health/results';
import { useAppSelector } from '@/store/hooks';
import { selectUser } from '@/store/slices/authSlice';
import type { Cart } from '@/types/cart';
import type { HealthVariant, QuizResult } from '@/types/quiz';

interface HealthResultsProps {
  result: QuizResult;
  onRestart: () => void;
  onSaveEmail?: (email: string, name?: string) => Promise<boolean>;
}

type Selection = Record<string, string | undefined>;

export function HealthResults({ result, onRestart, onSaveEmail }: HealthResultsProps) {
  const t = useTranslations('health.results');
  const tWelcome = useTranslations('health.welcome');
  const { lang, countryCode: storeCountry } = useStoreCountry();
  const { top, also } = useMemo(() => splitPicks(result.recommendations), [result.recommendations]);
  const [selection, setSelection] = useState<Selection>({});
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);

  const addToCart = useAddCartItem();
  const queryClient = useQueryClient();
  const trackCartAdd = useTrackCartAdd();

  const router = useRouter();
  const tBuyNow = useTranslations('storefront.cart.buyNow');
  // El carrito ya lo lee el layout de la tienda (diálogo de cambio de país): aquí no cuesta otra consulta.
  const { data: storeCart } = useCart();
  const { data: pilotState } = usePilotPublicState();
  const checkoutEnabled = pilotState?.checkoutEnabled ?? false;
  const retailConfig = useRetailConfig();
  const signedIn = !!useAppSelector(selectUser);
  // Una compra de varios pasos (agregar y luego ir al pago) mantiene los botones ocupados.
  const [busy, setBusy] = useState(false);
  const working = busy || addToCart.isPending;

  const sponsor = result.sponsor?.displayName ? result.sponsor : null;
  const recommendationMode = isRecommendationMode(top, selection);
  const chosen = (pick: HealthPick) => selectedVariant(pick, selection[pick.key]);
  const fmt = (variant: HealthVariant) => formatCurrency(variant.price, variant.currencyCode, lang);

  // País de la SESIÓN (el de la liga), no el de la cuenta de quien mira.
  const sessionCountry: CountryCode =
    COUNTRIES.find((c) => c.code === (result.countryCode || '').toUpperCase())?.code ?? storeCountry;
  const disclaimerKey =
    sessionCountry === 'MX' ? 'disclaimerMX' : sessionCountry === 'US' ? 'disclaimerUS' : 'disclaimerOther';

  /** El pago sabrá de qué evaluación salió la compra y quién la atendió. */
  const rememberPurchase = () =>
    rememberHealthPurchase({ sessionToken: result.sessionToken, sponsor: result.sponsor });

  // ── Carrito (mismo contrato que el resto de la tienda) ───────────────────
  /** Agrega UNA pieza. Devuelve cuántas entraron, o 'country_change' si el carrito es de otro país. */
  const addOne = async (variant: HealthVariant): Promise<number | 'country_change'> => {
    const lineQty = (cart: Cart | undefined): number | null =>
      cart ? (cart.items.find((item) => item.productId === variant.productId)?.quantity ?? 0) : null;
    const before = lineQty(queryClient.getQueryData<Cart>(cartKeys.cart()));
    let cart: Cart;
    try {
      cart = await addToCart.mutateAsync({ productId: variant.productId, quantity: 1 });
    } catch (err) {
      // El motivo ya lo avisó useAddCartItem; aquí no se repite.
      return mapCartError(err).kind === 'country_change' ? 'country_change' : 0;
    }
    const added = addedQuantity(before, lineQty(cart), 1);
    if (added > 0) {
      rememberPurchase();
      if (result.sessionToken) {
        trackCartAdd.mutate({ sessionToken: result.sessionToken, productId: variant.productId });
      }
    }
    return added;
  };

  // ── Ir a pagar ───────────────────────────────────────────────────────────
  /** El carrito YA actualizado: cada alta deja la respuesta del API en la caché. */
  const cartItemsNow = () => queryClient.getQueryData<Cart>(cartKeys.cart())?.items ?? [];

  const goToPay = () => {
    // El pago no revisa existencias al pintarse: con líneas agotadas se va al carrito, que
    // explica cuáles. Con el pago en línea apagado también, con su aviso.
    const destination = buyNowDestination({ checkoutEnabled, items: cartItemsNow() });
    if (destination.reason === 'checkout_off') toast.info(tBuyNow('checkoutSoon'));
    router.push(destination.href);
  };
  const payAction = { label: t('goToPay'), onClick: goToPay };

  const handleAdd = async (pick: HealthPick) => {
    const variant = chosen(pick);
    const added = await addOne(variant);
    if (added !== 'country_change' && added > 0) {
      toast.success(t('added', { name: pickLine(pick, variant) }), { action: payAction });
    }
  };

  /** «Comprar ahora»: la opción entra al carrito (si no estaba ya) y se va directo al pago. */
  const handleBuyNow = async (pick: HealthPick) => {
    const variant = chosen(pick);
    setBusy(true);
    try {
      if (missingFromCart([variant], cartItemsNow()).length > 0) {
        const added = await addOne(variant);
        // Otro país: sigue el diálogo «Vaciar y cambiar». Si no entró, el motivo ya se avisó.
        if (added === 'country_change' || added === 0) return;
      } else {
        rememberPurchase();
      }
      goToPay();
    } finally {
      setBusy(false);
    }
  };

  const buyableTop = top.filter((pick) => chosen(pick).canBuy);
  const canAddAll = !recommendationMode && buyableTop.length > 1 && buyableTop.length === top.length;

  /** Agrega un paquete en orden. `null` = el carrito es de otro país (sigue su diálogo). */
  const addBundle = async (bundle: HealthVariant[]): Promise<number[] | null> => {
    const added: number[] = [];
    for (const [index, variant] of bundle.entries()) {
      const outcome = await addOne(variant);
      if (outcome === 'country_change') {
        // Carrito de otro país: el diálogo «Vaciar y cambiar» recuerda todo el paquete.
        addPendingToCartCountryChange(
          bundlePendingAfterCountryChange(bundle, added, index).map((item) => ({
            productId: item.productId,
            quantity: 1,
          })),
        );
        return null;
      }
      added.push(outcome);
    }
    return added;
  };

  const handleAddAll = async () => {
    setBusy(true);
    try {
      const added = await addBundle(top.map(chosen));
      if (!added) return;
      const outcome = bundleAddOutcome(added);
      if (outcome === 'all') toast.success(t('bundleAdded'), { action: payAction });
      else if (outcome === 'partial') {
        toast.info(t('bundlePartial', { added: added.filter((n) => n > 0).length, total: added.length }), {
          action: payAction,
        });
      }
    } finally {
      setBusy(false);
    }
  };

  /**
   * «Comprar mis N opciones»: agrega las que todavía no están en el carrito (no duplica las
   * que la persona ya había agregado) y va al pago. Con al menos una en el carrito se sigue;
   * las que no entraron ya se avisaron una por una.
   */
  const handleBuyAll = async () => {
    const wanted = buyableTop.map(chosen);
    setBusy(true);
    try {
      const added = await addBundle(missingFromCart(wanted, cartItemsNow()));
      if (!added) return;
      const stillMissing = missingFromCart(wanted, cartItemsNow()).length;
      if (stillMissing === wanted.length) return;
      rememberPurchase();
      if (stillMissing > 0) {
        toast.info(t('bundlePartial', { added: wanted.length - stillMissing, total: wanted.length }));
      }
      goToPay();
    } finally {
      setBusy(false);
    }
  };

  const cartCount = storeCart?.itemCount ?? 0;
  const showNoAccount = !signedIn && retailConfig.data?.guestCheckout === true;

  // ── «Pídelos con tu distribuidor» ────────────────────────────────────────
  const listText = [
    sponsor ? t('listIntroSponsor', { name: sponsor.displayName }) : t('listIntro'),
    ...top.map((pick) => `• ${pickLine(pick, chosen(pick))}`),
    t('listOutro'),
  ].join('\n');

  const copyText = async (text: string, okMessage: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(okMessage);
    } catch {
      toast.error(t('copyError'));
    }
  };

  const handleSendList = () => {
    window.open(whatsappShareUrl(listText), '_blank', 'noopener,noreferrer');
  };

  // ── Compartir la evaluación (la liga conserva al distribuidor) ───────────
  const handleShare = async () => {
    const url = healthEvalUrl({
      origin: window.location.origin,
      language: lang,
      country: sessionCountry,
      sponsorNumber: result.sponsor?.number,
    });
    if (navigator.share) {
      try {
        await navigator.share({ title: t('shareTitle'), text: t('shareText'), url });
      } catch {
        // La persona cerró el diálogo de compartir: no es un error.
      }
      return;
    }
    await copyText(`${t('shareText')} ${url}`, t('linkCopied'));
  };

  const handleSendEmail = async () => {
    const value = email.trim();
    if (!value) {
      toast.error(t('emailRequired'));
      return;
    }
    if (!onSaveEmail) return;
    setSendingEmail(true);
    const ok = await onSaveEmail(value, name.trim() || undefined);
    setSendingEmail(false);
    if (ok) setShowEmailForm(false);
  };

  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 mx-auto max-w-3xl duration-500">
      <header>
        {sponsor && (
          <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-secondary/60 px-3 py-1.5 text-sm font-medium text-primary">
            <UserCircleIcon className="h-5 w-5" aria-hidden="true" />
            {tWelcome('attendedBy', { name: sponsor.displayName })}
          </p>
        )}
        <h1 className="text-balance text-3xl font-bold tracking-tight text-primary sm:text-4xl">
          {top.length === 0 ? t('emptyTitle') : top.length === 3 ? t('title') : t('titleFew')}
        </h1>
        <p className="mt-3 max-w-[60ch] text-base leading-relaxed text-gray-600 sm:text-lg">
          {top.length === 0 ? t('emptyBody') : t('subtitle')}
        </p>
      </header>

      {result.aiSummary && top.length > 0 && (
        <section className="mt-8 border-l-4 border-secondary pl-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-primary/80">{t('summaryTitle')}</h2>
          <p className="mt-2 max-w-[65ch] leading-relaxed text-gray-700">{result.aiSummary}</p>
        </section>
      )}

      {/* Las opciones */}
      {top.length > 0 && (
        <ol className="mt-8 space-y-4">
          {top.map((pick, index) => (
            <li key={pick.key}>
              <PickCard
                pick={pick}
                variant={chosen(pick)}
                optionLabel={t('option', { n: index + 1 })}
                flavorLabel={t('flavor')}
                addLabel={t('add')}
                buyNowLabel={t('buyNow')}
                askOnlyLabel={t('askOnly')}
                price={fmt(chosen(pick))}
                formatOption={(v) => v.variantLabel || v.productName}
                onSelect={(productId) => setSelection((s) => ({ ...s, [pick.key]: productId }))}
                onAdd={() => handleAdd(pick)}
                onBuyNow={() => handleBuyNow(pick)}
                adding={working}
                recommendationMode={recommendationMode}
              />
            </li>
          ))}
        </ol>
      )}

      {/* Modo compra: se compran aquí mismo, sin depender de nadie */}
      {!recommendationMode && buyableTop.length > 0 && (
        <section className="mt-8 rounded-2xl bg-primary p-6 text-primary-foreground sm:p-8">
          <h2 className="text-xl font-bold sm:text-2xl">{t('buyTitle')}</h2>
          <p className="mt-2 max-w-[55ch] text-primary-foreground/85">
            {t('buyBody')}
            {showNoAccount ? ` ${t('buyNoAccount')}` : ''}
          </p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <Button size="lg" variant="secondary" className="w-full" onClick={handleBuyAll} disabled={working}>
              {t('buyAll', { count: buyableTop.length })}
              <ArrowRightIcon className="h-5 w-5" />
            </Button>
            {canAddAll && (
              <Button
                size="lg"
                variant="outline"
                className="w-full border-white/40 bg-transparent text-primary-foreground hover:bg-white/10 hover:text-primary-foreground"
                onClick={handleAddAll}
                disabled={working}
              >
                <ShoppingCartIcon className="h-5 w-5" />
                {t('addAll', { count: top.length })}
              </Button>
            )}
          </div>
        </section>
      )}

      {/* Modo recomendación: se piden con el distribuidor */}
      {recommendationMode && (
        <section className="mt-8 rounded-2xl bg-primary p-6 text-primary-foreground sm:p-8">
          <h2 className="text-xl font-bold sm:text-2xl">{t('askTitle')}</h2>
          <p className="mt-2 max-w-[55ch] text-primary-foreground/85">
            {sponsor ? t('askBodySponsor', { name: sponsor.displayName }) : t('askBody')}
          </p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <Button
              size="lg"
              variant="secondary"
              className="w-full"
              onClick={handleSendList}
            >
              <ChatBubbleLeftRightIcon className="h-5 w-5" />
              {t('askWhatsapp')}
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="w-full border-white/40 bg-transparent text-primary-foreground hover:bg-white/10 hover:text-primary-foreground"
              onClick={() => copyText(listText, t('listCopied'))}
            >
              <ClipboardDocumentIcon className="h-5 w-5" />
              {t('askCopy')}
            </Button>
          </div>
        </section>
      )}

      {/* También te puede interesar */}
      {also.length > 0 && (
        <section className="mt-10">
          <h2 className="text-lg font-bold text-primary">{t('alsoTitle')}</h2>
          <ul className="mt-3 divide-y divide-gray-100 border-y border-gray-100">
            {also.map((pick) => {
              const variant = chosen(pick);
              return (
                <li key={pick.key} className="flex items-center gap-4 py-4">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gray-50 ring-1 ring-gray-100">
                    <ProductImage src={variant.productImage} name={pick.title} size={56} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold leading-snug text-gray-900">{pick.title}</p>
                    {pick.reason && <p className="mt-0.5 line-clamp-2 text-sm text-gray-500">{pick.reason}</p>}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="whitespace-nowrap font-semibold text-primary">{fmt(variant)}</p>
                    {variant.canBuy && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="mt-1"
                        onClick={() => handleAdd(pick)}
                        disabled={working}
                        aria-label={`${t('add')}: ${pick.title}`}
                      >
                        <ShoppingCartIcon className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Guardar por correo */}
      {onSaveEmail && top.length > 0 && (
        <section className="mt-10 rounded-2xl border border-gray-200 bg-white p-5">
          {!showEmailForm ? (
            <div className="flex flex-wrap items-center gap-4">
              <EnvelopeIcon className="h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <h2 className="font-semibold text-gray-900">{t('saveTitle')}</h2>
                <p className="text-sm text-gray-500">{t('saveSubtitle')}</p>
              </div>
              <Button variant="outline" onClick={() => setShowEmailForm(true)}>
                {t('saveBtn')}
              </Button>
            </div>
          ) : (
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                void handleSendEmail();
              }}
            >
              <h2 className="font-semibold text-gray-900">{t('emailFormTitle')}</h2>
              <Input
                type="text"
                autoComplete="name"
                aria-label={t('namePlaceholder')}
                placeholder={t('namePlaceholder')}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <Input
                type="email"
                autoComplete="email"
                required
                aria-label={t('emailPlaceholder')}
                placeholder={t('emailPlaceholder')}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <div className="grid grid-cols-[1fr_auto] gap-2">
                <Button type="submit" className="w-full" disabled={sendingEmail}>
                  {t('send')}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setShowEmailForm(false)}>
                  {t('cancel')}
                </Button>
              </div>
            </form>
          )}
        </section>
      )}

      <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
        <button
          type="button"
          onClick={handleShare}
          className="inline-flex items-center gap-2 font-medium text-primary hover:underline"
        >
          <ShareIcon className="h-4 w-4" aria-hidden="true" />
          {t('share')}
        </button>
        <button
          type="button"
          onClick={onRestart}
          className="inline-flex items-center gap-2 text-gray-500 hover:text-primary"
        >
          <ArrowPathIcon className="h-4 w-4" aria-hidden="true" />
          {t('restart')}
        </button>
      </div>

      <p className="mt-8 border-t border-gray-100 pt-4 text-xs leading-relaxed text-gray-500">{t(disclaimerKey)}</p>

      {/* Con algo en el carrito, el pago queda siempre a un toque */}
      {!recommendationMode && cartCount > 0 && (
        <div
          className="sticky bottom-4 z-10 mt-6 flex items-center justify-between gap-4 rounded-2xl border border-gray-200 bg-white p-3 pl-5 shadow-lg shadow-primary/10"
          aria-live="polite"
        >
          <p className="min-w-0 text-sm font-medium text-gray-800">{t('cartBar', { count: cartCount })}</p>
          <Button onClick={goToPay} disabled={working} className="shrink-0">
            {t('goToPay')}
            <ArrowRightIcon className="h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  );
}

function initials(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  return (words.length >= 2 ? words[0][0] + words[1][0] : name.slice(0, 2)).toUpperCase();
}

/** Foto del producto; sin foto (o si falla), monograma de marca: se ve intencional, no roto. */
function ProductImage({ src, name, size }: { src?: string; name: string; size: number }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (src && failedSrc !== src) {
    return (
      <Image
        src={src}
        alt={name}
        width={size}
        height={size}
        className="h-full w-full object-cover"
        onError={() => setFailedSrc(src)}
      />
    );
  }
  return (
    <div className="flex h-full w-full items-center justify-center bg-primary">
      <span className="text-lg font-bold tracking-wide text-primary-foreground/90">{initials(name)}</span>
    </div>
  );
}

function PickCard({
  pick,
  variant,
  optionLabel,
  flavorLabel,
  addLabel,
  buyNowLabel,
  askOnlyLabel,
  price,
  formatOption,
  onSelect,
  onAdd,
  onBuyNow,
  adding,
  recommendationMode,
}: {
  pick: HealthPick;
  variant: HealthVariant;
  optionLabel: string;
  flavorLabel: string;
  addLabel: string;
  buyNowLabel: string;
  askOnlyLabel: string;
  price: string;
  formatOption: (variant: HealthVariant) => string;
  onSelect: (productId: string) => void;
  onAdd: () => void;
  onBuyNow: () => void;
  adding: boolean;
  recommendationMode: boolean;
}) {
  return (
    <article className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
      <div className="flex gap-4">
        <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gray-50 ring-1 ring-gray-100 sm:h-28 sm:w-28">
          <ProductImage src={variant.productImage} name={pick.title} size={112} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary/70">{optionLabel}</p>
          <h3 className="mt-0.5 text-lg font-bold leading-snug text-gray-900 sm:text-xl">{pick.title}</h3>
          {pick.categoryName && <p className="text-sm text-gray-500">{pick.categoryName}</p>}
          <p className="mt-2 whitespace-nowrap text-lg font-bold text-primary">{price}</p>
        </div>
      </div>

      {pick.reason && <p className="mt-4 max-w-[65ch] leading-relaxed text-gray-700">{pick.reason}</p>}

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        {pick.variants.length > 1 ? (
          <label className="block min-w-0 sm:w-56">
            <span className="mb-1 block text-xs font-medium text-gray-600">{flavorLabel}</span>
            <Select value={variant.productId} onValueChange={onSelect}>
              <SelectTrigger className="w-full" aria-label={`${flavorLabel}: ${pick.title}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {pick.variants.map((option) => (
                  <SelectItem key={option.productId} value={option.productId}>
                    {formatOption(option)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
        ) : (
          <span />
        )}

        {variant.canBuy ? (
          // En celular «Comprar ahora» va arriba; en pantalla ancha, a la derecha.
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button variant="outline" onClick={onAdd} disabled={adding} className="w-full sm:w-auto">
              <ShoppingCartIcon className="h-5 w-5" />
              {addLabel}
            </Button>
            <Button onClick={onBuyNow} disabled={adding} className="w-full sm:w-auto">
              {buyNowLabel}
              <ArrowRightIcon className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          !recommendationMode && <p className="text-sm font-medium text-gray-500">{askOnlyLabel}</p>
        )}
      </div>
    </article>
  );
}
