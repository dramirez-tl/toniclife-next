// mcp.ts - Conector de IA (MCP): tokens personales para consultar el sistema desde un asistente.
// Espejo de lo que contesta el API en /mcp-access (mig 243).

export type McpTokenStatus = 'active' | 'expired' | 'revoked';

export interface McpAccessStatus {
  /** El conector está encendido en este servidor. */
  enabledHere: boolean;
  /** La base ya tiene las tablas (migración 243). */
  schema: boolean;
  /** Las dos cosas: se pueden crear tokens y el conector contesta. */
  ready: boolean;
  /** Segunda etapa (hacer cambios). Hoy siempre apagada. */
  writeEnabled: boolean;
  /** Mi cuenta es del personal del admin. */
  staff: boolean;
  /** Dónde se conecta el programa, relativo a la dirección del API. */
  endpointPath: string;
  limits: {
    maxActiveTokens: number;
    expiryOptions: number[];
    defaultExpiryDays: number;
    callsPerMinute: number;
  };
}

/** Un token en pantalla. El token completo NUNCA viene aquí. */
export interface McpToken {
  id: string;
  name: string;
  /** Primeros caracteres, para reconocerlo. */
  prefix: string;
  scope: string;
  status: McpTokenStatus;
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
  lastClient: string | null;
  useCount: number;
  revokedAt: string | null;
  revokeReason: string | null;
}

export interface McpAdminToken extends McpToken {
  userId: string;
  userName: string;
  userEmail: string | null;
  roleCode: string | null;
  roleName: string | null;
  userActive: boolean;
  lastUsedIp: string | null;
  revokedByName: string | null;
}

export interface CreateMcpTokenDto {
  name: string;
  expiresInDays?: number;
}

/** Respuesta al crear: la única vez que el API entrega el token completo. */
export interface McpCreatedToken {
  token: string;
  record: McpToken;
}

export interface McpToolParam {
  name: string;
  required: boolean;
  description: string;
}

export interface McpToolInfo {
  name: string;
  title: string;
  description: string;
  params: McpToolParam[];
}

export interface McpMyTools {
  catalogTotal: number;
  total: number;
  areas: { area: string; label: string; tools: McpToolInfo[] }[];
}

export interface McpCall {
  id: string;
  tool: string;
  ok: boolean;
  httpStatus: number | null;
  durationMs: number;
  resultChars: number | null;
  truncated: boolean;
  error: string | null;
  args: Record<string, unknown> | null;
  client: string | null;
  createdAt: string;
  tokenId: string;
  tokenName: string;
  tokenPrefix: string;
}

export interface McpAdminCall extends McpCall {
  userId: string;
  userName: string;
  clientIp: string | null;
}

export interface McpPage<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface McpSummary {
  activeTokens: number;
  usersWithTokens: number;
  expiringSoon: number;
  calls24h: number;
  calls7d: number;
  errors7d: number;
}

export interface McpMyCallsParams {
  tokenId?: string;
  page?: number;
  limit?: number;
}

export type McpTokenStatusFilter = 'all' | McpTokenStatus;

export interface McpAdminTokensParams {
  status?: McpTokenStatusFilter;
  search?: string;
  page?: number;
  limit?: number;
}

export interface McpAdminCallsParams {
  tokenId?: string;
  userId?: string;
  tool?: string;
  /** Se envía solo cuando es true. */
  onlyErrors?: true;
  page?: number;
  limit?: number;
}
