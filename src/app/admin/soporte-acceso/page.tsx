'use client';

// Soporte de acceso (Call Center, 16-dic-2026): a quién llamar porque no ha podido entrar, qué le
// pasa y las herramientas para resolverlo en la misma llamada. La lista se arma sola con los
// intentos de entrar de los últimos 30 días; si la persona entra por su cuenta, se completa sola.

import { useEffect, useState } from 'react';
import { LifebuoyIcon, MagnifyingGlassIcon, PlusIcon } from '@heroicons/react/24/outline';
import { AddSupportCaseDialog } from '@/components/admin/access-support/AddSupportCaseDialog';
import { SupportCasePanel } from '@/components/admin/access-support/SupportCasePanel';
import { SupportCaseRow } from '@/components/admin/access-support/SupportCaseRow';
import { PermissionGuard } from '@/components/auth';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useSupportCases } from '@/hooks/useAccessSupport';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { PROBLEM_FILTERS, PROBLEM_LABEL, VIEW_TABS, isModulePending, nextCaseId } from '@/lib/access-support';
import { apiErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/utils';
import type { SupportProblem } from '@/types/accessSupport';

const PAGE_SIZE = 25;

export default function AccessSupportPage() {
  return (
    <PermissionGuard permissions={['access_support:manage']}>
      <AccessSupportContent />
    </PermissionGuard>
  );
}

function AccessSupportContent() {
  const [tab, setTab] = useState(VIEW_TABS[0]);
  const [problem, setProblem] = useState<SupportProblem | 'all'>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  /** La persona abierta y su lugar en la lista, para saber quién sigue cuando salga de ella. */
  const [selected, setSelected] = useState<{ id: string; index: number } | null>(null);
  const term = useDebouncedValue(search.trim());

  const list = useSupportCases({
    view: tab.view,
    problem: problem === 'all' ? undefined : problem,
    search: term || undefined,
    page,
    limit: PAGE_SIZE,
  });

  // «Hace 5 min» y «Toca llamarle» dependen de la hora.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const rows = list.data?.data ?? [];
  const summary = list.data?.summary;
  const totalPages = list.data?.totalPages ?? 1;
  const filtered = problem !== 'all' || !!term;

  const open = (id: string, index: number) => {
    setSelected({ id, index });
    window.scrollTo({ top: 0 });
  };
  const nextId = selected ? nextCaseId(rows.map((r) => r.customerId), selected.id, selected.index) : null;

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-gray-50">
      <div className="bg-gradient-to-r from-[#3E667D] to-[#0A4B94] text-white">
        <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-6 sm:px-6 lg:px-8">
          <div>
            <div className="flex items-center gap-3">
              <LifebuoyIcon className="h-8 w-8 shrink-0" />
              <h1 className="text-2xl font-bold sm:text-3xl">Soporte de acceso</h1>
            </div>
            <p className="mt-1 text-sm text-white/80 sm:text-base">
              Distribuidores que no han podido entrar a su cuenta. Llámales y ayúdales a entrar.
            </p>
          </div>
          <Button variant="secondary" onClick={() => setAdding(true)}>
            <PlusIcon /> Agregar persona
          </Button>
        </div>
      </div>

      <div className="px-4 py-6 sm:px-6 lg:px-8">
        {isModulePending(list.error) ? (
          <Card>
            <CardContent className="space-y-1">
              <p className="font-medium">Este módulo todavía no está activado</p>
              <p className="text-sm text-muted-foreground">
                Avisa a Sistemas: falta aplicar la migración 238 en la base de datos.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(20rem,2fr)_5fr]">
            <div className={cn('min-w-0 space-y-4', selected && 'hidden lg:block')}>
              <Tabs
                value={tab.view}
                onValueChange={(view) => {
                  setTab(VIEW_TABS.find((t) => t.view === view) ?? VIEW_TABS[0]);
                  setPage(1);
                  setSelected(null);
                }}
              >
                <TabsList className="grid w-full grid-cols-2 gap-1 group-data-[orientation=horizontal]/tabs:h-auto">
                  {VIEW_TABS.map((t) => (
                    <TabsTrigger key={t.view} value={t.view} className="h-9">
                      {t.label}
                      {summary && <span className="tabular-nums text-muted-foreground">{summary[t.count]}</span>}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>

              <div className="space-y-2">
                <div className="relative">
                  <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Número, nombre, correo o teléfono"
                    aria-label="Buscar en la lista"
                    maxLength={80}
                    className="bg-card pl-9"
                  />
                </div>
                <Select
                  value={problem}
                  onValueChange={(value) => {
                    setProblem(value as SupportProblem | 'all');
                    setPage(1);
                  }}
                >
                  <SelectTrigger className="w-full bg-card" aria-label="Filtrar por problema">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos los problemas</SelectItem>
                    {PROBLEM_FILTERS.map((p) => (
                      <SelectItem key={p} value={p}>
                        {PROBLEM_LABEL[p]}
                        {summary ? ` (${summary.byProblem[p]})` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <Card className="gap-0 overflow-hidden py-0">
                {list.isPending ? (
                  <div className="space-y-4 p-4">
                    {[0, 1, 2, 3].map((i) => (
                      <Skeleton key={i} className="h-16 w-full" />
                    ))}
                  </div>
                ) : list.isError && !list.data ? (
                  <div className="space-y-3 p-4">
                    <p className="text-sm">{apiErrorMessage(list.error, 'No se pudo cargar la lista.')}</p>
                    <Button variant="outline" size="sm" onClick={() => void list.refetch()}>
                      Intentar de nuevo
                    </Button>
                  </div>
                ) : rows.length === 0 ? (
                  <p className="p-6 text-sm text-muted-foreground">
                    {filtered ? 'Nadie coincide con lo que buscas en esta pestaña.' : tab.empty}
                  </p>
                ) : (
                  <ul className="divide-y lg:max-h-[max(24rem,calc(100vh-22rem))] lg:overflow-y-auto">
                    {rows.map((row, index) => (
                      <li key={row.customerId}>
                        <SupportCaseRow
                          item={row}
                          now={now}
                          selected={row.customerId === selected?.id}
                          onSelect={() => open(row.customerId, index)}
                        />
                      </li>
                    ))}
                  </ul>
                )}
                {totalPages > 1 && (
                  <div className="flex items-center justify-between gap-2 border-t px-3 py-2 text-sm text-muted-foreground">
                    <Button variant="ghost" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                      Anterior
                    </Button>
                    <span className="tabular-nums">
                      {page} de {totalPages}
                    </span>
                    <Button variant="ghost" size="sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>
                      Siguiente
                    </Button>
                  </div>
                )}
              </Card>
            </div>

            <div className={cn('min-w-0', !selected && 'hidden lg:block')}>
              {selected ? (
                <SupportCasePanel
                  key={selected.id}
                  customerId={selected.id}
                  now={now}
                  onBack={() => setSelected(null)}
                  onNext={nextId ? () => open(nextId, Math.max(0, rows.findIndex((r) => r.customerId === nextId))) : null}
                />
              ) : (
                <Card>
                  <CardContent className="py-16 text-center text-muted-foreground">
                    Elige a una persona de la lista para ver qué le pasa y cómo ayudarle.
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        )}
      </div>

      <AddSupportCaseDialog
        open={adding}
        onOpenChange={setAdding}
        onAdded={(added) => {
          setAdding(false);
          setSelected({ id: added.customerId, index: 0 });
        }}
      />
    </div>
  );
}
