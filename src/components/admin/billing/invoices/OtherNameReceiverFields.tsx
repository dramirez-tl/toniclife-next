'use client';

// OtherNameReceiverFields — Datos de una factura «a otro nombre», para corregirlos al reintentar
// el timbrado o al sustituirla. Son solo de esa factura: no se guardan en la ficha del cliente.

import { useId, type ReactNode } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { useCfdiUses, useFiscalRegimes } from '@/hooks/useBilling';
import { rfcPersonType, satCatalogOptions } from '@/types/billing';
import { otherNameProblem, type OtherNameForm } from './other-name-receiver';

interface Props {
  value: OtherNameForm;
  onChange: (patch: Partial<OtherNameForm>) => void;
  disabled?: boolean;
}

export function OtherNameReceiverFields({ value, onChange, disabled = false }: Props) {
  const id = useId();
  const { data: regimes } = useFiscalRegimes(rfcPersonType(value.rfc) ?? undefined);
  const { data: uses } = useCfdiUses(value.fiscalRegime || undefined);
  const problem = otherNameProblem(value);

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Esta factura va a otro nombre. Lo que corrijas aquí es solo para ella: los datos fiscales del cliente no cambian.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="RFC" htmlFor={`${id}-rfc`}>
          <Input
            id={`${id}-rfc`}
            value={value.rfc}
            onChange={(e) => onChange({ rfc: e.target.value.toUpperCase() })}
            maxLength={13}
            className="font-mono uppercase"
            disabled={disabled}
          />
        </FormField>
        <FormField label="Código postal fiscal" htmlFor={`${id}-cp`}>
          <Input
            id={`${id}-cp`}
            value={value.postalCode}
            onChange={(e) => onChange({ postalCode: e.target.value.replace(/\D/g, '').slice(0, 5) })}
            inputMode="numeric"
            className="font-mono"
            disabled={disabled}
          />
        </FormField>
        <FormField label="Razón social (como en el SAT)" htmlFor={`${id}-nombre`} className="sm:col-span-2">
          <Input
            id={`${id}-nombre`}
            value={value.legalName}
            onChange={(e) => onChange({ legalName: e.target.value })}
            maxLength={254}
            disabled={disabled}
          />
        </FormField>
        <FormField label="Régimen fiscal">
          <SearchableSelect
            options={satCatalogOptions(regimes)}
            value={value.fiscalRegime}
            // Los usos válidos dependen del régimen: al cambiarlo se vuelve a elegir.
            onChange={(v) => onChange({ fiscalRegime: v, cfdiUse: '' })}
            showAllOption={false}
            placeholder="Elegir régimen…"
            className="w-full"
            disabled={disabled}
          />
        </FormField>
        <FormField label="Uso de CFDI">
          <SearchableSelect
            options={satCatalogOptions(uses)}
            value={value.cfdiUse}
            onChange={(v) => onChange({ cfdiUse: v })}
            showAllOption={false}
            placeholder={value.fiscalRegime ? 'Elegir uso…' : 'Primero el régimen'}
            className="w-full"
            disabled={disabled}
          />
        </FormField>
        <FormField label="Correo de quien recibe la factura (opcional)" htmlFor={`${id}-correo`} className="sm:col-span-2">
          <Input
            id={`${id}-correo`}
            type="email"
            value={value.email}
            onChange={(e) => onChange({ email: e.target.value })}
            disabled={disabled}
          />
        </FormField>
      </div>
      {problem && (
        <p className="text-xs text-destructive" role="status">
          {problem}
        </p>
      )}
    </div>
  );
}

function FormField({ label, htmlFor, className, children }: { label: string; htmlFor?: string; className?: string; children: ReactNode }) {
  return (
    <div className={className}>
      <Label htmlFor={htmlFor} className="mb-1 block text-xs text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  );
}
