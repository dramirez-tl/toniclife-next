'use client';

// Crear un token: primero nombre y vigencia; después el token, que se muestra UNA sola vez,
// con las instrucciones ya armadas. Al cerrar se borra de la memoria de la pantalla.

import { useState } from 'react';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { McpConnectGuide, McpCopyBlock } from '@/components/admin/mcp/McpConnectGuide';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useCreateMcpToken } from '@/hooks/useMcp';
import { apiErrorMessage } from '@/lib/api-error';
import { mcpDate, mcpExpiryOptionLabel } from '@/lib/mcp';
import type { McpAccessStatus, McpCreatedToken } from '@/types/mcp';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  limits: McpAccessStatus['limits'];
  url: string;
  /** Dirección con inicio de sesión, si está encendida (para la nota de los planes de equipo). */
  oauthUrl?: string | null;
}

export function McpCreateTokenDialog({ open, onOpenChange, limits, url, oauthUrl }: Props) {
  const create = useCreateMcpToken();
  const [name, setName] = useState('');
  const [days, setDays] = useState(String(limits.defaultExpiryDays));
  const [created, setCreated] = useState<McpCreatedToken | null>(null);

  const close = () => {
    setCreated(null);
    setName('');
    setDays(String(limits.defaultExpiryDays));
    create.reset();
    onOpenChange(false);
  };

  const cleanName = name.trim();
  const submit = async () => {
    if (cleanName.length < 2 || create.isPending) return;
    try {
      setCreated(await create.mutateAsync({ name: cleanName, expiresInDays: Number(days) }));
    } catch (err) {
      toast.error(apiErrorMessage(err, 'No se pudo crear el token.'));
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Con el token a la vista no se cierra por un clic fuera: solo con el botón.
        if (!next && !created) close();
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" showCloseButton={!created}>
        {created ? (
          <>
            <DialogHeader>
              <DialogTitle>Tu token está listo</DialogTitle>
              <DialogDescription>
                «{created.record.name}» · vence el {mcpDate(created.record.expiresAt)}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
                <ExclamationTriangleIcon className="mt-0.5 size-5 shrink-0" />
                <p>
                  <strong>Cópialo ahora: no se vuelve a mostrar.</strong> Trátalo como tu contraseña: no lo
                  compartas ni lo mandes por chat o correo. Si se pierde o alguien más lo ve, revócalo aquí y crea
                  otro.
                </p>
              </div>
              <McpCopyBlock label="Tu token" value={created.token} copiedMessage="Token copiado" />
              <div className="space-y-2">
                <p className="text-sm font-medium">Conéctalo a tu programa</p>
                <McpConnectGuide url={url} token={created.token} oauthUrl={oauthUrl} />
              </div>
            </div>
            <DialogFooter>
              <Button onClick={close}>Ya lo guardé, cerrar</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Crear token</DialogTitle>
              <DialogDescription>
                Un token por programa o equipo: así puedes revocar uno sin desconectar los demás.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="mcp-token-name">Nombre</Label>
                <Input
                  id="mcp-token-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void submit();
                  }}
                  placeholder="Por ejemplo: Claude en mi laptop"
                  maxLength={80}
                  autoFocus
                />
                <p className="text-xs text-muted-foreground">Para reconocerlo después en tu lista.</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="mcp-token-days">Vigencia</Label>
                <Select value={days} onValueChange={setDays}>
                  <SelectTrigger id="mcp-token-days" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {limits.expiryOptions.map((option) => (
                      <SelectItem key={option} value={String(option)}>
                        {mcpExpiryOptionLabel(option)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Al vencer deja de funcionar y creas uno nuevo. Puedes revocarlo antes cuando quieras.
                </p>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={close} disabled={create.isPending}>
                Cancelar
              </Button>
              <Button onClick={() => void submit()} disabled={cleanName.length < 2 || create.isPending}>
                {create.isPending ? 'Creando…' : 'Crear token'}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
