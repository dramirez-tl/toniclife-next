// Etapa 1 del acceso (3-dic-2026): cómo se explica cada respuesta al pedir un
// enlace nuevo desde una invitación vencida, y lo que dice la pantalla de entrada.
// "Muchos me reportan que no pueden ingresar a su oficina virtual" (Diego).
import { describe, expect, it } from 'vitest';
import en from '@/messages/en.json';
import es from '@/messages/es.json';
import {
  RENEWAL_FAILED_NOTICE,
  RENEW_INVITATION_LABEL,
  renewalNotice,
  staleInvitationIntro,
} from './invitation-renewal';

describe('enlace de invitación vencido', () => {
  it('ya no manda con el administrador: ofrece pedir uno nuevo', () => {
    expect(RENEW_INVITATION_LABEL).toBe('Enviarme un enlace nuevo');
    for (const kind of ['expired', 'revoked'] as const) {
      const intro = staleInvitationIntro(kind);
      expect(intro.message.toLowerCase()).toContain('pide uno nuevo');
      expect(intro.message).not.toContain('administrador');
    }
    expect(staleInvitationIntro('expired').title).toBe('El enlace venció');
    expect(staleInvitationIntro('revoked').message).toContain('un enlace más reciente');
  });

  it('enviado: dice a qué correo (a medias), cuánto dura y dónde buscarlo; ya no hace falta el botón', () => {
    expect(renewalNotice({ result: 'sent', maskedEmail: 'j•••@gmail.com' })).toEqual({
      tone: 'success',
      title: 'Te enviamos un enlace nuevo',
      message:
        'Lo mandamos a j•••@gmail.com. Ábrelo desde tu correo para crear tu contraseña: vence en 72 horas. Si no lo ves, revisa la carpeta de correo no deseado.',
      canRetry: false,
    });
    // Sin el correo a medias no inventa nada.
    expect(renewalNotice({ result: 'sent' })?.message).toContain('Lo mandamos a tu correo.');
  });

  it('tope: avisa que ya salió uno y deja volver a pedirlo después', () => {
    const notice = renewalNotice({ result: 'limit', maskedEmail: 'j•••@gmail.com' })!;
    expect(notice.tone).toBe('warning');
    expect(notice.title).toBe('Ya te enviamos un enlace hace poco');
    expect(notice.message).toContain('j•••@gmail.com');
    expect(notice.canRetry).toBe(true);
  });

  it('el correo no salió o el servidor no contestó: reintentar', () => {
    expect(renewalNotice({ result: 'failed' })).toBe(RENEWAL_FAILED_NOTICE);
    expect(RENEWAL_FAILED_NOTICE.tone).toBe('error');
    expect(RENEWAL_FAILED_NOTICE.canRetry).toBe(true);
  });

  it('no se renueva por aquí (colaborador, invitación cancelada, cuenta desactivada): dice a quién pedirla', () => {
    const notice = renewalNotice({ result: 'unavailable' })!;
    expect(notice.message).toBe(
      'Pide a tu patrocinador, a tu sucursal o a Soporte que te reenvíen la invitación.',
    );
    expect(notice.canRetry).toBe(false);
  });

  it('si el enlace todavía sirve o la cuenta ya está activada no hay aviso: la página cambia de paso', () => {
    expect(renewalNotice({ result: 'valid' })).toBeNull();
    expect(renewalNotice({ result: 'accepted' })).toBeNull();
  });
});

describe('pantalla de entrada', () => {
  it('nombra el número de distribuidor (antes decía "Correo electrónico o usuario")', () => {
    expect(es.auth.identifierLabel).toBe('Número de distribuidor o correo');
    expect(en.auth.identifierLabel).toBe('Distributor number or email');
    expect(es.auth.identifierPlaceholder).toContain('2027162');
    expect(es.auth.identifierHelp).toContain('número de distribuidor o tu correo');
    expect(es.auth.identifierHelp).toContain('Colaboradores');
    expect(en.auth.identifierHelp).toContain('distributor number or your email');
  });

  it('ya no existe el aviso que rechazaba el número a quien tenía correo vinculado', () => {
    expect('emailLinked' in es.auth.toast).toBe(false);
    expect('emailLinked' in en.auth.toast).toBe(false);
  });
});
