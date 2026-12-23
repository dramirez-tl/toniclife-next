// mcp.service.ts - Conector de IA (Admin › Conector de IA). El token completo solo lo entrega
// `createToken`, una vez; las listas traen nada más sus primeros caracteres.

import api from '@/lib/axios';
import type {
  CreateMcpTokenDto,
  McpAccessStatus,
  McpAdminCall,
  McpAdminCallsParams,
  McpAdminToken,
  McpAdminTokensParams,
  McpCall,
  McpCreatedToken,
  McpMyCallsParams,
  McpMyTools,
  McpPage,
  McpSummary,
  McpToken,
} from '@/types/mcp';

const BASE = '/mcp-access';

class McpService {
  async status(): Promise<McpAccessStatus> {
    const { data } = await api.get<McpAccessStatus>(`${BASE}/status`);
    return data;
  }

  /** Lo que MI usuario alcanza por el conector, con los permisos de hoy. */
  async myTools(): Promise<McpMyTools> {
    const { data } = await api.get<McpMyTools>(`${BASE}/tools`);
    return data;
  }

  async myTokens(): Promise<McpToken[]> {
    const { data } = await api.get<McpToken[]>(`${BASE}/tokens`);
    return data;
  }

  async createToken(dto: CreateMcpTokenDto): Promise<McpCreatedToken> {
    const { data } = await api.post<McpCreatedToken>(`${BASE}/tokens`, dto);
    return data;
  }

  async revokeMine(tokenId: string): Promise<McpToken> {
    const { data } = await api.delete<McpToken>(`${BASE}/tokens/${tokenId}`);
    return data;
  }

  async myCalls(params: McpMyCallsParams): Promise<McpPage<McpCall>> {
    const { data } = await api.get<McpPage<McpCall>>(`${BASE}/calls`, { params });
    return data;
  }

  // ── Sistemas (permiso mcp:manage) ──

  async adminSummary(): Promise<McpSummary> {
    const { data } = await api.get<McpSummary>(`${BASE}/admin/summary`);
    return data;
  }

  async adminTokens(params: McpAdminTokensParams): Promise<McpPage<McpAdminToken>> {
    const { data } = await api.get<McpPage<McpAdminToken>>(`${BASE}/admin/tokens`, { params });
    return data;
  }

  async adminCalls(params: McpAdminCallsParams): Promise<McpPage<McpAdminCall>> {
    const { data } = await api.get<McpPage<McpAdminCall>>(`${BASE}/admin/calls`, { params });
    return data;
  }

  async adminRevoke(tokenId: string, reason: string): Promise<void> {
    await api.post(`${BASE}/admin/tokens/${tokenId}/revoke`, { reason });
  }
}

export const mcpService = new McpService();
