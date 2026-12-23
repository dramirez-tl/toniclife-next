import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MCP_TOKEN_PLACEHOLDER,
  isMcpPending,
  mcpArgsText,
  mcpCallOutcome,
  mcpDate,
  mcpDateTime,
  mcpDaysLeft,
  mcpDuration,
  mcpEndpointUrl,
  mcpExpiresSoon,
  mcpExpiryOptionLabel,
  mcpExpiryText,
  mcpProgramGuides,
} from './mcp';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), delete: vi.fn() }));
vi.mock('@/lib/axios', () => ({ default: api }));
import { mcpService } from '@/services/mcp.service';

const URL = 'https://api.ejemplo.test/api/v1/mcp';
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
});
