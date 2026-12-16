import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  followUpPresets,
  isFollowUpDue,
  isLocked,
  isModulePending,
  nextCaseId,
  problemSentence,
  stepInfo,
  supportWhatsAppUrl,
  timelineText,
  toLocalInput,
  toolBlock,
  whatsAppGuide,
} from './access-support';
import type { SupportStep } from '@/types/accessSupport';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));
vi.mock('@/lib/axios', () => ({ default: api }));
import { accessSupportService } from '@/services/accessSupport.service';

const STEPS: SupportStep[] = [
  'register_email', 'unlock', 'use_link', 'use_google', 'send_code', 'send_link', 'guide_login', 'none',
];
const account = {
  needsEmailLink: true,
  hasOwnPassword: true,
  googleLinked: false,
  lockedUntil: null,
  linkExpiresAt: null,
  codeSentAt: null,
};

describe('qué le pasa y qué hacer', () => {
  const base = { reason: null, status: 'to_call' as const, enteredAfter: false };

  it('si ya entró por su cuenta, lo dice antes que el problema', () => {
    expect(problemSentence({ ...base, problem: 'password', enteredAfter: true })).toContain('Ya pudo entrar');
  });

  it('a quien se agregó a mano se le muestra el motivo anotado', () => {
    expect(problemSentence({ ...base, problem: 'manual', reason: 'Cambió de correo' })).toBe('Cambió de correo');
    expect(problemSentence({ ...base, problem: 'manual' })).toContain('agregó');
    expect(problemSentence({ ...base, problem: 'manual', status: 'done' })).toContain('Sin problemas');
  });

  it('el paso sugerido apunta a la herramienta que lo resuelve', () => {
    expect(STEPS.map((s) => stepInfo(s).tool)).toEqual(['email', 'unlock', null, null, 'code', 'link', null, null]);
  });
});

describe('guía de WhatsApp', () => {
  it('lleva el número y los pasos; con Gmail no pide código', () => {
    const text = whatsAppGuide({ customerNumber: '900001', suggestedStep: 'use_google' });
    expect(text).toContain('900001');
    expect(text).toContain('1. Entra a www.toniclife.com/login');
    expect(text).toContain('Continuar con Google');
  });

  it('ninguna guía lleva enlaces personales y todas recuerdan no compartir la contraseña', () => {
    for (const suggestedStep of STEPS) {
      const text = whatsAppGuide({ customerNumber: '900001', suggestedStep });
      expect(text).not.toMatch(/token|https?:/i);
      expect(text).toContain('Nunca nos compartas tu contraseña');
    }
  });

  it('abre el chat con el texto escrito; sin número marcable no hay botón', () => {
    const c = { customerNumber: '900001', suggestedStep: 'send_link' as const };
    const url = new URL(supportWhatsAppUrl({ ...c, whatsappNumber: '525500000001' }) ?? '');
    expect(url.pathname).toBe('/525500000001');
    expect(url.searchParams.get('text')).toBe(whatsAppGuide(c));
    expect(supportWhatsAppUrl({ ...c, whatsappNumber: null })).toBeNull();
  });
});

describe('historial', () => {
  it('separa el resultado de la llamada y su nota', () => {
    expect(timelineText({ type: 'call', detail: 'no_answer' })).toEqual({
      title: 'Llamada: no contestó', detail: null, byPerson: false,
    });
    expect(timelineText({ type: 'call', detail: 'answered|Lo ve | mañana' }).detail).toBe('Lo ve | mañana');
  });

  it('distingue lo que hizo la persona y no muestra el motivo técnico', () => {
    expect(timelineText({ type: 'login_failed', detail: 'INVALID_PASSWORD' })).toEqual({
      title: 'Intentó entrar y no pudo', detail: null, byPerson: true,
    });
    expect(timelineText({ type: 'algo_nuevo', detail: null }).title).toBe('Movimiento');
  });
});

describe('reglas de la pantalla', () => {
  const now = Date.parse('2026-12-16T18:00:00Z');

  it('sin correo no se manda nada; el código solo si falta confirmar el correo', () => {
    expect(toolBlock({ email: null, account }, 'link')).toContain('registra su correo');
    expect(toolBlock({ email: 'a@b.mx', account }, 'code')).toBeNull();
    expect(toolBlock({ email: 'a@b.mx', account: { ...account, needsEmailLink: false } }, 'code')).toContain('no necesita');
    expect(toolBlock({ email: 'a@b.mx', account: { ...account, needsEmailLink: false } }, 'link')).toBeNull();
  });

  it('bloqueo vigente y hora de volver a llamar', () => {
    expect(isLocked({ account: { ...account, lockedUntil: '2026-12-16T18:10:00Z' } }, now)).toBe(true);
    expect(isLocked({ account: { ...account, lockedUntil: '2026-12-16T17:50:00Z' } }, now)).toBe(false);
    expect(isFollowUpDue({ status: 'pending', followUpAt: '2026-12-16T17:00:00Z' }, now)).toBe(true);
    expect(isFollowUpDue({ status: 'pending', followUpAt: '2026-12-16T19:00:00Z' }, now)).toBe(false);
    expect(isFollowUpDue({ status: 'done', followUpAt: '2026-12-16T17:00:00Z' }, now)).toBe(false);
  });

  it('horas sugeridas en la hora local, también a fin de mes', () => {
    const [hour, tomorrow] = followUpPresets(new Date(2026, 11, 31, 23, 30));
    expect(hour.value).toBe('2027-01-01T00:30');
    expect(tomorrow.value).toBe('2027-01-01T10:00');
    expect(new Date(toLocalInput(new Date(2026, 0, 5, 9, 7))).getTime()).toBe(new Date(2026, 0, 5, 9, 7).getTime());
  });

  it('la persona que sigue, aunque la actual ya haya salido de la lista', () => {
    expect(nextCaseId(['a', 'b', 'c'], 'b', 1)).toBe('c');
    expect(nextCaseId(['a', 'b', 'c'], 'c', 2)).toBeNull();
    expect(nextCaseId(['a', 'c'], 'b', 1)).toBe('c');
    expect(nextCaseId(['a'], 'c', 2)).toBe('a');
    expect(nextCaseId([], 'a', 0)).toBeNull();
  });

  it('reconoce que falta la migración 238', () => {
    expect(isModulePending({ response: { data: { code: 'ACCESS_SUPPORT_PENDING' } } })).toBe(true);
    expect(isModulePending({ response: { data: { code: 'EMAIL_NOT_SENT' } } })).toBe(false);
    expect(isModulePending(null)).toBe(false);
  });
});

describe('servicio', () => {
  beforeEach(() => vi.resetAllMocks());

  it('«Ya pudo entrar» anota la llamada y completa el caso', async () => {
    api.post.mockResolvedValue({ data: { customerId: '7', status: 'to_call' } });
    api.patch.mockResolvedValue({ data: { customerId: '7', status: 'done' } });
    await expect(accessSupportService.finishCall('7', { result: 'entered', note: 'ok' })).resolves.toMatchObject({ status: 'done' });
    expect(api.post).toHaveBeenCalledWith('/access-support/cases/7/calls', { outcome: 'answered', note: 'ok', followUpAt: undefined });
    expect(api.patch).toHaveBeenCalledWith('/access-support/cases/7', { status: 'done' });
  });

  it('si el API ya dejó el caso pendiente no se vuelve a guardar', async () => {
    api.post.mockResolvedValue({ data: { customerId: '7', status: 'pending' } });
    await accessSupportService.finishCall('7', { result: 'no_answer' });
    expect(api.post.mock.calls[0][1]).toMatchObject({ outcome: 'no_answer' });
    expect(api.patch).not.toHaveBeenCalled();
  });

  it('corregir datos y mandar accesos avisan que se confirmó al titular', async () => {
    api.post.mockResolvedValue({ data: {} });
    api.patch.mockResolvedValue({ data: {} });
    await accessSupportService.updateContact('7', { phone: '5500000001' });
    await accessSupportService.sendLink('7');
    await accessSupportService.sendCode('7');
    expect(api.patch).toHaveBeenCalledWith('/access-support/cases/7/contact', { phone: '5500000001', identityConfirmed: true });
    expect(api.post).toHaveBeenNthCalledWith(1, '/access-support/cases/7/link', { identityConfirmed: true });
    expect(api.post).toHaveBeenNthCalledWith(2, '/access-support/cases/7/code', { identityConfirmed: true });
  });
});
