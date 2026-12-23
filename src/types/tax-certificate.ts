// tax-certificate.ts - Lectura de la Constancia de Situación Fiscal (PDF) de un distribuidor.
// Espejo del API (POST /customers/payment-readiness/:customerId/tax-certificate/read).
// El servidor solo LEE: no guarda el archivo ni cambia datos.

import type { PaymentDocumentStatus } from '@/types/treasury-readiness';

export type TaxDocumentKind =
  | 'constancia_situacion_fiscal'
  | 'cedula_identificacion_fiscal'
  | 'opinion_cumplimiento'
  | 'identificacion_oficial'
  | 'comprobante_domicilio'
  | 'estado_cuenta'
  | 'otro';

export interface TaxCertificateRegime {
  /** Clave del catálogo del SAT, o null si no se pudo identificar. */
  code: string | null;
  name: string;
  startDate: string | null;
}

export interface TaxCertificateData {
  personType: 'fisica' | 'moral' | null;
  rfc: string | null;
  curp: string | null;
  /** Como va en un comprobante: «NOMBRE(S) APELLIDOS», o la razón social de una empresa. */
  name: string | null;
  firstNames: string | null;
  firstLastName: string | null;
  secondLastName: string | null;
  capitalRegime: string | null;
  zipCode: string | null;
  /** Domicilio registrado en una línea (solo para cotejar a la vista). */
  address: string | null;
  taxpayerStatus: string | null;
  /** AAAA-MM-DD. */
  issueDate: string | null;
  issuePlace: string | null;
  idCif: string | null;
  startOfOperations: string | null;
  /** Regímenes vigentes. */
  regimes: TaxCertificateRegime[];
}

/** Comprobaciones del sistema (no del lector). null = no se pudo comprobar. */
export interface TaxCertificateChecks {
  rfcValid: boolean | null;
  rfcReason: 'FORMAT' | 'CHECK_DIGIT' | 'GENERIC' | null;
  curpValid: boolean | null;
  rfcMatchesCurp: boolean | null;
  zipValid: boolean | null;
  /** El nombre de la constancia es el de la cuenta. */
  nameMatchesAccount: boolean | null;
  /** La CURP de la constancia es la de la cuenta. */
  curpMatchesAccount: boolean | null;
  issuedDaysAgo: number | null;
  /** Estatus en el padrón = ACTIVO. */
  active: boolean | null;
}

export interface TaxCertificateReading {
  /** Es una Constancia de Situación Fiscal del SAT. */
  recognized: boolean;
  documentKind: TaxDocumentKind;
  documentKindLabel: string;
  /** Comentario corto del lector. */
  notes: string | null;
  /** Se puede usar para llenar el formulario. */
  usable: boolean;
  data: TaxCertificateData | null;
  checks: TaxCertificateChecks | null;
  /** Motivos por los que NO debe usarse. */
  problems: string[];
  /** Cosas que revisar antes de guardar. */
  warnings: string[];
  /** ¿Ese PDF se puede guardar como la constancia de su expediente? */
  evidence: {
    canStore: boolean;
    /** `validated`: ya tiene una validada. `not_required`: a su país no se le pide. */
    reason: 'validated' | 'not_required' | null;
    status: PaymentDocumentStatus;
  };
  reader: { model: string; durationMs: number };
}
