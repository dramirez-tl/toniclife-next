// RetailSponsorBox — «¿Quién te atendió?» del paso Datos (venta al público, 29-dic-2026).
//
// Quien compra como público puede escribir el número del distribuidor que lo atendió. Llega
// lleno con el de la liga de la Evaluación de salud. Es OPCIONAL y nunca detiene la compra:
// si el número no es de un distribuidor activo se avisa aquí mismo y se puede continuar.
// A quién se le anota la venta lo decide el API. La lógica vive en lib/checkout/retail-sponsor;
// aquí solo va la pantalla. No es un <form>: vive dentro del formulario de «Datos».
'use client';

import { CheckCircleIcon, UserCircleIcon } from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useSponsorLookup } from '@/hooks/useQuiz';
import { sponsorLookupState, sponsorNumberInput, type RetailSponsorDraft } from '@/lib/checkout/retail-sponsor';
import { normalizeSponsorNumber } from '@/lib/health/sponsor';

interface RetailSponsorBoxProps {
  draft: RetailSponsorDraft;
  onChange: (draft: RetailSponsorDraft) => void;
  /** El cliente ya quedó ligado a un distribuidor: se le muestra y no se pregunta. */
  boundName?: string | null;
}

export function RetailSponsorBox({ draft, onChange, boundName }: RetailSponsorBoxProps) {
  const t = useTranslations('checkout.retailSponsor');
  const number = normalizeSponsorNumber(draft.input);
  // Se consulta cuando la persona deja de escribir, no en cada tecla.
  const settledNumber = useDebouncedValue(number, 500);
  const lookup = useSponsorLookup(boundName ? null : settledNumber);
  const state = sponsorLookupState({
    number,
    pending: number !== settledNumber || lookup.isFetching,
    failed: lookup.isError,
    valid: lookup.data?.valid,
  });

  if (boundName) {
    return (
      <div className="pt-4 border-t border-gray-200">
        <div className="flex items-start gap-3 rounded-lg border border-[#a7c1e2]/30 bg-[#C8DDF2]/10 p-4" role="status">
          <UserCircleIcon aria-hidden="true" className="h-6 w-6 flex-shrink-0 text-[#3E667D]" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-gray-900">{t('attendedBy', { name: boundName })}</p>
            <p className="mt-0.5 text-xs text-gray-500">{t('boundNote')}</p>
          </div>
        </div>
      </div>
    );
  }

  const foundName = state === 'found' ? lookup.data?.displayName || draft.fromLink?.displayName || '' : '';

  return (
    <div className="pt-4 border-t border-gray-200 space-y-1.5">
      <Label htmlFor="checkout-retail-sponsor">
        {t('label')} <span className="font-normal text-gray-500">{t('optional')}</span>
      </Label>
      <Input
        id="checkout-retail-sponsor"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={draft.input}
        placeholder={t('placeholder')}
        aria-describedby="checkout-retail-sponsor-help"
        onChange={(e) => onChange({ ...draft, input: sponsorNumberInput(e.target.value) })}
        onKeyDown={(e) => {
          // Enter no envía el formulario de «Datos» a medias.
          if (e.key === 'Enter') e.preventDefault();
        }}
        className="sm:max-w-xs"
      />
      <div id="checkout-retail-sponsor-help" aria-live="polite" className="min-h-5 text-sm">
        {state === 'empty' && <p className="text-xs text-gray-500">{t('hint')}</p>}
        {state === 'checking' && <p className="text-xs text-gray-500">{t('checking')}</p>}
        {state === 'found' && (
          <p className="inline-flex items-center gap-1.5 font-medium text-[#2f5165]">
            <CheckCircleIcon aria-hidden="true" className="h-5 w-5 flex-shrink-0" />
            {foundName ? t('attendedBy', { name: foundName }) : t('found')}
          </p>
        )}
        {state === 'not_found' && <p className="text-amber-700">{t('notFound')}</p>}
        {state === 'unknown' && <p className="text-xs text-gray-500">{t('unknown')}</p>}
      </div>
    </div>
  );
}
