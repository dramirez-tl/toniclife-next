// Factura «a otro nombre» (caja 2.7.0, mig 240 del API): sus datos se capturaron solo para esa
// factura. Al corregirla desde Contabilidad se corrigen ESOS datos; la ficha del cliente, que es
// de otra persona, ni se lee ni se toca.

import { isValidEmail, isValidRfc, isValidZip, type InvoiceReceiverInput } from '@/types/billing';

/** Lo que se edita en pantalla: todo texto, sin nulos. */
export type OtherNameForm = Record<keyof InvoiceReceiverInput, string>;

export function otherNameFormFrom(receiver: InvoiceReceiverInput): OtherNameForm {
  return {
    rfc: receiver.rfc ?? '',
    legalName: receiver.legalName ?? '',
    fiscalRegime: receiver.fiscalRegime ?? '',
    postalCode: receiver.postalCode ?? '',
    cfdiUse: receiver.cfdiUse ?? '',
    email: receiver.email ?? '',
  };
}

/** Primer dato que falta o está mal; `null` = se puede timbrar. */
export function otherNameProblem(form: OtherNameForm): string | null {
  if (!isValidRfc(form.rfc)) return 'El RFC lleva 12 o 13 caracteres.';
  if (!form.legalName.trim()) return 'Falta la razón social.';
  if (!form.fiscalRegime) return 'Falta el régimen fiscal.';
  if (!form.cfdiUse) return 'Falta el uso de CFDI.';
  if (!isValidZip(form.postalCode)) return 'El código postal lleva 5 dígitos.';
  if (form.email.trim() && !isValidEmail(form.email)) return 'El correo no es válido.';
  return null;
}

/** Lo que se manda al API. */
export function otherNameReceiver(form: OtherNameForm): InvoiceReceiverInput {
  return {
    rfc: form.rfc.trim().toUpperCase(),
    legalName: form.legalName.trim().toUpperCase(),
    fiscalRegime: form.fiscalRegime,
    postalCode: form.postalCode.trim(),
    cfdiUse: form.cfdiUse,
    ...(form.email.trim() ? { email: form.email.trim() } : {}),
  };
}
