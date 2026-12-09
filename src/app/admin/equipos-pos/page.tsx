'use client';

// Admin › Sistemas › Equipos del POS — la computadora de cada caja: qué tiene, cómo rinde y
// si conviene cambiarla.
//
// Sistemas (Diego, 8-dic-2026): «ver el rendimiento de la computadora donde está instalado el
// punto de venta, para saber si está bien o cambiarla… que diga los periféricos y su estatus
// (quiénes tienen bocinas, quiénes cámara), el almacenamiento, tipo de disco duro, vida útil,
// RAM, procesador, todo».
//
// Cada caja con POS 2.6.0 o posterior manda su reporte cada 3 horas. Las reglas del
// diagnóstico (Bien / Revisar / Urgente) viven en lib/pos-equipment.ts. Solo lectura.

import { useEffect, useMemo, useState } from 'react';
import {
  ArrowPathIcon,
  ComputerDesktopIcon,
  MagnifyingGlassIcon,
  MicrophoneIcon,
  PrinterIcon,
  SpeakerWaveIcon,
  VideoCameraIcon,
} from '@heroicons/react/24/outline';
import { PermissionGuard } from '@/components/auth';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { Input } from '@/components/ui/input';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { usePosEquipment } from '@/hooks/usePosEquipment';
import {
  EQUIPMENT_LEVEL_LABEL,
  agoText,
  diskHealthLabel,
  diskLabel,
  diskLifeText,
  equipmentBranchOptions,
  equipmentName,
  equipmentSummary,
  evaluateRows,
  filterByBranch,
  realPrinters,
  sortEquipment,
  type EquipmentDevice,
  type EquipmentLevel,
  type EvaluatedEquipment,
} from '@/lib/pos-equipment';

const LEVEL_BADGE: Record<EquipmentLevel, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  ok: 'success',
  attention: 'warning',
  critical: 'destructive',
  no_report: 'secondary',
};

const LEVEL_OPTIONS = [
  { value: 'critical', label: 'Urgente' },
  { value: 'attention', label: 'Revisar' },
  { value: 'ok', label: 'Bien' },
  { value: 'no_report', label: 'Sin reporte' },
  { value: 'no_camera', label: 'Sin cámara' },
  { value: 'no_speakers', label: 'Sin bocinas' },
];

const SIGNAL_TEXT = { online: 'En línea', offline: 'Apagada o cerrada', stale: 'Sin usarse', never: 'Nunca conectó' } as const;

const gb = (n: number | null): string => (n === null ? '—' : `${Number.isInteger(n) ? n : n.toFixed(1)} GB`);

/** Tiene / no tiene / sin dato, con su ícono. */
function Peripheral({
  icon: Icon,
  label,
  devices,
}: {
  icon: typeof VideoCameraIcon;
  label: string;
  devices: readonly EquipmentDevice[] | null;
}) {
  const state = devices === null ? 'unknown' : devices.length === 0 ? 'missing' : devices.some((d) => d.ok) ? 'ok' : 'fault';
  const title =
    state === 'unknown'
      ? `${label}: sin dato`
      : state === 'missing'
        ? `${label}: no tiene`
        : `${label}: ${devices!.map((d) => `${d.name}${d.ok ? '' : ' (con falla)'}`).join(', ')}`;
  return (
    <span
      title={title}
      aria-label={title}
      className={cn(
        'inline-flex size-7 items-center justify-center rounded-md border',
        state === 'ok' && 'border-emerald-200 bg-emerald-50 text-emerald-700',
        state === 'missing' && 'border-rose-200 bg-rose-50 text-rose-600',
        state === 'fault' && 'border-amber-200 bg-amber-50 text-amber-700',
        state === 'unknown' && 'border-border bg-muted text-muted-foreground/60',
      )}
    >
      <Icon className={cn('h-4 w-4', state === 'missing' && 'opacity-60')} aria-hidden />
    </span>
  );
}

export default function PosEquipmentPage() {
  return (
    <PermissionGuard permissions={['assets', 'assets:read', 'pos_licenses:manage']}>
      <PosEquipmentContent />
    </PermissionGuard>
  );
}

function PosEquipmentContent() {
  const query = usePosEquipment();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  // Sucursal elegida (Sistemas, 9-dic-2026): las tarjetas y la tabla muestran solo sus cajas.
  const [branch, setBranch] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);

  // «hace N min» avanza aunque no llegue nada nuevo.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const allItems = useMemo(() => sortEquipment(evaluateRows(query.data ?? [], now)), [query.data, now]);
  const branchOptions = useMemo(() => equipmentBranchOptions(allItems), [allItems]);
  const items = useMemo(() => filterByBranch(allItems, branch), [allItems, branch]);
  const branchLabel = branchOptions.find((b) => b.value === branch)?.label ?? null;
  const summary = useMemo(() => equipmentSummary(items), [items]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (filter === 'no_camera' && !(it.facts.cameras !== null && it.facts.cameras.length === 0)) return false;
      if (filter === 'no_speakers' && !(it.facts.speakers !== null && it.facts.speakers.length === 0)) return false;
      if (filter && filter !== 'no_camera' && filter !== 'no_speakers' && it.evaluation.level !== filter) return false;
      if (!q) return true;
      const hay = [it.row.label, it.row.branchName, it.row.branchCode, equipmentName(it.facts), it.facts.hostname, it.facts.cpuName, it.facts.serial]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [items, search, filter]);

  const open = allItems.find((it) => it.row.id === openId) ?? null;

  const columns: DataTableColumn<EvaluatedEquipment>[] = [
    {
      key: 'terminal',
      header: 'Caja',
      sortable: true,
      sortValue: (it) => `${it.row.branchCode ?? ''} ${it.row.label ?? ''}`,
      render: (it) => (
        <div className="min-w-[10rem]">
          <p className="font-medium text-foreground">{it.row.label || 'Caja sin nombre'}</p>
          <p className="text-xs text-muted-foreground">{[it.row.branchCode, it.row.branchName].filter(Boolean).join(' · ') || 'Sin sucursal'}</p>
        </div>
      ),
    },
    {
      key: 'level',
      header: 'Diagnóstico',
      sortable: true,
      sortValue: (it) => ({ critical: 0, attention: 1, no_report: 2, ok: 3 })[it.evaluation.level],
      render: (it) => (
        <div className="min-w-[12rem] max-w-[22rem]">
          <Badge variant={LEVEL_BADGE[it.evaluation.level]}>{EQUIPMENT_LEVEL_LABEL[it.evaluation.level]}</Badge>
          <p className="mt-1 text-xs text-muted-foreground">
            {it.evaluation.level === 'no_report'
              ? 'La caja aún no manda reporte (POS anterior a 2.6.0).'
              : it.evaluation.findings.length > 0
                ? `${it.evaluation.findings[0].text}${it.evaluation.findings.length > 1 ? ` (+${it.evaluation.findings.length - 1})` : ''}`
                : (it.evaluation.notes[0] ?? 'Sin observaciones.')}
          </p>
        </div>
      ),
    },
    {
      key: 'machine',
      header: 'Equipo',
      sortable: true,
      sortValue: (it) => equipmentName(it.facts),
      render: (it) => (
        <div className="min-w-[11rem]">
          <p className="text-sm text-foreground">{equipmentName(it.facts)}</p>
          <p className="text-xs text-muted-foreground">{it.facts.osName || 'Sistema sin dato'}</p>
        </div>
      ),
    },
    {
      key: 'cpu',
      header: 'Procesador y RAM',
      sortable: true,
      sortValue: (it) => it.facts.ramGb ?? -1,
      render: (it) => (
        <div className="min-w-[12rem]">
          <p className="text-sm text-foreground">{it.facts.cpuName || 'Sin dato'}</p>
          <p className="text-xs text-muted-foreground">
            {gb(it.facts.ramGb)} de RAM
            {it.facts.cpuLogical !== null ? ` · ${it.facts.cpuLogical} hilos` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'disk',
      header: 'Disco',
      render: (it) => {
        const disk = it.facts.disks.find((d) => d.bus.toUpperCase() !== 'USB') ?? it.facts.disks[0];
        const sys = it.facts.volumes.find((v) => v.system) ?? it.facts.volumes[0];
        if (!disk && !sys) return <span className="text-sm text-muted-foreground">Sin dato</span>;
        return (
          <div className="min-w-[10rem]">
            <p className="text-sm text-foreground">{disk ? diskLabel(disk) : '—'}</p>
            {sys && <p className="text-xs text-muted-foreground">{gb(sys.freeGb)} libres en {sys.drive || 'el sistema'}</p>}
          </div>
        );
      },
    },
    {
      key: 'peripherals',
      header: 'Periféricos',
      render: (it) => (
        <div className="flex gap-1.5">
          <Peripheral icon={VideoCameraIcon} label="Cámara" devices={it.facts.cameras} />
          <Peripheral icon={SpeakerWaveIcon} label="Bocinas" devices={it.facts.speakers} />
          <Peripheral icon={MicrophoneIcon} label="Micrófono" devices={it.facts.microphones} />
          <Peripheral
            icon={PrinterIcon}
            label="Impresora"
            devices={it.facts.printers === null ? null : realPrinters(it.facts).map((p) => ({ name: p.name, ok: !p.offline }))}
          />
        </div>
      ),
    },
    {
      key: 'usage',
      header: 'Uso (promedio)',
      sortable: true,
      sortValue: (it) => it.facts.performance?.memAvgPct ?? -1,
      render: (it) =>
        it.facts.performance ? (
          <div className="min-w-[8rem] text-sm tabular-nums">
            <p>CPU {it.facts.performance.cpuAvgPct} %</p>
            <p className="text-muted-foreground">RAM {it.facts.performance.memAvgPct} %</p>
          </div>
        ) : (
          <span className="text-sm text-muted-foreground">Sin dato</span>
        ),
    },
    {
      key: 'signal',
      header: 'Señal',
      sortable: true,
      sortValue: (it) => it.row.lastSeenAt ?? '',
      render: (it) => (
        <div className="min-w-[8rem]">
          <p className={cn('text-sm', it.signal === 'online' ? 'text-emerald-700' : 'text-foreground')}>{SIGNAL_TEXT[it.signal]}</p>
          <p className="text-xs text-muted-foreground">
            {agoText(it.row.lastSeenAt, now)}
            {it.row.appVersion ? ` · POS ${it.row.appVersion}` : ''}
          </p>
        </div>
      ),
    },
  ];

  const stats = [
    { label: 'Urgente', value: summary.critical, className: 'text-rose-700', hint: 'No cumple el mínimo o un disco falla' },
    { label: 'Revisar', value: summary.attention, className: 'text-amber-700', hint: 'Va justo o le falta algo' },
    { label: 'Bien', value: summary.ok, className: 'text-emerald-700', hint: 'Sin observaciones' },
    { label: 'Sin reporte', value: summary.noReport, className: 'text-muted-foreground', hint: 'POS anterior a 2.6.0' },
  ];

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-gray-50 dark:from-background dark:to-background">
      <div className="bg-gradient-to-r from-[#3E667D] to-[#0A4B94] text-white">
        <div className="px-4 py-10 sm:px-6 lg:px-8">
          <div className="mb-2 flex items-center gap-3">
            <ComputerDesktopIcon className="h-9 w-9" aria-hidden="true" />
            <h1 className="text-3xl font-bold sm:text-4xl">Equipos del POS</h1>
          </div>
          <p className="max-w-3xl text-white/85">
            La computadora de cada caja: procesador, memoria, disco, periféricos y cómo rinde mientras vende. Cada caja
            manda su reporte cada 3 horas (POS 2.6.0 o posterior).
          </p>
        </div>
      </div>

      <div className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {stats.map((s) => (
            <Card key={s.label}>
              <CardContent className="p-4">
                <p className="text-sm text-muted-foreground">{s.label}</p>
                <p className={cn('text-3xl font-bold tabular-nums', s.className)}>{s.value}</p>
                <p className="text-xs text-muted-foreground">{s.hint}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card>
          <CardContent className="space-y-4 p-4 sm:p-6">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative min-w-[14rem] flex-1">
                <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Sucursal, caja, equipo, procesador o serie…"
                  className="pl-9"
                  aria-label="Buscar equipo"
                />
              </div>
              <SearchableSelect
                options={branchOptions}
                value={branchLabel ? branch : ''}
                onChange={setBranch}
                placeholder="Todas las sucursales"
                allLabel="Todas las sucursales"
                className="w-full sm:w-72"
                aria-label="Filtrar por sucursal"
              />
              <SearchableSelect
                options={LEVEL_OPTIONS}
                value={filter}
                onChange={setFilter}
                placeholder="Todos"
                allLabel="Todos"
                className="w-48"
                aria-label="Filtrar por diagnóstico"
              />
              <Button type="button" variant="outline" onClick={() => void query.refetch()} disabled={query.isFetching}>
                <ArrowPathIcon className={cn('h-4 w-4', query.isFetching && 'animate-spin')} aria-hidden="true" />
                Actualizar
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">
              {branchLabel ? `${branchLabel}: ` : ''}
              {summary.total === 1 ? '1 caja activa' : `${summary.total} cajas activas`} · {summary.withoutCamera} sin cámara ·{' '}
              {summary.withoutSpeakers} sin bocinas. Toca un renglón para ver el detalle del equipo.
            </p>

            {query.isError ? (
              <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
                No se pudieron cargar los equipos. Si el aviso sigue, el servidor todavía no tiene esta función.
              </div>
            ) : (
              <DataTable
                columns={columns}
                data={visible}
                getRowKey={(it) => it.row.id}
                isLoading={query.isLoading}
                minWidthClassName="min-w-[1180px]"
                onRowClick={(it) => setOpenId(it.row.id)}
                rowClassName="cursor-pointer border-b border-border transition-colors hover:bg-muted/50"
                emptyMessage={items.length === 0 ? 'Todavía no hay cajas activas.' : 'Ningún equipo coincide con el filtro.'}
              />
            )}
          </CardContent>
        </Card>
      </div>

      <EquipmentSheet item={open} now={now} onClose={() => setOpenId(null)} />
    </div>
  );
}

// ============================================================================
// DETALLE
// ============================================================================

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold text-foreground">{title}</h3>
      <div className="rounded-lg border border-border">{children}</div>
    </section>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border px-3 py-2 text-sm last:border-b-0">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 text-right text-foreground">{value}</span>
    </div>
  );
}

function deviceList(devices: readonly EquipmentDevice[] | null): React.ReactNode {
  if (devices === null) return <span className="text-muted-foreground">Sin dato</span>;
  if (devices.length === 0) return <span className="text-rose-700">No tiene</span>;
  return (
    <span className="flex flex-col items-end gap-0.5">
      {devices.map((d, i) => (
        <span key={`${d.name}-${i}`}>
          {d.name}
          {!d.ok && <span className="text-amber-700"> · con falla</span>}
        </span>
      ))}
    </span>
  );
}

function EquipmentSheet({ item, now, onClose }: { item: EvaluatedEquipment | null; now: number; onClose: () => void }) {
  const f = item?.facts;
  return (
    <Sheet open={!!item} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-2xl">
        {item && f && (
          <>
            <SheetHeader className="pb-0">
              <SheetTitle>
                {item.row.label || 'Caja sin nombre'} · {[item.row.branchCode, item.row.branchName].filter(Boolean).join(' · ')}
              </SheetTitle>
              <SheetDescription>
                {equipmentName(f)}
                {f.hasReport && f.reportedAt ? ` · reporte ${agoText(f.reportedAt, now)}` : ' · sin reporte del equipo'}
              </SheetDescription>
            </SheetHeader>

            <div className="space-y-5 px-4 pb-6">
              <section className="rounded-lg border border-border p-3">
                <div className="flex items-center gap-2">
                  <Badge variant={LEVEL_BADGE[item.evaluation.level]}>{EQUIPMENT_LEVEL_LABEL[item.evaluation.level]}</Badge>
                  <span className="text-sm text-muted-foreground">
                    {SIGNAL_TEXT[item.signal]} · visto {agoText(item.row.lastSeenAt, now)}
                    {item.row.appVersion ? ` · POS ${item.row.appVersion}` : ''}
                  </span>
                </div>
                {item.evaluation.level === 'no_report' && (
                  <p className="mt-2 text-sm text-muted-foreground">
                    Esta caja todavía no manda el reporte de su equipo: tiene una versión del POS anterior a la 2.6.0. Abajo va lo
                    poco que dejó al activarse.
                  </p>
                )}
                {item.evaluation.findings.length > 0 && (
                  <ul className="mt-2 space-y-1.5 text-sm">
                    {item.evaluation.findings.map((x, i) => (
                      <li key={i} className={cn('flex gap-2', x.level === 'critical' ? 'text-rose-800' : 'text-amber-800')}>
                        <span aria-hidden>•</span>
                        <span>{x.text}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {item.evaluation.notes.length > 0 && (
                  <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                    {item.evaluation.notes.map((n, i) => (
                      <li key={i}>· {n}</li>
                    ))}
                  </ul>
                )}
                {item.evaluation.level === 'ok' && item.evaluation.notes.length === 0 && (
                  <p className="mt-2 text-sm text-muted-foreground">Sin observaciones: el equipo cumple y rinde bien.</p>
                )}
              </section>

              <Section title="Equipo">
                <Row label="Marca y modelo" value={[f.manufacturer, f.model].filter(Boolean).join(' ') || '—'} />
                <Row label="Nombre en la red" value={f.hostname || '—'} />
                <Row label="Número de serie" value={f.serial || '—'} />
                <Row label="Tipo" value={f.kind === 'laptop' ? 'Portátil' : f.kind === 'desktop' ? 'Escritorio' : f.kind ? 'Otro' : '—'} />
                <Row label="Sistema" value={[f.osName, f.osVersion].filter(Boolean).join(' · ') || '—'} />
                <Row
                  label="Encendido sin reiniciar"
                  value={f.uptimeHours === null ? '—' : f.uptimeHours >= 48 ? `${Math.floor(f.uptimeHours / 24)} días` : `${Math.round(f.uptimeHours)} h`}
                />
              </Section>

              <Section title="Procesador y memoria">
                <Row label="Procesador" value={f.cpuName || '—'} />
                <Row
                  label="Núcleos / hilos"
                  value={f.cpuCores !== null || f.cpuLogical !== null ? `${f.cpuCores ?? '—'} / ${f.cpuLogical ?? '—'}` : '—'}
                />
                <Row label="RAM instalada" value={gb(f.ramGb)} />
                <Row
                  label="Módulos"
                  value={
                    f.ramModules.length > 0
                      ? `${f.ramModules.map((m) => `${gb(m.gb)}${m.type ? ` ${m.type}` : ''}${m.mhz ? ` ${m.mhz} MHz` : ''}`).join(' + ')}${f.ramSlots ? ` · ${f.ramSlots} ranuras` : ''}`
                      : '—'
                  }
                />
              </Section>

              <Section title="Almacenamiento">
                {f.disks.length === 0 && f.volumes.length === 0 ? (
                  <Row label="Discos" value="Sin dato" />
                ) : (
                  <>
                    {f.disks.map((d, i) => (
                      <div key={`${d.name}-${i}`} className="border-b border-border px-3 py-2 text-sm last:border-b-0">
                        <div className="flex items-start justify-between gap-4">
                          <span className="text-foreground">{d.name || 'Disco'}</span>
                          <span
                            className={cn(
                              'shrink-0',
                              d.health.toLowerCase() === 'healthy' ? 'text-emerald-700' : d.health ? 'text-rose-700' : 'text-muted-foreground',
                            )}
                          >
                            {diskHealthLabel(d)}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {[d.type || 'Tipo sin dato', d.bus, gb(d.gb), d.temperatureC !== null ? `${d.temperatureC} °C` : ''].filter(Boolean).join(' · ')}
                        </p>
                        <p className="text-xs text-muted-foreground">{diskLifeText(d)}</p>
                      </div>
                    ))}
                    {f.volumes.map((v) => (
                      <Row
                        key={v.drive}
                        label={`Unidad ${v.drive}${v.system ? ' (Windows)' : ''}`}
                        value={`${gb(v.freeGb)} libres de ${gb(v.gb)}`}
                      />
                    ))}
                  </>
                )}
              </Section>

              <Section title="Periféricos">
                <Row label="Cámara" value={deviceList(f.cameras)} />
                <Row label="Bocinas" value={deviceList(f.speakers)} />
                <Row label="Micrófono" value={deviceList(f.microphones)} />
                <Row label="Lector de huella" value={deviceList(f.biometric)} />
                <Row
                  label="Impresoras"
                  value={
                    f.printers === null ? (
                      <span className="text-muted-foreground">Sin dato</span>
                    ) : realPrinters(f).length === 0 ? (
                      <span className="text-rose-700">Ninguna instalada</span>
                    ) : (
                      <span className="flex flex-col items-end gap-0.5">
                        {realPrinters(f).map((p) => (
                          <span key={p.name}>
                            {p.name}
                            {p.isDefault ? ' · predeterminada' : ''}
                            {p.offline && <span className="text-amber-700"> · fuera de línea</span>}
                          </span>
                        ))}
                      </span>
                    )
                  }
                />
                <Row
                  label="Pantalla"
                  value={
                    f.displays.length > 0
                      ? f.displays.map((d) => `${d.width}×${d.height}${d.touch ? ' táctil' : ''}`).join(' + ')
                      : '—'
                  }
                />
                <Row label="Gráficos" value={f.gpu || '—'} />
                <Row label="Red" value={f.network.length > 0 ? f.network.map((n) => [n.name, n.speed].filter(Boolean).join(' · ')).join(' + ') : '—'} />
                {f.hasBattery && <Row label="Batería" value={f.batteryPct === null ? 'Tiene' : `${f.batteryPct} %`} />}
              </Section>

              <Section title="Uso mientras la caja está abierta">
                {f.performance ? (
                  <>
                    <Row label="Procesador" value={`promedio ${f.performance.cpuAvgPct} % · máximo ${f.performance.cpuMaxPct} %`} />
                    <Row label="Memoria" value={`promedio ${f.performance.memAvgPct} % · máximo ${f.performance.memMaxPct} %`} />
                    <Row
                      label="Medido durante"
                      value={
                        f.performance.minutes >= 120
                          ? `${Math.round(f.performance.minutes / 60)} h (${f.performance.samples} lecturas)`
                          : `${f.performance.minutes} min (${f.performance.samples} lecturas)`
                      }
                    />
                  </>
                ) : (
                  <Row label="Uso" value="Sin dato todavía" />
                )}
              </Section>

              <p className="text-xs text-muted-foreground">
                El lector de código de barras se conecta como teclado y Windows no lo distingue: no aparece en la lista.
              </p>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
