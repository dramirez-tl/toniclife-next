'use client';

// Qué puede consultar MI usuario por el conector: lo arma el API con los permisos de hoy.

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useMcpMyTools } from '@/hooks/useMcp';
import { apiErrorMessage } from '@/lib/api-error';

export function McpToolsList() {
  const tools = useMcpMyTools();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Qué puedo consultar</CardTitle>
        <CardDescription>
          {tools.data
            ? `Tu usuario alcanza ${tools.data.total} de las ${tools.data.catalogTotal} consultas del conector. ` +
              'Son las mismas pantallas que ves en el admin: si Sistemas cambia tu rol, esta lista cambia sola.'
            : 'Las consultas dependen de los permisos de tu rol.'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {tools.isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : tools.isError ? (
          <p className="text-sm text-destructive">
            {apiErrorMessage(tools.error, 'No se pudo cargar la lista de consultas.')}
          </p>
        ) : !tools.data || tools.data.total === 0 ? (
          <p className="text-sm text-muted-foreground">
            Tu rol todavía no alcanza ninguna consulta. Pide a Sistemas los permisos que necesites.
          </p>
        ) : (
          <Accordion type="multiple" defaultValue={tools.data.areas.slice(0, 1).map((a) => a.area)}>
            {tools.data.areas.map((group) => (
              <AccordionItem key={group.area} value={group.area}>
                <AccordionTrigger>
                  <span>
                    {group.label}{' '}
                    <span className="font-normal tabular-nums text-muted-foreground">({group.tools.length})</span>
                  </span>
                </AccordionTrigger>
                <AccordionContent>
                  <ul className="divide-y divide-border">
                    {group.tools.map((tool) => (
                      <li key={tool.name} className="space-y-1 py-3 first:pt-0 last:pb-0">
                        <p className="text-sm font-medium">{tool.title}</p>
                        <p className="text-sm text-muted-foreground">{tool.description}</p>
                        {tool.params.length > 0 && (
                          <p className="text-xs text-muted-foreground">
                            Filtros:{' '}
                            {tool.params.map((param, index) => (
                              <span key={param.name} title={param.description}>
                                {index > 0 && ', '}
                                <span className="font-mono">{param.name}</span>
                                {param.required && ' (obligatorio)'}
                              </span>
                            ))}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        )}
      </CardContent>
    </Card>
  );
}
