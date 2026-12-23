import { describe, expect, it } from 'vitest';
import {
  appliedLabels,
  certificatePatch,
  certificateRows,
  evidenceNote,
  isCompanyCertificate,
  issuedLabel,
  joinLabels,
  longDate,
  needsOwnerConfirmation,
  readerErrorMessage,
} from './tax-certificate';
import type { PayrollReceiverDraft } from './payroll-receiver';
import type { TaxCertificateData, TaxCertificateReading } from '@/types/tax-certificate';

// Identidades inventadas para la prueba (no son de nadie).
const RFC = 'PEGJ850315AB1';
const CURP = 'PEGJ850315MDFRRN09';

const data = (over: Partial<TaxCertificateData> = {}): TaxCertificateData => ({
  personType: 'fisica',
  rfc: RFC,
  curp: CURP,
  name: 'JUANA PEREZ GARCIA',
  firstNames: 'JUANA',
  firstLastName: 'PEREZ',
  secondLastName: 'GARCIA',
  capitalRegime: null,
  zipCode: '37000',
  address: 'CALLE DE PRUEBA 100, CENTRO, LEON, GUANAJUATO',
  taxpayerStatus: 'ACTIVO',
  issueDate: '2026-12-05',
  issuePlace: 'LEON, GUANAJUATO',
  idCif: '12345678901',
  startOfOperations: '2015-02-01',
  regimes: [{ code: '605', name: 'Sueldos y Salarios e Ingresos Asimilados a Salarios', startDate: '2015-02-01' }],
  ...over,
});

const empty: PayrollReceiverDraft = { name: '', rfc: '', curp: '', zipCode: '' };

const reading = (over: Partial<TaxCertificateReading> = {}): TaxCertificateReading => ({
  recognized: true,
  documentKind: 'constancia_situacion_fiscal',
  documentKindLabel: 'Constancia de Situación Fiscal',
  notes: null,
  usable: true,
  data: data(),
  checks: {
    rfcValid: true,
    rfcReason: null,
    curpValid: true,
    rfcMatchesCurp: true,
    zipValid: true,
    nameMatchesAccount: true,
    curpMatchesAccount: true,
    issuedDaysAgo: 17,
    active: true,
  },
  problems: [],
  warnings: [],
  evidence: { canStore: true, reason: null, status: null },
  reader: { model: 'claude-sonnet-5-6', durationMs: 4200 },
  ...over,
});

const states = (rows: ReturnType<typeof certificateRows>) => Object.fromEntries(rows.map((r) => [r.field, r.state]));

describe('qué se copia al formulario', () => {
  it('con el formulario vacío llena los cuatro datos, en el orden del formulario', () => {
    const rows = certificateRows(data(), empty, { canEditName: true });

    expect(rows.map((r) => r.field)).toEqual(['name', 'rfc', 'curp', 'zipCode']);
    expect(states(rows)).toEqual({ name: 'fill', rfc: 'fill', curp: 'fill', zipCode: 'fill' });
    expect(certificatePatch(rows)).toEqual({ name: 'JUANA PEREZ GARCIA', rfc: RFC, curp: CURP, zipCode: '37000' });
    expect(joinLabels(appliedLabels(rows))).toBe('nombre, RFC, CURP y código postal');
  });

  it('lo que ya dice lo mismo no se toca; lo distinto se sustituye y dice qué había', () => {
    const draft: PayrollReceiverDraft = { name: 'Juana Pérez García', rfc: 'PEGJ850315AB2', curp: CURP, zipCode: '' };

    const rows = certificateRows(data(), draft, { canEditName: true });

    expect(states(rows)).toEqual({ name: 'same', rfc: 'replace', curp: 'same', zipCode: 'fill' });
    expect(rows.find((r) => r.field === 'rfc')?.current).toBe('PEGJ850315AB2');
    expect(certificatePatch(rows)).toEqual({ rfc: RFC, zipCode: '37000' });
    expect(joinLabels(appliedLabels(rows))).toBe('RFC y código postal');
  });

  it('lo que no se leyó no borra lo capturado', () => {
    const draft: PayrollReceiverDraft = { ...empty, curp: CURP, zipCode: '37000' };

    const rows = certificateRows(data({ curp: null, zipCode: null }), draft, { canEditName: true });

    expect(states(rows)).toMatchObject({ curp: 'missing', zipCode: 'missing' });
    expect(certificatePatch(rows)).toEqual({ name: 'JUANA PEREZ GARCIA', rfc: RFC });
  });

  it('un código postal incompleto no se copia', () => {
    const rows = certificateRows(data({ zipCode: '370' }), empty, { canEditName: true });

    expect(states(rows).zipCode).toBe('missing');
    expect(certificatePatch(rows)).not.toHaveProperty('zipCode');
  });

  it('si el servidor no admite capturar el nombre, el nombre no se copia', () => {
    const rows = certificateRows(data(), empty, { canEditName: false });

    expect(states(rows).name).toBe('skip');
    expect(certificatePatch(rows)).toEqual({ rfc: RFC, curp: CURP, zipCode: '37000' });
  });

  it('la constancia de una empresa no llena el recibo de una persona', () => {
    const company = data({
      personType: 'moral',
      rfc: 'TPR200101AB3',
      curp: null,
      name: 'TIENDA DE PRUEBA',
      capitalRegime: 'SA DE CV',
    });

    const rows = certificateRows(company, empty, { canEditName: true });

    expect(isCompanyCertificate(company)).toBe(true);
    expect(isCompanyCertificate(data())).toBe(false);
    expect(states(rows)).toEqual({ name: 'skip', rfc: 'skip', curp: 'skip', zipCode: 'skip' });
    expect(certificatePatch(rows)).toEqual({});
    expect(joinLabels(appliedLabels(rows))).toBe('');
  });

  it('un RFC de 12 se trata como empresa aunque el lector no lo haya dicho', () => {
    expect(isCompanyCertificate(data({ personType: null, rfc: 'TPR200101AB3' }))).toBe(true);
  });
});

describe('cuándo hay que confirmar que la constancia es de ese distribuidor', () => {
  it('otro nombre u otra CURP ⇒ confirmar; sin con qué comparar ⇒ no', () => {
    const checks = reading().checks!;

    expect(needsOwnerConfirmation(reading())).toBe(false);
    expect(needsOwnerConfirmation(reading({ checks: { ...checks, nameMatchesAccount: false } }))).toBe(true);
    expect(needsOwnerConfirmation(reading({ checks: { ...checks, curpMatchesAccount: false } }))).toBe(true);
    expect(
      needsOwnerConfirmation(reading({ checks: { ...checks, nameMatchesAccount: null, curpMatchesAccount: null } })),
    ).toBe(false);
    expect(needsOwnerConfirmation(reading({ checks: null }))).toBe(false);
  });
});

describe('textos', () => {
  it('la fecha de emisión se lee sin cambiar de día por la zona horaria', () => {
    expect(longDate('2026-12-05')).toBe('5 de diciembre de 2026');
    expect(longDate('2026-01-31')).toBe('31 de enero de 2026');
    expect(longDate('05/12/2026')).toBe('');
    expect(longDate(null)).toBe('');
    expect(issuedLabel('2026-12-05', 17)).toBe('5 de diciembre de 2026 · hace 17 días');
    expect(issuedLabel('2026-12-22', 0)).toBe('22 de diciembre de 2026 · hoy');
    expect(issuedLabel('2026-12-21', 1)).toBe('21 de diciembre de 2026 · ayer');
    expect(issuedLabel('2027-01-05', -14)).toBe('5 de enero de 2027');
    expect(issuedLabel(null, null)).toBe('');
  });

  it('dice qué pasa con el PDF en cada caso', () => {
    expect(evidenceNote({ canStore: true, reason: null, status: null })).toContain('como su constancia');
    expect(evidenceNote({ canStore: true, reason: null, status: 'rejected' })).toContain('sustituye a la constancia que hoy tiene (rechazada)');
    expect(evidenceNote({ canStore: false, reason: 'validated', status: 'validated' })).toContain('no la sustituye y no se guarda');
    expect(evidenceNote({ canStore: false, reason: 'not_required', status: null })).toContain('A su país no se le pide');
  });

  it('el error de la lectura sale en palabras de quien captura', () => {
    const http = (status: number, data: unknown) => ({ response: { status, data } });

    expect(readerErrorMessage(new Error('Network Error'))).toContain('No hubo respuesta del servidor');
    expect(
      readerErrorMessage(
        http(400, { code: 'TRS_DOC_TYPE', message: 'Para leerla, sube la constancia en PDF, tal como la entrega el SAT.', field: 'taxId' }),
      ),
    ).toBe('Para leerla, sube la constancia en PDF, tal como la entrega el SAT.');
    expect(readerErrorMessage(http(403, { message: 'Forbidden resource' }))).toContain('no tiene permiso');
    expect(readerErrorMessage(http(413, { message: 'File too large' }))).toBe('El archivo pesa más de 10 MB.');
    expect(readerErrorMessage(http(404, { message: 'Cannot POST /api/v1/customers/payment-readiness/x/tax-certificate/read' }))).toContain(
      'todavía no trae la lectura',
    );
    expect(readerErrorMessage(http(404, { message: 'Distribuidor no encontrado' }))).toBe('Distribuidor no encontrado');
    expect(readerErrorMessage(http(500, { message: 'Internal server error' }))).toContain('No se pudo leer la constancia');
    expect(readerErrorMessage(http(502, {}))).toContain('No se pudo leer la constancia');
  });
});
