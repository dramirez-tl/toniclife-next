// Enlace de invitación vencido: pedir uno nuevo (etapa 1 del acceso, 3-dic-2026).
//
// De 1,596 invitaciones de distribuidor pendientes, 1,559 ya habían vencido y
// la página solo decía "pide al administrador". Ahora la persona pide un enlace
// nuevo desde ahí mismo (POST /auth/invitation/renew). El servidor decide todo
// (a qué correo va, los topes, a quién no se le renueva); aquí solo está cómo se
// le explica cada respuesta.

/** Respuesta del API (auth-invitation.service → InvitationRenewalResult). */
export type InvitationRenewalResult =
  | 'sent'
  | 'valid'
  | 'accepted'
  | 'limit'
  | 'failed'
  | 'unavailable';

export interface InvitationRenewal {
  result: InvitationRenewalResult;
  /** Correo de la cuenta a medias ("j•••@gmail.com"). */
  maskedEmail?: string;
}

export interface RenewalNotice {
  tone: 'success' | 'warning' | 'error';
  title: string;
  message: string;
  /** ¿Se deja el botón para volver a pedirlo? */
  canRetry: boolean;
}

/** Texto del botón, igual en el enlace vencido y en el reemplazado. */
export const RENEW_INVITATION_LABEL = 'Enviarme un enlace nuevo';

/** Lo que ve quien llega con un enlace que ya no sirve, antes de pedir otro. */
export function staleInvitationIntro(kind: 'expired' | 'revoked'): {
  title: string;
  message: string;
} {
  return kind === 'expired'
    ? {
        title: 'El enlace venció',
        message:
          'El enlace para activar tu cuenta ya venció. Pide uno nuevo y te lo mandamos a tu correo en este momento.',
      }
    : {
        title: 'Este enlace ya no sirve',
        message:
          'Te enviamos después un enlace más reciente. Búscalo en tu correo o pide uno nuevo y te lo mandamos en este momento.',
      };
}

/**
 * Aviso para cada respuesta. `null` = no hay nada que avisar aquí: el enlace
 * todavía sirve (`valid`: se enseña el formulario) o la cuenta ya está activada
 * (`accepted`: se manda a iniciar sesión).
 */
export function renewalNotice(renewal: InvitationRenewal): RenewalNotice | null {
  const to = renewal.maskedEmail ? ` a ${renewal.maskedEmail}` : ' a tu correo';
  switch (renewal.result) {
    case 'sent':
      return {
        tone: 'success',
        title: 'Te enviamos un enlace nuevo',
        message: `Lo mandamos${to}. Ábrelo desde tu correo para crear tu contraseña: vence en 72 horas. Si no lo ves, revisa la carpeta de correo no deseado.`,
        canRetry: false,
      };
    case 'limit':
      return {
        tone: 'warning',
        title: 'Ya te enviamos un enlace hace poco',
        message: `Lo mandamos${to}. Revisa tu correo y la carpeta de correo no deseado; si no llega, vuelve a pedirlo más tarde.`,
        canRetry: true,
      };
    case 'failed':
      return RENEWAL_FAILED_NOTICE;
    case 'unavailable':
      return {
        tone: 'warning',
        title: 'Este enlace no se puede renovar aquí',
        message:
          'Pide a tu patrocinador, a tu sucursal o a Soporte que te reenvíen la invitación.',
        canRetry: false,
      };
    default:
      return null;
  }
}

/** El correo no salió, o el servidor no contestó (sin red, o todavía sin esta función). */
export const RENEWAL_FAILED_NOTICE: RenewalNotice = {
  tone: 'error',
  title: 'No pudimos enviar el enlace',
  message:
    'Inténtalo de nuevo en unos minutos. Si sigue igual, pide a tu sucursal o a Soporte que te reenvíen la invitación.',
  canRetry: true,
};
