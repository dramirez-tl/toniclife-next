import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MCP_CONSENT_ARM_MS,
  MCP_TOKEN_PLACEHOLDER,
  isMcpPending,
  mcpArgsText,
  mcpCallOutcome,
  mcpConnectionExpiryText,
  mcpConsentArmed,
  mcpDate,
  mcpDateTime,
  mcpDaysLeft,
  mcpDuration,
  mcpEndpointUrl,
  mcpErrorCode,
  mcpExpiresSoon,
  mcpExpiryOptionLabel,
  mcpExpiryText,
  mcpMinutesLeft,
  mcpOAuthProblem,
  mcpProgramGuides,
  mcpSafeReturnUrl,
  mcpTokenKind,
} from './mcp';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), delete: vi.fn() }));
vi.mock('@/lib/axios', () => ({ default: api }));
import { mcpService } from '@/services/mcp.service';

const URL = 'https://api.ejemplo.test/api/v1/mcp';
const SSO_URL = 'https://api.ejemplo.test/api/v1/mcp-sso';
// Con la forma de un token, pero inventado para la prueba.
const TOKEN = `tlmcp_${'x'.repeat(43)}`;
const NOW = Date.parse('2026-12-23T18:00:00Z');
const DAY = 86_400_000;

describe('mcpEndpointUrl', () => {
  it('une la dirección del API con la ruta del conector sin duplicar diagonales', () => {
    expect(mcpEndpointUrl('https://api.ejemplo.test/api/v1', 'mcp')).toBe(URL);
    expect(mcpEndpointUrl('https://api.ejemplo.test/api/v1/', '/mcp')).toBe(URL);
    expect(mcpEndpointUrl(' https://api.ejemplo.test/api/v1// ', 'mcp')).toBe(URL);
    expect(mcpEndpointUrl('https://api.ejemplo.test/api/v1', '')).toBe('https://api.ejemplo.test/api/v1');
  });
});

describe('mcpProgramGuides', () => {
  it('sin token deja el hueco para pegarlo; nunca inventa uno', () => {
    const guides = mcpProgramGuides(URL);
    const withCode = guides.filter((g) => g.code && g.id !== 'claude-app');
    expect(withCode.map((g) => g.id)).toEqual(['claude-code', 'cursor', 'vscode']);
    for (const guide of withCode) {
      expect(guide.code).toContain(MCP_TOKEN_PLACEHOLDER);
      expect(guide.code).toContain(URL);
      expect(guide.code).not.toContain('tlmcp_');
    }
  });

  it('con el token recién creado los comandos salen completos', () => {
    const byId = Object.fromEntries(mcpProgramGuides(URL, TOKEN).map((g) => [g.id, g]));
    expect(byId['claude-code'].code).toBe(
      `claude mcp add --transport http tonic-life ${URL} --header "Authorization: Bearer ${TOKEN}"`,
    );
    expect(JSON.parse(byId.cursor.code as string)).toEqual({
      mcpServers: { 'tonic-life': { url: URL, headers: { Authorization: `Bearer ${TOKEN}` } } },
    });
    expect(JSON.parse(byId.vscode.code as string)).toEqual({
      servers: { 'tonic-life': { type: 'http', url: URL, headers: { Authorization: `Bearer ${TOKEN}` } } },
    });
  });

  it('en la app de Claude se copia solo la dirección: el token se pega aparte', () => {
    const guide = mcpProgramGuides(URL, TOKEN).find((g) => g.id === 'claude-app');
    expect(guide?.code).toBe(URL);
    expect(guide?.note).toContain('Team');
  });

  it('ChatGPT queda marcado como no disponible, sin comando', () => {
    const guide = mcpProgramGuides(URL, TOKEN).find((g) => g.id === 'chatgpt');
    expect(guide?.available).toBe(false);
    expect(guide?.code).toBeUndefined();
    expect(guide?.steps).toEqual([]);
  });
});

describe('mcpProgramGuides con inicio de sesión', () => {
  it('la app de Claude entra con el usuario: se copia la dirección con inicio de sesión, sin token', () => {
    const guide = mcpProgramGuides(URL, null, SSO_URL).find((g) => g.id === 'claude-app');
    expect(guide?.auth).toBe('signin');
    expect(guide?.code).toBe(SSO_URL);
    expect(guide?.steps.join(' ')).toContain('Autorizar');
    expect(guide?.steps.join(' ')).not.toContain('token');
    expect(guide?.note).toContain('Team');
  });

  it('ChatGPT queda disponible con la misma dirección y avisa que falta probarlo', () => {
    const guide = mcpProgramGuides(URL, null, SSO_URL).find((g) => g.id === 'chatgpt');
    expect(guide?.available).toBe(true);
    expect(guide?.auth).toBe('signin');
    expect(guide?.code).toBe(SSO_URL);
    expect(guide?.note).toContain('no lo hemos probado');
  });

  it('los programas de token no cambian: siguen con la dirección de tokens y el hueco', () => {
    const guides = mcpProgramGuides(URL, null, SSO_URL).filter((g) => g.auth === 'token');
    expect(guides.map((g) => g.id)).toEqual(['claude-code', 'cursor', 'vscode']);
    for (const guide of guides) {
      expect(guide.code).toContain(URL);
      expect(guide.code).toContain(MCP_TOKEN_PLACEHOLDER);
      expect(guide.code).not.toContain(SSO_URL);
    }
  });

  it('con el token recién creado la app de Claude explica el token y remite al inicio de sesión para equipos', () => {
    const guide = mcpProgramGuides(URL, TOKEN, SSO_URL).find((g) => g.id === 'claude-app');
    expect(guide?.auth).toBe('token');
    expect(guide?.code).toBe(URL);
    expect(guide?.note).toContain(SSO_URL);
  });

  it('sin inicio de sesión todo queda como antes', () => {
    expect(mcpProgramGuides(URL, null, null)).toEqual(mcpProgramGuides(URL));
    expect(mcpProgramGuides(URL).every((g) => g.id === 'chatgpt' || g.auth === 'token')).toBe(true);
  });
});

describe('aplicaciones conectadas', () => {
  const app = (status: 'active' | 'expired' | 'revoked', revokedAt: string | null = null) => ({
    kind: 'oauth' as const,
    status,
    expiresAt: '2027-01-22T18:00:00Z',
    revokedAt,
  });

  it('un token sin `kind` (API anterior) es personal', () => {
    expect(mcpTokenKind({})).toBe('personal');
    expect(mcpTokenKind({ kind: 'personal' })).toBe('personal');
    expect(mcpTokenKind({ kind: 'oauth' })).toBe('oauth');
  });

  it('dice cuándo se cierra sola, sin «vence»', () => {
    expect(mcpConnectionExpiryText(app('active'))).toBe('Si no se usa, se cierra sola el 22 ene 2027');
    expect(mcpConnectionExpiryText(app('expired'))).toBe('Se cerró sola el 22 ene 2027');
    expect(mcpConnectionExpiryText(app('revoked', '2026-12-24T18:00:00Z'))).toBe('Desconectada el 24 dic 2026');
    expect(mcpConnectionExpiryText(app('revoked'))).toBe('Desconectada');
  });

  it('nunca lleva el aviso «por vencer»: su fecha se recorre con cada uso', () => {
    const soon = { kind: 'oauth' as const, status: 'active' as const, expiresAt: new Date(NOW + 2 * DAY).toISOString() };
    expect(mcpExpiresSoon(soon, NOW)).toBe(false);
    expect(mcpExpiresSoon({ ...soon, kind: 'personal' }, NOW)).toBe(true);
  });
});

describe('pantalla «Autorizar»', () => {
  const apiError = (status: number, code?: string, message?: string) => ({
    response: { status, data: { ...(code ? { code } : {}), ...(message ? { message } : {}) } },
  });

  it('lee el código del error del API', () => {
    expect(mcpErrorCode(apiError(410, 'MCP_OAUTH_REQUEST_EXPIRED'))).toBe('MCP_OAUTH_REQUEST_EXPIRED');
    expect(mcpErrorCode(apiError(500))).toBeNull();
    expect(mcpErrorCode({ response: { data: { code: 42 } } })).toBeNull();
    expect(mcpErrorCode(new Error('sin red'))).toBeNull();
  });

  it('explica cada desenlace y si todavía tiene caso reintentar', () => {
    expect(mcpOAuthProblem(apiError(410, 'MCP_OAUTH_REQUEST_EXPIRED'))).toMatchObject({
      title: 'La solicitud de conexión venció',
      final: true,
    });
    expect(mcpOAuthProblem(apiError(409, 'MCP_OAUTH_REQUEST_USED'))).toMatchObject({
      title: 'Esta solicitud ya se autorizó',
      final: true,
    });
    expect(mcpOAuthProblem(apiError(409, 'MCP_OAUTH_LIMIT')).title).toContain('máximo de aplicaciones');
    expect(mcpOAuthProblem(apiError(403, 'MCP_STAFF_ONLY')).title).toBe('Solo para el personal del admin');
    // Un 403 por sesión vieja NO es «tu cuenta no puede»: se arregla volviendo a entrar.
    expect(mcpOAuthProblem(apiError(403, 'MCP_SESSION_OUTDATED'))).toMatchObject({
      title: 'Tu sesión es anterior a tu último cambio de contraseña',
      final: true,
    });
    // Demasiadas seguidas: la solicitud sigue viva, se puede reintentar en esta misma pantalla.
    expect(mcpOAuthProblem(apiError(429, 'MCP_OAUTH_TOO_MANY'))).toMatchObject({
      title: 'Demasiadas autorizaciones seguidas',
      final: false,
    });
    expect(mcpOAuthProblem(apiError(429)).final).toBe(false);
    expect(mcpOAuthProblem(apiError(400, 'MCP_OAUTH_REQUEST_INVALID')).title).toContain('no es válida');
    // Un cuerpo mal formado (lo rechaza la validación, sin código) también es «no válida».
    expect(mcpOAuthProblem(apiError(400)).final).toBe(true);
    expect(mcpOAuthProblem(apiError(503, 'MCP_PENDING')).title).toContain('no está disponible');
    expect(mcpOAuthProblem(apiError(404)).title).toContain('no está disponible');
    expect(mcpOAuthProblem(apiError(500, undefined, 'Falló algo'))).toEqual({
      title: 'No se pudo continuar',
      message: 'Falló algo',
      final: false,
    });
    expect(mcpOAuthProblem(new Error('Network Error')).final).toBe(false);
  });

  it('«Autorizar» solo responde cuando la pantalla lleva un momento a la vista y con el foco', () => {
    const since = 10_000;
    expect(mcpConsentArmed(null, since + 60_000)).toBe(false);
    expect(mcpConsentArmed(since, since)).toBe(false);
    expect(mcpConsentArmed(since, since + MCP_CONSENT_ARM_MS - 1)).toBe(false);
    expect(mcpConsentArmed(since, since + MCP_CONSENT_ARM_MS)).toBe(true);
    // Un reloj que retrocede no arma el botón.
    expect(mcpConsentArmed(since, since - 5_000)).toBe(false);
    expect(MCP_CONSENT_ARM_MS).toBeGreaterThanOrEqual(1_000);
  });

  it('cuenta los minutos que le quedan a la solicitud', () => {
    expect(mcpMinutesLeft(new Date(NOW + 10 * 60_000).toISOString(), NOW)).toBe(10);
    expect(mcpMinutesLeft(new Date(NOW + 30_000).toISOString(), NOW)).toBe(1);
    expect(mcpMinutesLeft(new Date(NOW).toISOString(), NOW)).toBe(0);
    expect(mcpMinutesLeft(new Date(NOW - 60_000).toISOString(), NOW)).toBe(0);
    expect(mcpMinutesLeft('no es fecha', NOW)).toBe(0);
  });

  it('solo regresa a direcciones https o a la propia computadora, tal cual llegaron', () => {
    const claude = 'https://claude.ai/api/mcp/auth_callback?code=abc&state=x%20y&iss=https%3A%2F%2Fapi.ejemplo.test';
    expect(mcpSafeReturnUrl(claude)).toBe(claude);
    expect(mcpSafeReturnUrl('http://127.0.0.1:53124/callback?code=abc')).toBe('http://127.0.0.1:53124/callback?code=abc');
    expect(mcpSafeReturnUrl('http://localhost:8123/cb?error=access_denied')).toBe(
      'http://localhost:8123/cb?error=access_denied',
    );
    for (const bad of [
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'http://otro.ejemplo.test/cb?code=abc',
      'https://usuario:clave@claude.ai/cb',
      'cursor://anysphere.cursor-mcp/oauth/callback',
      '/admin',
      '',
      null,
      undefined,
      42,
    ]) {
      expect(mcpSafeReturnUrl(bad)).toBeNull();
    }
  });
});

describe('vigencia', () => {
  const token = (status: 'active' | 'expired' | 'revoked', days: number, revokedAt: string | null = null) => ({
    status,
    expiresAt: new Date(NOW + days * DAY + 3_600_000).toISOString(),
    revokedAt,
  });

  it('cuenta días completos', () => {
    expect(mcpDaysLeft(new Date(NOW + 2 * DAY + 5000).toISOString(), NOW)).toBe(2);
    expect(mcpDaysLeft(new Date(NOW + 3_600_000).toISOString(), NOW)).toBe(0);
    expect(mcpDaysLeft(new Date(NOW - 3_600_000).toISOString(), NOW)).toBe(-1);
  });

  it('dice cuándo vence en palabras', () => {
    expect(mcpExpiryText(token('active', 0), NOW)).toBe('Vence hoy');
    expect(mcpExpiryText(token('active', 1), NOW)).toBe('Vence mañana');
    expect(mcpExpiryText(token('active', 30), NOW)).toMatch(/^Vence en 30 días \(\d{1,2} ene 2027\)$/);
    expect(mcpExpiryText(token('expired', -5), NOW)).toMatch(/^Venció el \d{1,2} dic 2026$/);
    expect(mcpExpiryText(token('revoked', 30, '2026-12-20T18:00:00Z'), NOW)).toBe('Revocado el 20 dic 2026');
    expect(mcpExpiryText(token('revoked', 30), NOW)).toBe('Revocado');
  });

  it('«por vencer» solo aplica a tokens activos con 14 días o menos', () => {
    expect(mcpExpiresSoon(token('active', 14), NOW)).toBe(true);
    expect(mcpExpiresSoon(token('active', 15), NOW)).toBe(false);
    expect(mcpExpiresSoon(token('expired', -1), NOW)).toBe(false);
    expect(mcpExpiresSoon(token('revoked', 3), NOW)).toBe(false);
  });

  it('nombra las opciones de vigencia', () => {
    expect([30, 90, 180, 365, 45].map(mcpExpiryOptionLabel)).toEqual([
      '1 mes (30 días)',
      '3 meses (90 días)',
      '6 meses (180 días)',
      '1 año',
      '45 días',
    ]);
  });
});

describe('fechas en hora del Centro', () => {
  it('no brincan al día siguiente por la hora UTC', () => {
    // 23-dic 20:30 hora Centro = 24-dic 02:30 UTC.
    expect(mcpDate('2026-12-24T02:30:00Z')).toBe('23 dic 2026');
    expect(mcpDateTime('2026-12-24T02:30:00Z')).toMatch(/^23 dic 2026,? 20:30$/);
  });
});

describe('bitácora', () => {
  it('explica cómo terminó cada consulta', () => {
    expect(mcpCallOutcome({ ok: true, error: null, truncated: false })).toBe('Bien');
    expect(mcpCallOutcome({ ok: true, error: null, truncated: true })).toBe('Bien (respuesta recortada)');
    expect(mcpCallOutcome({ ok: false, error: 'http_403', truncated: false })).toBe(
      'Sin permiso (lo negó el sistema)',
    );
    expect(mcpCallOutcome({ ok: false, error: 'rate_limited', truncated: false })).toBe(
      'Demasiadas consultas en un minuto',
    );
    expect(mcpCallOutcome({ ok: false, error: 'http_502', truncated: false })).toBe('Error del sistema');
    expect(mcpCallOutcome({ ok: false, error: 'algo_nuevo', truncated: false })).toBe('No se pudo');
    expect(mcpCallOutcome({ ok: false, error: null, truncated: false })).toBe('No se pudo');
  });

  it('resume los filtros en una línea y la recorta', () => {
    expect(mcpArgsText(null)).toBe('');
    expect(mcpArgsText({ sucursal: '164', desde: '2026-12-01', vacio: '', nada: null })).toBe(
      'sucursal=164 · desde=2026-12-01',
    );
    expect(mcpArgsText({ lista: ['a', 'b'] })).toBe('lista=["a","b"]');
    const long = mcpArgsText({ texto: 'x'.repeat(300) }, 40);
    expect(long).toHaveLength(40);
    expect(long.endsWith('…')).toBe(true);
  });

  it('muestra la duración en ms o en segundos', () => {
    expect(mcpDuration(250)).toBe('250 ms');
    expect(mcpDuration(1840)).toBe('1.8 s');
  });
});

describe('isMcpPending', () => {
  it('404 (API sin el conector) y 503 (falta la migración) son «todavía no»', () => {
    expect(isMcpPending({ response: { status: 404 } })).toBe(true);
    expect(isMcpPending({ response: { status: 503 } })).toBe(true);
    expect(isMcpPending({ response: { status: 403 } })).toBe(false);
    expect(isMcpPending(new Error('sin red'))).toBe(false);
  });
});

describe('mcpService', () => {
  beforeEach(() => {
    api.get.mockReset();
    api.post.mockReset();
    api.delete.mockReset();
  });

  it('crear y revocar van a las rutas de MIS tokens', async () => {
    api.post.mockResolvedValue({ data: { token: TOKEN, record: { id: 't1' } } });
    api.delete.mockResolvedValue({ data: { id: 't1', status: 'revoked' } });
    await expect(mcpService.createToken({ name: 'Laptop', expiresInDays: 90 })).resolves.toMatchObject({
      token: TOKEN,
    });
    expect(api.post).toHaveBeenCalledWith('/mcp-access/tokens', { name: 'Laptop', expiresInDays: 90 });
    await mcpService.revokeMine('t1');
    expect(api.delete).toHaveBeenCalledWith('/mcp-access/tokens/t1');
  });

  it('las listas mandan sus filtros como parámetros', async () => {
    api.get.mockResolvedValue({ data: { data: [], total: 0, page: 1, limit: 25, totalPages: 0 } });
    await mcpService.myCalls({ page: 2, limit: 25 });
    expect(api.get).toHaveBeenLastCalledWith('/mcp-access/calls', { params: { page: 2, limit: 25 } });
    await mcpService.adminTokens({ status: 'active', search: 'ana' });
    expect(api.get).toHaveBeenLastCalledWith('/mcp-access/admin/tokens', {
      params: { status: 'active', search: 'ana' },
    });
    await mcpService.adminCalls({ onlyErrors: true, tool: 'rangos_listar' });
    expect(api.get).toHaveBeenLastCalledWith('/mcp-access/admin/calls', {
      params: { onlyErrors: true, tool: 'rangos_listar' },
    });
  });

  it('Sistemas revoca con motivo', async () => {
    api.post.mockResolvedValue({ data: {} });
    await mcpService.adminRevoke('t9', 'Equipo extraviado');
    expect(api.post).toHaveBeenCalledWith('/mcp-access/admin/tokens/t9/revoke', { reason: 'Equipo extraviado' });
  });

  it('la pantalla «Autorizar» devuelve al API la solicitud tal cual, en el cuerpo', async () => {
    const request = 'eyJ2IjoxfQ.firma-inventada';
    api.post.mockResolvedValue({ data: { redirectTo: 'https://claude.ai/api/mcp/auth_callback?code=abc' } });
    await mcpService.describeOAuth(request);
    expect(api.post).toHaveBeenLastCalledWith('/mcp-access/oauth/describe', { request });
    await mcpService.approveOAuth(request);
    expect(api.post).toHaveBeenLastCalledWith('/mcp-access/oauth/approve', { request });
    await mcpService.denyOAuth(request);
    expect(api.post).toHaveBeenLastCalledWith('/mcp-access/oauth/deny', { request });
  });

  it('Sistemas ve las aplicaciones registradas', async () => {
    api.get.mockResolvedValue({ data: [] });
    await expect(mcpService.adminOAuthClients()).resolves.toEqual([]);
    expect(api.get).toHaveBeenLastCalledWith('/mcp-access/admin/oauth-clients');
  });
});
