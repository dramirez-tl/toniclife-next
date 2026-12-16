'use client';

// El correo tal como lo arma el servidor. El marco no ejecuta nada ni abre enlaces (sandbox vacío).

import { useState } from 'react';
import { ComputerDesktopIcon, DevicePhoneMobileIcon } from '@heroicons/react/24/outline';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { localPreview } from '@/lib/email-campaign';
import { cn } from '@/lib/utils';

export function EmailPreview({ subject, html }: { subject: string; html: string }) {
  const [device, setDevice] = useState('celular');
  return (
    <Card className="gap-4 xl:sticky xl:top-16">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <CardTitle>Vista previa</CardTitle>
        <Tabs value={device} onValueChange={setDevice}>
          <TabsList>
            <TabsTrigger value="celular">
              <DevicePhoneMobileIcon className="h-4 w-4" aria-hidden />
              Celular
            </TabsTrigger>
            <TabsTrigger value="computadora">
              <ComputerDesktopIcon className="h-4 w-4" aria-hidden />
              Computadora
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </CardHeader>
      <CardContent>
        <p className="mb-3 text-sm text-muted-foreground">
          Asunto: <span className="font-medium text-foreground">{subject || 'Sin asunto'}</span>
        </p>
        <iframe
          title="Vista previa del correo"
          sandbox=""
          srcDoc={localPreview(html)}
          className={cn(
            'mx-auto block h-[70vh] min-h-[28rem] w-full rounded-lg border border-border bg-[#EEF1F4]',
            device === 'celular' && 'max-w-[24.375rem]',
          )}
        />
      </CardContent>
    </Card>
  );
}
