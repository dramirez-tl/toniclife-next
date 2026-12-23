'use client';

// Cómo conectar cada programa al conector. Con `token` (recién creado) los comandos salen
// completos; sin él llevan el hueco para pegarlo.

import { useState } from 'react';
import { CheckIcon, ClipboardDocumentIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { mcpProgramGuides } from '@/lib/mcp';
import { cn } from '@/lib/utils';

export async function copyText(text: string, done: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
    return true;
  } catch {
    toast.error('No se pudo copiar. Selecciona el texto y cópialo a mano.');
    return false;
  }
}

export function McpCopyBlock({
  label,
  value,
  copiedMessage = 'Copiado',
  className,
}: {
  label?: string;
  value: string;
  copiedMessage?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    if (!(await copyText(value, copiedMessage))) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div className={cn('overflow-hidden rounded-lg border border-border bg-muted/60', className)}>
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-1.5">
        <span className="truncate text-xs font-medium text-muted-foreground">{label ?? 'Texto'}</span>
        <Button type="button" variant="ghost" size="sm" onClick={copy} className="h-7 shrink-0 px-2 text-xs">
          {copied ? <CheckIcon className="size-4" /> : <ClipboardDocumentIcon className="size-4" />}
          {copied ? 'Copiado' : 'Copiar'}
        </Button>
      </div>
      <pre className="max-h-64 overflow-auto whitespace-pre-wrap px-3 py-2.5 font-mono text-xs leading-relaxed text-foreground [overflow-wrap:anywhere]">
        {value}
      </pre>
    </div>
  );
}

export function McpConnectGuide({
  url,
  token,
  oauthUrl,
}: {
  url: string;
  token?: string | null;
  /** Dirección con inicio de sesión, si el servidor la tiene encendida. */
  oauthUrl?: string | null;
}) {
  const guides = mcpProgramGuides(url, token, oauthUrl);
  return (
    <Tabs defaultValue={guides[0].id}>
      <TabsList className="flex w-full flex-wrap justify-start gap-1 group-data-[orientation=horizontal]/tabs:h-auto">
        {guides.map((guide) => (
          <TabsTrigger key={guide.id} value={guide.id} className="h-8 flex-none px-3">
            {guide.label}
          </TabsTrigger>
        ))}
      </TabsList>
      {guides.map((guide) => (
        <TabsContent key={guide.id} value={guide.id} className="mt-3 space-y-3">
          {guide.steps.length > 0 && (
            <ol className="list-decimal space-y-1.5 pl-5 text-sm">
              {guide.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          )}
          {guide.code && (
            <McpCopyBlock
              label={guide.codeLabel}
              value={guide.code}
              copiedMessage={token && guide.auth === 'token' ? 'Copiado (incluye tu token)' : 'Copiado'}
            />
          )}
          {guide.available && guide.auth === 'token' && !token && guide.id !== 'claude-app' && (
            <p className="text-xs text-muted-foreground">
              Cambia <span className="font-mono">PEGA_AQUI_TU_TOKEN</span> por tu token. Si ya no lo tienes, crea
              uno nuevo: el sistema no lo guarda y no puede volver a mostrarlo.
            </p>
          )}
          {guide.note && (
            <p
              className={cn(
                'rounded-lg px-3 py-2 text-sm',
                guide.available ? 'bg-amber-50 text-amber-900' : 'bg-muted text-muted-foreground',
              )}
            >
              {guide.note}
            </p>
          )}
        </TabsContent>
      ))}
    </Tabs>
  );
}
