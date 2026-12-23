// mcp.ts - Conector de IA: textos y cálculos de la pantalla (sin React, para poder probarlos).

import { apiErrorStatus } from '@/lib/api-error';
import { DEFAULT_TIMEZONE } from '@/lib/timezone-utils';
import type { McpCall, McpToken, McpTokenStatus } from '@/types/mcp';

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
  /** false = todavía no se puede con token personal. */
  available: boolean;
  steps: string[];
  /** Comando o archivo listo para copiar (ya con la dirección y, si se tiene, el token). */
  code?: string;
  codeLabel?: string;
  note?: string;
}

/**
 * Instrucciones por programa. `token` es el token completo cuando se acaba de crear; después
 * ya no se tiene y se deja el hueco para pegarlo.
 */
export function mcpProgramGuides(url: string, token?: string | null): McpProgramGuide[] {
  const secret = token || MCP_TOKEN_PLACEHOLDER;
  const header = `Bearer ${secret}`;
  return [
    {
      id: 'claude-code',
      label: 'Claude Code',
      available: true,
      steps: [
        'Abre una terminal (o la terminal de VS Code).',
        'Pega este comando y presiona Enter.',
        'Dentro de Claude Code escribe /mcp para confirmar que aparece «tonic-life» conectado.',
      ],
      codeLabel: 'Comando',
      code: `claude mcp add --transport http ${MCP_SERVER_ALIAS} ${url} --header "Authorization: ${header}"`,
    },
    {
      id: 'claude-app',
      label: 'Claude (web, escritorio, celular)',
      available: true,
      steps: [
        'En Claude abre Configuración › Conectores y elige «Agregar conector personalizado».',
        'Pega la dirección del conector.',
        'En la autenticación elige la opción de clave o token (encabezado Authorization: Bearer) y pega tu token.',
        'Guarda. Se configura una vez (en la web o en la computadora) y queda disponible también en el celular.',
      ],
      codeLabel: 'Dirección del conector',
      code: url,
      note:
        'Si tu cuenta de Claude es de un plan de equipo (Team o Enterprise), los conectores los agrega ' +
        'el administrador de la organización y son los mismos para todos: ahí el token personal no ' +
        'aplica. Avisa a Sistemas.',
    },
    {
      id: 'cursor',
      label: 'Cursor',
      available: true,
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
    {
      id: 'chatgpt',
      label: 'ChatGPT',
      available: false,
      steps: [],
      note:
        'ChatGPT todavía no acepta un token personal: sus conectores solo entran con inicio de sesión ' +
        '(OAuth). Queda para la segunda etapa del conector.',
    },
  ];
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

/** Un token activo al que le quedan 14 días o menos: conviene crear el siguiente. */
export function mcpExpiresSoon(token: Pick<McpToken, 'status' | 'expiresAt'>, now: number): boolean {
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
