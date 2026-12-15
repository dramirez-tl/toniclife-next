// customer-succession.ts — Sucesión de titular de un número de distribuidor
// (API: /customers/:id/succession…, permiso customers:succession, mig 237).

export type SuccessionReasonCode = 'death' | 'other';

/** Algo que impide aplicar la sucesión (lo decide el servidor). */
export interface SuccessionBlocker {
  code: string;
  message: string;
}

/** Un renglón de «lo que se quita»: cuántos hay hoy (o 1/0 = tiene / no tiene). */
export interface SuccessionRemovalItem {
  key: string;
  label: string;
  count: number;
}

export interface SuccessionHistoryItem {
  id: string;
  appliedAt: string;
  reasonCode: string;
  eventDate: string | null;
  relationship: string;
  reason: string;
  previousHolderName: string;
  newHolderName: string;
  appliedBy: { id: string; name: string } | null;
  hasFile: boolean;
}

export interface SuccessionPreview {
  customer: {
    id: string;
    customerNumber: string | null;
    fullName: string;
    customerType: string | null;
    status: string | null;
  };
  blockers: SuccessionBlocker[];
  removes: SuccessionRemovalItem[];
  history: SuccessionHistoryItem[];
}

/** Qué pasó con el acceso de quien recibe. */
export type SuccessionAccessOutcome = 'invite_sent' | 'invite_failed' | 'no_email' | 'not_requested';

export interface SuccessionResult {
  successionId: string;
  appliedAt: string;
  customerNumber: string | null;
  access: SuccessionAccessOutcome;
}

export interface SuccessionFileUrl {
  url: string;
  expiresAt: string;
  mimeType: string;
}

/** Un campo por corregir (lo contesta el servidor en 400 SUCCESSION_INVALID). */
export interface SuccessionProblem {
  field: string;
  message: string;
}

/** La captura de la pantalla: todo texto, como viaja en el formulario. */
export interface SuccessionFormValues {
  reasonCode: SuccessionReasonCode;
  eventDate: string;
  relationship: string;
  reason: string;
  confirmNumber: string;
  firstName: string;
  lastName: string;
  mothersLastName: string;
  dateOfBirth: string;
  curp: string;
  email: string;
  phone: string;
  nationality: string;
  maritalStatus: string;
  postalCode: string;
  identificationType: string;
  ineNumber: string;
  removeAddresses: boolean;
  sendAccessInvite: boolean;
}
