import { describe, expect, it } from 'vitest';
import {
  buttonFile,
  canSendCampaigns,
  centralToIso,
  durationLabel,
  excludedLines,
  formKey,
  formProblem,
  isoToCentralInput,
  leftOut,
  localPreview,
  minutesToSend,
  parseEmails,
  percentLabel,
} from './email-campaign';
import type { EmailCampaignForm } from '@/types/emailCampaign';

const form: EmailCampaignForm = {
  name: 'Recalibra',
  subject: 'Asunto',
  preheader: '',
  body: '',
  imageAlt: '',
  backgroundColor: '#014F83',
  buttons: [{ kind: 'file', label: 'Descargar PDF', filePath: 'a.pdf', fileName: 'a.pdf', fileSize: 10 }],
  audience: { countries: ['MX', 'FN'], activityDays: 90, extraEmails: ['uno@x.mx'] },
  hourlyLimit: 1500,
};

describe('archivos de los botones', () => {
  it('reconoce el archivo por su extensión aunque el navegador no diga el tipo', () => {
    expect(buttonFile({ name: 'Kit.PPTX', size: 19_000_000 })).toMatchObject({ label: 'Descargar PowerPoint' });
    expect(buttonFile({ name: 'kit.pdf', size: 1 })).toEqual({ mimeType: 'application/pdf', label: 'Descargar PDF' });
  });
  it('rechaza lo que el servidor no acepta', () => {
    expect(buttonFile({ name: 'programa.exe', size: 1 })).toHaveProperty('error');
    expect(buttonFile({ name: 'sin-extension', size: 1 })).toHaveProperty('error');
    expect(buttonFile({ name: 'a.pdf', size: 0 })).toHaveProperty('error');
    expect(buttonFile({ name: 'a.pdf', size: 151 * 1024 * 1024 })).toHaveProperty('error');
  });
});

describe('guardado automático', () => {
  it('no vuelve a guardar por lo que el servidor normaliza', () => {
    expect(
      formKey({
        ...form,
        subject: 'Asunto ',
        backgroundColor: '#014f83',
        audience: { ...form.audience, countries: ['FN', 'MX'], extraEmails: ['Uno@x.mx'] },
      }),
    ).toBe(formKey(form));
  });
  it('sí guarda un cambio real', () => {
    expect(formKey({ ...form, body: 'Hola' })).not.toBe(formKey(form));
    expect(formKey({ ...form, buttons: [] })).not.toBe(formKey(form));
  });
  it('espera cuando el servidor lo rechazaría', () => {
    const withLink = (url: string) => formProblem({ ...form, buttons: [{ kind: 'link', label: 'Ver', url }] });
    expect(formProblem(form)).toBeNull();
    expect(formProblem({ ...form, name: ' ' })).toMatch(/nombre/);
    expect(formProblem({ ...form, audience: { ...form.audience, countries: [] } })).toMatch(/país/);
    expect(withLink('http://x.mx')).toMatch(/https/);
    expect(withLink('')).toBeNull();
    expect(withLink('https://x.mx/a')).toBeNull();
  });
});

describe('envío', () => {
  it('separa los correos escritos con comas, espacios o renglones', () => {
    expect(parseEmails('Uno@x.mx, dos@x.mx;tres@x.mx\nuno@x.mx malo')).toEqual({
      emails: ['uno@x.mx', 'dos@x.mx', 'tres@x.mx'],
      invalid: ['malo'],
    });
  });
  it('calcula cuánto tarda igual que el servidor', () => {
    expect(minutesToSend(14_143, 1500)).toBe(566);
    expect(minutesToSend(14_143, 6000)).toBe(142);
    expect(durationLabel(566)).toBe('9 h 25 min');
    expect(durationLabel(59)).toBe('59 min');
    expect(durationLabel(119)).toBe('2 h');
  });
  it('la hora elegida es la del Centro, esté donde esté la computadora', () => {
    expect(centralToIso('2026-12-17T09:30')).toBe('2026-12-17T15:30:00.000Z');
    expect(isoToCentralInput(new Date('2026-12-17T03:30:00Z'))).toBe('2026-12-16T21:30');
  });
  it('explica quién queda fuera, sin renglones en cero', () => {
    expect(
      excludedLines({
        total: 1,
        byCountry: [],
        extra: 0,
        monthlyRemaining: 1,
        excluded: { noEmail: 1645, badEmail: 0, optedOut: 2 },
      }),
    ).toEqual(['1,645 sin correo registrado', '2 que pidieron no recibirlos o cuyo correo rebotó']);
  });
  it('primero dice cuántos no han confirmado su correo: es el grupo más grande', () => {
    expect(
      excludedLines({
        total: 909,
        byCountry: [],
        extra: 1,
        monthlyRemaining: 30000,
        excluded: { noEmail: 1620, badEmail: 0, optedOut: 2, unconfirmed: 12194 },
      }),
    ).toEqual([
      '12,194 que no han confirmado su correo',
      '1,620 sin correo registrado',
      '2 que pidieron no recibirlos o cuyo correo rebotó',
    ]);
  });
  it('separa a los que quedaron fuera de un envío por no tener su correo confirmado', () => {
    expect(leftOut({ skipped: 12382, unconfirmed: 11442 })).toEqual({ unconfirmed: 11442, optedOut: 940 });
    // Un API anterior a la regla no manda el dato.
    expect(leftOut({ skipped: 940 })).toEqual({ unconfirmed: 0, optedOut: 940 });
  });
  it('porcentajes chicos con un decimal', () => {
    expect([percentLabel(0, 0), percentLabel(1, 100), percentLabel(25, 100)]).toEqual(['0 %', '1.0 %', '25 %']);
  });
  it('la vista previa usa esta web', () => {
    expect(localPreview('<img src="https://www.ejemplo.mx/api/correo/imagen/1?v=2">')).toBe(
      '<img src="/api/correo/imagen/1?v=2">',
    );
  });
});

describe('canSendCampaigns', () => {
  it('deja enviar a quien trae el permiso de envío', () => {
    expect(canSendCampaigns(['administrador'], ['email_campaigns:read', 'email_campaigns:send'])).toBe(true);
    expect(canSendCampaigns(['comercial'], ['email_campaigns:*'])).toBe(true);
  });

  it('deja enviar al super_admin aunque su rol no traiga el permiso', () => {
    expect(canSendCampaigns(['super_admin'], ['email_campaigns:read'])).toBe(true);
    expect(canSendCampaigns(['super_admin'], [])).toBe(true);
  });

  it('no deja enviar a quien solo puede preparar el correo', () => {
    expect(canSendCampaigns(['comercial'], ['email_campaigns:read', 'email_campaigns:manage'])).toBe(false);
    expect(canSendCampaigns([], [])).toBe(false);
  });
});
