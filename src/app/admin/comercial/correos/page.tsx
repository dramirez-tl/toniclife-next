'use client';

// Comercial › Correos (mig 239): correos con imagen y botones de descarga para los distribuidores.

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PlusIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useCreateEmailCampaign, useEmailCampaigns } from '@/hooks/useEmailCampaigns';
import { apiErrorMessage } from '@/lib/api-error';
import { STATUS, dateTimeLabel, formatCount } from '@/lib/email-campaign';
import type { EmailCampaign } from '@/types/emailCampaign';
import { CORREOS_PATH, CorreosShell, LoadError } from './components/CorreosShell';

export default function CorreosPage() {
  const { data, error, refetch } = useEmailCampaigns();
  const [creating, setCreating] = useState(false);

  return (
    <CorreosShell
      title="Correos"
      subtitle="Manda a los distribuidores un correo con imagen y botones para descargar archivos"
      actions={
        data?.length ? (
          <Button variant="secondary" onClick={() => setCreating(true)}>
            <PlusIcon className="h-4 w-4" aria-hidden />
            Nuevo correo
          </Button>
        ) : undefined
      }
    >
      {error && !data ? (
        <LoadError error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <Skeleton className="h-64 w-full" />
      ) : data.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center">
            <p className="text-lg font-semibold">Todavía no hay correos</p>
            <p className="mt-1 text-muted-foreground">
              Crea el primero: sube la imagen, agrega los archivos y mándate una prueba.
            </p>
            <Button className="mt-5" onClick={() => setCreating(true)}>
              <PlusIcon className="h-4 w-4" aria-hidden />
              Nuevo correo
            </Button>
          </CardContent>
        </Card>
      ) : (
        <CampaignsTable campaigns={data} />
      )}
      <CreateDialog open={creating} onOpenChange={setCreating} />
    </CorreosShell>
  );
}

function CampaignsTable({ campaigns }: { campaigns: EmailCampaign[] }) {
  return (
    <Card className="py-0">
      <CardContent className="overflow-x-auto p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-6">Correo</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead className="text-right">Enviados</TableHead>
              <TableHead className="text-right">Tocaron un botón</TableHead>
              <TableHead className="pr-6 text-right">Fecha</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {campaigns.map((c) => (
              <TableRow key={c.id}>
                <TableCell className="min-w-56 pl-6 whitespace-normal">
                  <Link href={`${CORREOS_PATH}/${c.id}`} className="font-medium text-primary hover:underline">
                    {c.name}
                  </Link>
                  <p className="text-sm text-muted-foreground">{c.subject || 'Sin asunto'}</p>
                </TableCell>
                <TableCell>
                  <Badge variant={STATUS[c.status].variant}>{STATUS[c.status].label}</Badge>
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {c.status === 'draft' ? '' : `${formatCount(c.stats.sent)} de ${formatCount(c.stats.total)}`}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {c.status === 'draft' ? '' : formatCount(c.stats.clicked)}
                </TableCell>
                <TableCell className="pr-6 text-right text-sm text-muted-foreground">
                  {dateTimeLabel(c.finishedAt ?? c.scheduledAt ?? c.startedAt ?? c.createdAt)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function CreateDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const [name, setName] = useState('');
  const create = useCreateEmailCampaign();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await create.mutateAsync(name.trim());
      router.push(`${CORREOS_PATH}/${created.id}`);
    } catch (error) {
      toast.error(apiErrorMessage(error, 'No se pudo crear. Inténtalo otra vez.'));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={(e) => void submit(e)} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Nuevo correo</DialogTitle>
            <DialogDescription>El nombre es solo para identificarlo aquí; no lo ve quien lo recibe.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="nuevo-nombre">Nombre</Label>
            <Input
              id="nuevo-nombre"
              value={name}
              maxLength={120}
              autoFocus
              placeholder="Presentación Recalibra"
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={!name.trim() || create.isPending}>
              {create.isPending ? 'Creando…' : 'Crear'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
