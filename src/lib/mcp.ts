// mcp.ts - Conector de IA: textos y cálculos de la pantalla (sin React, para poder probarlos).

import { apiErrorMessage, apiErrorStatus } from '@/lib/api-error';
import { DEFAULT_TIMEZONE } from '@/lib/timezone-utils';
import type { McpCall, McpToken, McpTokenKind, McpTokenStatus } from '@/types/mcp';

/** Nombre con que queda registrado el conector en el programa de cada persona. */
export const MCP_SERVER_ALIAS = 'tonic-life';

/** Lo que se muestra donde va el token cuando ya no se tiene a la vista. */
export const MCP_TOKEN_PLACEHOLDER = 'PEGA_AQUI_TU_TOKEN';

const DAY_MS = 86_400_000;

/** Dirección a la que se conecta el programa: la del API + la ruta del conector. */
export function mcpEndpointUrl(apiBaseUrl: string, endpointPath: string): string {
  const base = apiBaseUrl.trim().replace(/\/+$/, '');
  const path = endpointPath.trim().replace(/^\/+/, '');
  return path ? `${base}/${path}` : base;
}

export type McpProgramId = 'claude-code' | 'claude-app' | 'cursor' | 'vscode' | 'chatgpt';

export interface McpProgramGuide {
  id: McpProgramId;
  label: string;
  /** false = todavía no se puede conectar ese programa. */
  available: boolean;
  /** `token` = se pega el token personal; `signin` = la persona inicia sesión con su usuario. */
  auth: 'token' | 'signin';
  steps: string[];
  /** Comando o archivo listo para copiar (ya con la dirección y, si se tiene, el token). */
  code?: string;
  codeLabel?: string;
  note?: string;
}

const TEAM_PLAN_TOKEN_NOTE =
  'Si tu cuenta de Claude es de un plan de equipo (Team o Enterprise), los conectores los agrega ' +
  'el administrador de la organización y son los mismos para todos: ahí el token personal no ' +
  'aplica.';

/** La app de Claude entrando con el usuario del admin (sin token). */
function claudeAppSignIn(oauthUrl: string): McpProgramGuide {
  return {
    id: 'claude-app',
    label: 'Claude (web, escritorio, celular)',
    available: true,
    auth: 'signin',
    steps: [
      'En Claude abre Configuración › Conectores y elige «Agregar conector personalizado».',
      'Pega esta dirección. Si pregunta el método de inicio de sesión, elige OAuth; el ID y el secreto de cliente se dejan vacíos.',
      'Pulsa «Conectar»: se abre el admin, inicias sesión con tu usuario y pulsas «Autorizar».',
      'Listo. Queda disponible también en el celular, y la conexión aparece en esta pantalla para desconectarla cuando quieras.',
    ],
    codeLabel: 'Dirección del conector (con inicio de sesión)',
    code: oauthUrl,
    note:
      'Si tu Claude es de un plan de equipo (Team o Enterprise), el conector lo agrega una sola vez un ' +
      'propietario de la organización con esta misma dirección; después cada persona pulsa «Conectar» ' +
      'y entra con su propio usuario. Aquí no se pega ningún token.',
  };
}

/**
 * Instrucciones por programa. `token` es el token completo cuando se acaba de crear; después
 * ya no se tiene y se deja el hueco para pegarlo. `oauthUrl` es la dirección con inicio de
 * sesión, cuando el servidor la tiene encendida: con ella la app de Claude y ChatGPT entran con
 * el usuario del admin, sin token.
 */
export function mcpProgramGuides(
  url: string,
  token?: string | null,
  oauthUrl?: string | null,
): McpProgramGuide[] {
  const secret = token || MCP_TOKEN_PLACEHOLDER;
  const header = `Bearer ${secret}`;
  return [
    {
      id: 'claude-code',
      label: 'Claude Code',
      available: true,
      auth: 'token',
      steps: [
        'Abre una terminal (o la terminal de VS Code).',
        'Pega este comando y presiona Enter.',
        'Dentro de Claude Code escribe /mcp para confirmar que aparece «tonic-life» conectado.',
      ],
      codeLabel: 'Comando',
      code: `claude mcp add --transport http ${MCP_SERVER_ALIAS} ${url} --header "Authorization: ${header}"`,
    },
    // Con el token recién creado a la vista se explica cómo pegarlo; sin él, y con el inicio de
    // sesión encendido, lo más simple es entrar con el usuario.
    oauthUrl && !token
      ? claudeAppSignIn(oauthUrl)
      : {
          id: 'claude-app',
          label: 'Claude (web, escritorio, celular)',
          available: true,
          auth: 'token',
          steps: [
            'En Claude abre Configuración › Conectores y elige «Agregar conector personalizado».',
            'Pega la dirección del conector.',
            'En la autenticación elige la opción de clave o token (encabezado Authorization: Bearer) y pega tu token.',
            'Guarda. Se configura una vez (en la web o en la computadora) y queda disponible también en el celular.',
          ],
          codeLabel: 'Dirección del conector',
          code: url,
          note: oauthUrl
            ? `${TEAM_PLAN_TOKEN_NOTE} En ese caso no uses el token: el propietario agrega la dirección con inicio de sesión (${oauthUrl}) y cada quien entra con su usuario.`
            : `${TEAM_PLAN_TOKEN_NOTE} Avisa a Sistemas.`,
        },
    {
      id: 'cursor',
      label: 'Cursor',
      available: true,
      auth: 'token',
      steps: [
        'Abre (o crea) el archivo .cursor/mcp.json en tu carpeta de usuario.',
        'Agrega este bloque y guarda.',
        'En Cursor › Settings › MCP revisa que «tonic-life» aparezca activo.',
      ],
      codeLabel: '.cursor/mcp.json',
      code: JSON.stringify(
        { mcpServers: { [MCP_SERVER_ALIAS]: { url, headers: { Authorization: header } } } },
        null,
        2,
      ),
    },
    {
      id: 'vscode',
      label: 'VS Code (Copilot)',
      available: true,
      auth: 'token',
      steps: [
        'En VS Code ejecuta «MCP: Open User Configuration» (o crea .vscode/mcp.json en tu proyecto).',
        'Agrega este bloque y guarda.',
        'Inicia el servidor «tonic-life» desde el mismo archivo y úsalo en el chat en modo agente.',
      ],
      codeLabel: 'mcp.json',
      code: JSON.stringify(
        { servers: { [MCP_SERVER_ALIAS]: { type: 'http', url, headers: { Authorization: header } } } },
        null,
        2,
      ),
    },
    oauthUrl
      ? {
          id: 'chatgpt',
          label: 'ChatGPT',
          available: true,
          auth: 'signin',
          steps: [
            'En ChatGPT abre Configuración › Aplicaciones y conectores y activa el «Modo de desarrollador» (en la configuración avanzada). En una cuenta de empresa lo habilita su administrador.',
            'Crea un conector nuevo, pega esta dirección y en la autenticación elige OAuth.',
            'Al conectar se abre el admin: inicia sesión con tu usuario y pulsa «Autorizar».',
          ],
          codeLabel: 'Dirección del conector (con inicio de sesión)',
          code: oauthUrl,
          note: 'Con ChatGPT todavía no lo hemos probado. Si no conecta, avisa a Sistemas con lo que te muestre.',
        }
      : {
          id: 'chatgpt',
          label: 'ChatGPT',
          available: false,
          auth: 'signin',
          steps: [],
          note:
            'ChatGPT no acepta un token personal: sus conectores solo entran con inicio de sesión ' +
            '(OAuth), que en este servidor todavía no está encendido.',
        },
  ];
}

/** Token personal o aplicación conectada (un API anterior no manda `kind`: es personal). */
export function mcpTokenKind(token: Pick<McpToken, 'kind'>): McpTokenKind {
  return token.kind === 'oauth' ? 'oauth' : 'personal';
}

export const MCP_STATUS_LABEL: Record<McpTokenStatus, string> = {
  active: 'Activo',
  expired: 'Vencido',
  revoked: 'Revocado',
};

export const MCP_STATUS_BADGE: Record<McpTokenStatus, 'success' | 'secondary' | 'destructive'> = {
  active: 'success',
  expired: 'secondary',
  revoked: 'destructive',
};

/** Días completos que le quedan al token (0 = vence hoy; negativo = ya venció). */
export function mcpDaysLeft(expiresAt: string, now: number): number {
  return Math.floor((new Date(expiresAt).getTime() - now) / DAY_MS);
}

/** «Vence en 12 días», «Vence hoy», «Venció el 3 dic 2026»… */
export function mcpExpiryText(token: Pick<McpToken, 'status' | 'expiresAt' | 'revokedAt'>, now: number): string {
  if (token.status === 'revoked') {
    return token.revokedAt ? `Revocado el ${mcpDate(token.revokedAt)}` : 'Revocado';
  }
  if (token.status === 'expired') return `Venció el ${mcpDate(token.expiresAt)}`;
  const days = mcpDaysLeft(token.expiresAt, now);
  if (days <= 0) return 'Vence hoy';
  if (days === 1) return 'Vence mañana';
  return `Vence en ${days} días (${mcpDate(token.expiresAt)})`;
}

/**
 * Vigencia de una aplicación conectada. Su fecha se recorre con cada uso (se cierra sola a los
 * 30 días sin usarse), así que no «vence» como un token: no lleva aviso de «por vencer».
 */
export function mcpConnectionExpiryText(token: Pick<McpToken, 'status' | 'expiresAt' | 'revokedAt'>): string {
  if (token.status === 'revoked') {
    return token.revokedAt ? `Desconectada el ${mcpDate(token.revokedAt)}` : 'Desconectada';
  }
  if (token.status === 'expired') return `Se cerró sola el ${mcpDate(token.expiresAt)}`;
  return `Si no se usa, se cierra sola el ${mcpDate(token.expiresAt)}`;
}

/** Un token activo al que le quedan 14 días o menos: conviene crear el siguiente. */
export function mcpExpiresSoon(
  token: Pick<McpToken, 'status' | 'expiresAt' | 'kind'>,
  now: number,
): boolean {
  if (mcpTokenKind(token) === 'oauth') return false;
  return token.status === 'active' && mcpDaysLeft(token.expiresAt, now) <= 14;
}

export function mcpExpiryOptionLabel(days: number): string {
  if (days === 365) return '1 año';
  if (days % 30 === 0 && days < 365) return `${days / 30} ${days === 30 ? 'mes' : 'meses'} (${days} días)`;
  return `${days} días`;
}

/** Fecha en hora del Centro: «3 dic 2026». */
export function mcpDate(iso: string): string {
  return new Date(iso)
    .toLocaleDateString('es-MX', { timeZone: DEFAULT_TIMEZONE, day: 'numeric', month: 'short', year: 'numeric' })
    .replace(/\./g, '');
}

/** Fecha y hora en hora del Centro: «3 dic 2026, 14:05». */
export function mcpDateTime(iso: string): string {
  return new Date(iso)
    .toLocaleString('es-MX', {
      timeZone: DEFAULT_TIMEZONE,
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
    .replace(/\./g, '');
}

const CALL_ERROR_TEXT: Record<string, string> = {
  rate_limited: 'Demasiadas consultas en un minuto',
  unknown_tool: 'Consulta que no existe',
  forbidden: 'Sin permiso para esa consulta',
  not_get: 'Consulta no disponible',
  route_error: 'Consulta no disponible',
  bad_args: 'Filtros mal escritos',
  timeout: 'Tardó demasiado',
  too_large: 'Respuesta demasiado grande',
  bad_target: 'Filtros no válidos',
  network: 'No hubo respuesta del sistema',
  not_json: 'Respuesta que no se pudo leer',
  http_400: 'Filtros no aceptados',
  http_401: 'Sesión interna rechazada',
  http_403: 'Sin permiso (lo negó el sistema)',
  http_404: 'No se encontró',
  http_429: 'Demasiadas consultas seguidas',
  http_503: 'Función apagada',
};

/** Cómo terminó una consulta, en palabras. */
export function mcpCallOutcome(call: Pick<McpCall, 'ok' | 'error' | 'truncated'>): string {
  if (call.ok) return call.truncated ? 'Bien (respuesta recortada)' : 'Bien';
  if (!call.error) return 'No se pudo';
  if (CALL_ERROR_TEXT[call.error]) return CALL_ERROR_TEXT[call.error];
  return /^http_5\d\d$/.test(call.error) ? 'Error del sistema' : 'No se pudo';
}

/** Los filtros con que se pidió, en una línea: «sucursal=164 · desde=2026-12-01». */
export function mcpArgsText(args: Record<string, unknown> | null, max = 140): string {
  if (!args) return '';
  const parts = Object.entries(args)
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([key, value]) => `${key}=${typeof value === 'object' ? JSON.stringify(value) : String(value)}`);
  const text = parts.join(' · ');
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function mcpDuration(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/** El API todavía no tiene el conector (sin desplegar) o le falta la migración. */
export function isMcpPending(err: unknown): boolean {
  const status = apiErrorStatus(err);
  return status === 404 || status === 503;
}

// ── Inicio de sesión: la pantalla «Autorizar» ──

/** Código del error del API (`MCP_OAUTH_REQUEST_EXPIRED`…), si lo trae. */
export function mcpErrorCode(err: unknown): string | null {
  const e = err as { response?: { data?: { code?: unknown } } } | null;
  const code = e?.response?.data?.code;
  return typeof code === 'string' ? code : null;
}

export interface McpOAuthProblem {
  title: string;
  message: string;
  /** La solicitud ya no sirve: no tiene caso reintentar en esta pantalla. */
  final: boolean;
}

const RESTART = 'Regresa a tu asistente y vuelve a iniciar la conexión.';

/** Por qué no se pudo mostrar o autorizar una solicitud de conexión, en palabras. */
export function mcpOAuthProblem(err: unknown): McpOAuthProblem {
  const status = apiErrorStatus(err);
  const code = mcpErrorCode(err);
  if (code === 'MCP_OAUTH_REQUEST_EXPIRED' || status === 410) {
    return {
      title: 'La solicitud de conexión venció',
      message: `Solo dura unos minutos. ${RESTART}`,
      final: true,
    };
  }
  if (code === 'MCP_OAUTH_REQUEST_USED') {
    return {
      title: 'Esta solicitud ya se autorizó',
      message: `Si la aplicación no quedó conectada, ${RESTART.charAt(0).toLowerCase()}${RESTART.slice(1)}`,
      final: true,
    };
  }
  if (code === 'MCP_OAUTH_LIMIT') {
    return {
      title: 'Ya tienes el máximo de aplicaciones conectadas',
      message: 'Desconecta una que ya no uses en Conector de IA y vuelve a intentar desde tu asistente.',
      final: true,
    };
  }
  // Antes que el 403 genérico: no es que la cuenta no pueda, es que esta sesión ya es vieja.
  if (code === 'MCP_SESSION_OUTDATED') {
    return {
      title: 'Tu sesión es anterior a tu último cambio de contraseña',
      message:
        'Cierra sesión en el admin, vuelve a entrar con tu contraseña actual y después inicia otra vez la conexión desde tu asistente.',
      final: true,
    };
  }
  // La solicitud sigue viva: basta esperar y pulsar «Autorizar» otra vez.
  if (code === 'MCP_OAUTH_TOO_MANY' || status === 429) {
    return {
      title: 'Demasiadas autorizaciones seguidas',
      message: 'Espera un par de minutos y vuelve a intentarlo.',
      final: false,
    };
  }
  if (code === 'MCP_STAFF_ONLY' || status === 403) {
    return {
      title: 'Solo para el personal del admin',
      message: 'Tu cuenta no puede conectar aplicaciones al conector. Si crees que es un error, avisa a Sistemas.',
      final: true,
    };
  }
  if (code === 'MCP_OAUTH_REQUEST_INVALID' || status === 400) {
    return {
      title: 'La solicitud de conexión no es válida',
      message: `El enlace está incompleto o no corresponde a este servidor. ${RESTART}`,
      final: true,
    };
  }
  if (status === 404 || status === 503) {
    return {
      title: 'El inicio de sesión del conector no está disponible',
      message: 'En este servidor todavía no está encendido. Avisa a Sistemas.',
      final: true,
    };
  }
  return {
    title: 'No se pudo continuar',
    message: apiErrorMessage(err, 'Intenta de nuevo en un momento.'),
    final: false,
  };
}

/**
 * Tiempo que la pantalla «Autorizar» debe llevar a la vista y con el foco antes de que el botón
 * responda. Un clic que venía para otra página (un doble clic, una ventana que se abre justo
 * debajo del cursor) cae en un botón todavía apagado y no autoriza nada.
 */
export const MCP_CONSENT_ARM_MS = 1_500;

/**
 * ¿Ya se puede pulsar «Autorizar»? `attentiveSince` es el instante desde el que la pantalla está
 * a la vista y con el foco sin interrupción (null = ahora mismo no lo está).
 */
export function mcpConsentArmed(attentiveSince: number | null, now: number): boolean {
  return attentiveSince !== null && now - attentiveSince >= MCP_CONSENT_ARM_MS;
}

/** Minutos que le quedan a la solicitud (0 = ya venció). */
export function mcpMinutesLeft(expiresAt: string, now: number): number {
  const ms = new Date(expiresAt).getTime() - now;
  return Number.isFinite(ms) && ms > 0 ? Math.ceil(ms / 60_000) : 0;
}

/**
 * La dirección a la que el API manda regresar, solo si es de las que el conector puede dar:
 * https, o http hacia la propia computadora (programas locales). Cualquier otra cosa no se abre.
 */
export function mcpSafeReturnUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.username || url.password) return null;
  // Se devuelve tal cual llegó (no la versión normalizada): la aplicación compara su dirección.
  if (url.protocol === 'https:') return raw;
  const local = url.hostname === '127.0.0.1' || url.hostname === 'localhost' || url.hostname === '[::1]';
  return url.protocol === 'http:' && local ? raw : null;
}
