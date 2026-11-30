'use client';

// ReceiverContactCard — teléfono y correo del distribuidor en el panel «Datos fiscales para
// timbrar»: para llamarle o escribirle y pedirle sus datos (Tesorería, 28-nov-2026) y, desde el
// 29-nov-2026, para CORREGIRLOS ahí mismo ("estaría genial que dejara actualizar su correo y
// número de teléfono y lada"): quien platica con el distribuidor ya no tiene que ir a su ficha.
//
// Guarda por la ruta del panel (PUT /billing/payroll-receivers/:id/contact, permiso
// customers:update). El correo es también el de su cuenta de acceso: se avisa antes de guardar.

import { useState } from 'react';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useUpdateReceiverContact } from '@/hooks/usePayrollReceiver';
import {
  RECEIVER_DIAL_OPTIONS,
  contactDraftChanges,
  contactDraftErrors,
  contactDraftFrom,
  hasContact,
  hasContactChanges,
  readContactSaveError,
  receiverContactLinks,
  type ReceiverContactDraft,
} from '@/lib/treasury/receiver-contact';
import type { PayrollReceiver } from '@/types/payroll-receiver';

const action = 'text-xs font-medium text-[#3E667D] hover:underline';
const missing = <span className="font-normal italic text-gray-400">Sin capturar</span>;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5 text-sm">
      <dt className="shrink-0 text-gray-500">{label}</dt>
      <dd className="min-w-0 break-words text-right font-medium text-gray-900">{children}</dd>
    </div>
  );
}

interface ReceiverContactCardProps {
  receiver: PayrollReceiver;
  /** Puede corregir el correo y el teléfono (permiso customers:update). */
  canEdit: boolean;
}

export function ReceiverContactCard({ receiver, canEdit }: ReceiverContactCardProps) {
  const save = useUpdateReceiverContact();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ReceiverContactDraft>(() =>
    contactDraftFrom(receiver.contact, receiver.countryCode),
  );
  const [serverError, setServerError] = useState<{ message: string; field: 'email' | 'phone' | null } | null>(null);

  if (!receiver.contact) return null;
  const links = receiverContactLinks(receiver.contact, receiver.countryCode);
  const { phone, email } = links;
  const dialLabel = receiver.contact.phoneCountryCode ? `+${receiver.contact.phoneCountryCode}` : null;

  const copy = async (value: string, what: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${what} copiado.`);
    } catch {
      toast.error(`No se pudo copiar el ${what.toLowerCase()}.`);
    }
  };

  const open = () => {
    setDraft(contactDraftFrom(receiver.contact, receiver.countryCode));
    setServerError(null);
    setEditing(true);
  };

  const errors = contactDraftErrors(draft);
  const changes = contactDraftChanges(draft, receiver.contact, receiver.countryCode);
  const dirty = hasContactChanges(changes);
  const emailChanges = changes.email !== undefined;

  const submit = async () => {
    if (!dirty || errors.email || errors.phone) return;
    setServerError(null);
    try {
      const result = await save.mutateAsync({ customerId: receiver.customerId, input: changes });
      toast.success(result.changedLabel ? `Se actualizó: ${result.changedLabel}.` : 'No había nada que cambiar.');
      setEditing(false);
    } catch (err) {
      const info = readContactSaveError(err);
      setServerError(info);
      toast.error(info.message);
    }
  };

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">Para contactarlo</h3>
        {canEdit && !editing && (
          <button type="button" onClick={open} className={action}>
            {hasContact(links) ? 'Editar' : 'Capturar'}
          </button>
        )}
      </div>

      {editing ? (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div>
            <Label htmlFor="receiver-contact-phone" className="mb-1 block text-xs text-gray-600">
              Teléfono
            </Label>
            <div className="flex gap-2">
              <select
                aria-label="Lada del país"
                value={draft.dial}
                onChange={(e) => {
                  setDraft((d) => ({ ...d, dial: e.target.value }));
                  setServerError(null);
                }}
                disabled={save.isPending}
                className="h-9 shrink-0 rounded-md border border-input bg-background px-2 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
              >
                {RECEIVER_DIAL_OPTIONS.map((o) => (
                  <option key={o.dial} value={o.dial}>
                    {o.label}
                  </option>
                ))}
              </select>
              <Input
                id="receiver-contact-phone"
                type="tel"
                inputMode="numeric"
                autoComplete="off"
                value={draft.phone}
                onChange={(e) => {
                  setDraft((d) => ({ ...d, phone: e.target.value }));
                  setServerError(null);
                }}
                disabled={save.isPending}
                placeholder="Número sin la lada"
                aria-invalid={!!errors.phone || serverError?.field === 'phone'}
                className="font-mono"
              />
            </div>
            <p className={`mt-1 text-xs ${errors.phone || serverError?.field === 'phone' ? 'text-red-700' : 'text-gray-500'}`}>
              {errors.phone ??
                (serverError?.field === 'phone'
                  ? serverError.message
                  : 'Solo el número (10 dígitos; 8 en Guatemala). La lada es la del país del celular, no la de donde vive.')}
            </p>
          </div>

          <div>
            <Label htmlFor="receiver-contact-email" className="mb-1 block text-xs text-gray-600">
              Correo
            </Label>
            <Input
              id="receiver-contact-email"
              type="email"
              autoComplete="off"
              value={draft.email}
              onChange={(e) => {
                setDraft((d) => ({ ...d, email: e.target.value }));
                setServerError(null);
              }}
              disabled={save.isPending}
              placeholder="nombre@dominio.com"
              aria-invalid={!!errors.email || serverError?.field === 'email'}
            />
            <p className={`mt-1 text-xs ${errors.email || serverError?.field === 'email' ? 'text-red-700' : 'text-gray-500'}`}>
              {errors.email ??
                (serverError?.field === 'email' ? serverError.message : 'Es también el correo con el que entra a su cuenta.')}
            </p>
            {emailChanges && !errors.email && (
              <p className="mt-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs text-amber-900">
                Al guardar, el distribuidor va a entrar a su cuenta con el correo nuevo ({changes.email}). Confírmalo con él antes de cambiarlo.
              </p>
            )}
          </div>

          {serverError && !serverError.field && <p className="text-xs text-red-700">{serverError.message}</p>}

          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setEditing(false)} disabled={save.isPending}>
              Cancelar
            </Button>
            <Button type="submit" size="sm" disabled={!dirty || !!errors.email || !!errors.phone || save.isPending}>
              {save.isPending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden />}
              Guardar contacto
            </Button>
          </div>
        </form>
      ) : hasContact(links) ? (
        <dl className="divide-y divide-gray-100">
          <Row label="Teléfono">
            {phone ? (
              <span className="inline-flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
                {dialLabel && <span className="font-mono text-xs font-normal text-gray-500">{dialLabel}</span>}
                {links.phoneHref ? (
                  <a href={links.phoneHref} className="font-mono hover:underline">
                    {phone}
                  </a>
                ) : (
                  <span className="font-mono">{phone}</span>
                )}
                {links.whatsappHref && (
                  <a href={links.whatsappHref} target="_blank" rel="noreferrer" className={action}>
                    WhatsApp
                  </a>
                )}
                <button type="button" onClick={() => void copy(phone, 'Teléfono')} className={action}>
                  Copiar
                </button>
              </span>
            ) : (
              missing
            )}
          </Row>
          <Row label="Correo">
            {email ? (
              <span className="inline-flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
                {links.emailHref ? (
                  <a href={links.emailHref} className="break-all hover:underline">
                    {email}
                  </a>
                ) : (
                  <span className="break-all">{email}</span>
                )}
                <button type="button" onClick={() => void copy(email, 'Correo')} className={action}>
                  Copiar
                </button>
              </span>
            ) : (
              missing
            )}
          </Row>
        </dl>
      ) : (
        <p className="text-sm text-gray-600">
          Su cuenta no tiene teléfono ni correo. Búscalo por medio de su patrocinador o de su CEDEA
          {canEdit ? ' y captúralos aquí cuando los tengas.' : '.'}
        </p>
      )}

      {!editing && !receiver.ready && (
        <p className="mt-2 text-xs text-gray-500">
          Pídele su Constancia de Situación Fiscal: de ahí salen el RFC, la CURP y el código postal.
        </p>
      )}
    </section>
  );
}

export default ReceiverContactCard;
