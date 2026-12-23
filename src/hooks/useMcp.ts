// useMcp.ts - Conector de IA (Admin › Conector de IA).

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { mcpService } from '@/services/mcp.service';
import type {
  CreateMcpTokenDto,
  McpAdminCallsParams,
  McpAdminTokensParams,
  McpMyCallsParams,
} from '@/types/mcp';

// Los tokens y la bitácora cambian mientras la persona usa su asistente: se dan por viejos pronto.
const STALE_MS = 30_000;
const GC_MS = 5 * 60_000;

export const mcpKeys = {
  all: ['mcp'] as const,
  status: () => [...mcpKeys.all, 'status'] as const,
  tools: () => [...mcpKeys.all, 'tools'] as const,
  tokens: () => [...mcpKeys.all, 'tokens'] as const,
  calls: (params: McpMyCallsParams) => [...mcpKeys.all, 'calls', params] as const,
  admin: () => [...mcpKeys.all, 'admin'] as const,
  adminSummary: () => [...mcpKeys.admin(), 'summary'] as const,
  adminTokens: (params: McpAdminTokensParams) => [...mcpKeys.admin(), 'tokens', params] as const,
  adminCalls: (params: McpAdminCallsParams) => [...mcpKeys.admin(), 'calls', params] as const,
  adminOAuthClients: () => [...mcpKeys.admin(), 'oauth-clients'] as const,
  oauthRequest: (request: string) => [...mcpKeys.all, 'oauth-request', request] as const,
};

export const useMcpStatus = () =>
  useQuery({
    queryKey: mcpKeys.status(),
    queryFn: () => mcpService.status(),
    retry: false,
    staleTime: STALE_MS,
    gcTime: GC_MS,
  });

/**
 * Sonda del menú lateral: ¿ya está encendido el conector para mi cuenta? Una consulta por carga
 * de página; si falla (API sin el conector) no insiste hasta recargar.
 */
export const useMcpReadyProbe = (opts: { enabled: boolean }) =>
  useQuery({
    queryKey: mcpKeys.status(),
    queryFn: () => mcpService.status(),
    enabled: opts.enabled,
    staleTime: Infinity,
    gcTime: Infinity,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    retryOnMount: false,
  });

export const useMcpMyTools = (enabled = true) =>
  useQuery({
    queryKey: mcpKeys.tools(),
    queryFn: () => mcpService.myTools(),
    enabled,
    retry: false,
    staleTime: STALE_MS,
    gcTime: GC_MS,
  });

export const useMcpMyTokens = (enabled = true) =>
  useQuery({
    queryKey: mcpKeys.tokens(),
    queryFn: () => mcpService.myTokens(),
    enabled,
    retry: false,
    staleTime: STALE_MS,
    gcTime: GC_MS,
  });

export const useMcpMyCalls = (params: McpMyCallsParams, enabled = true) =>
  useQuery({
    queryKey: mcpKeys.calls(params),
    queryFn: () => mcpService.myCalls(params),
    enabled,
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: STALE_MS,
    gcTime: GC_MS,
  });

export const useCreateMcpToken = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateMcpTokenDto) => mcpService.createToken(dto),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: mcpKeys.tokens() }),
  });
};

export const useRevokeMcpToken = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (tokenId: string) => mcpService.revokeMine(tokenId),
    // También la vista de Sistemas, por si quien revoca la tiene abierta.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: mcpKeys.all }),
  });
};

// ── Inicio de sesión: la pantalla «Autorizar» ──

/**
 * Qué aplicación pide conectarse. No se guarda ni se repite sola: la solicitud vence en
 * minutos y la respuesta depende de quién tiene la sesión abierta.
 */
export const useMcpOAuthRequest = (request: string) =>
  useQuery({
    queryKey: mcpKeys.oauthRequest(request),
    queryFn: () => mcpService.describeOAuth(request),
    enabled: request.length > 0,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

export const useApproveMcpOAuth = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: string) => mcpService.approveOAuth(request),
    // La aplicación quedará en «Mis tokens» en cuanto termine de conectarse.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: mcpKeys.tokens() }),
  });
};

export const useDenyMcpOAuth = () =>
  useMutation({ mutationFn: (request: string) => mcpService.denyOAuth(request) });

// ── Sistemas (permiso mcp:manage) ──

export const useMcpAdminOAuthClients = (enabled = true) =>
  useQuery({
    queryKey: mcpKeys.adminOAuthClients(),
    queryFn: () => mcpService.adminOAuthClients(),
    enabled,
    retry: false,
    staleTime: STALE_MS,
    gcTime: GC_MS,
  });

export const useMcpAdminSummary = (enabled = true) =>
  useQuery({
    queryKey: mcpKeys.adminSummary(),
    queryFn: () => mcpService.adminSummary(),
    enabled,
    retry: false,
    staleTime: STALE_MS,
    gcTime: GC_MS,
  });

export const useMcpAdminTokens = (params: McpAdminTokensParams, enabled = true) =>
  useQuery({
    queryKey: mcpKeys.adminTokens(params),
    queryFn: () => mcpService.adminTokens(params),
    enabled,
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: STALE_MS,
    gcTime: GC_MS,
  });

export const useMcpAdminCalls = (params: McpAdminCallsParams, enabled = true) =>
  useQuery({
    queryKey: mcpKeys.adminCalls(params),
    queryFn: () => mcpService.adminCalls(params),
    enabled,
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: STALE_MS,
    gcTime: GC_MS,
  });

export const useAdminRevokeMcpToken = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ tokenId, reason }: { tokenId: string; reason: string }) =>
      mcpService.adminRevoke(tokenId, reason),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: mcpKeys.all }),
  });
};
