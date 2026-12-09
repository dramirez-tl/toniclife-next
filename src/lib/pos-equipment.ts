// pos-equipment.ts — Equipos del POS (lógica PURA de Admin › Sistemas › Equipos del POS).
//
// Sistemas (Diego, 8-dic-2026): «ver el rendimiento de la computadora donde está
// instalado el punto de venta, para saber si está bien o cambiarla… los periféricos y su
// estatus (quiénes tienen bocinas, quiénes cámara), el almacenamiento, tipo de disco duro,
// vida útil, RAM, procesador, todo».
//
// Cada caja (POS 2.6.0 o posterior) manda el reporte de su computadora y el API lo guarda
// en `hardwareInfo.system` (GET /pos-licenses/equipment). Aquí se LEE con cuidado (viene
// de un JSON guardado: cualquier campo puede faltar) y se EVALÚA con reglas explícitas:
//
//   ok         nada que hacer
//   attention  revisar: va justo o le falta algo (4 GB de RAM, disco mecánico, poco espacio…)
//   critical   urgente: no cumple el mínimo o un disco está fallando
//   no_report  la caja todavía no manda reporte (POS anterior a 2.6.0)
//
// Lo que Windows no entrega sin permisos de administrador (desgaste exacto del SSD, horas
// de uso) puede venir vacío: entonces del disco se muestra su estado de salud.

// ============================================================================
// LO QUE ENTREGA EL API
// ============================================================================

export interface PosEquipmentRow {
  id: string;
  label?: string | null;
  branchId: string;
  branchName?: string | null;
  branchCode?: string | null;
  appVersion?: string | null;
  lastSeenAt?: string | null;
  activatedAt?: string | null;
  /** Datos de la activación, reporte de cámaras y, desde el POS 2.6.0, `system`. */
  hardwareInfo?: Record<string, unknown> | null;
}

// ============================================================================
// LECTURA DEL REPORTE (tolerante)
// ============================================================================

type Dict = Record<string, unknown>;

const isDict = (v: unknown): v is Dict => !!v && typeof v === 'object' && !Array.isArray(v);
const dict = (v: unknown): Dict => (isDict(v) ? v : {});
const dicts = (v: unknown): Dict[] => (Array.isArray(v) ? v.filter(isDict) : []);
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export interface EquipmentDevice {
  name: string;
  ok: boolean;
}

export interface EquipmentDisk {
  name: string;
  /** 'SSD' | 'HDD' | '' */
  type: string;
  bus: string;
  /** 'Healthy' | 'Warning' | 'Unhealthy' | '' */
  health: string;
  gb: number | null;
  wearPct: number | null;
  powerOnHours: number | null;
  temperatureC: number | null;
}

export interface EquipmentVolume {
  drive: string;
  gb: number | null;
  freeGb: number | null;
  system: boolean;
}

export interface EquipmentPrinter {
  name: string;
  port: string;
  isDefault: boolean;
  offline: boolean;
  virtual: boolean;
}

export interface EquipmentFacts {
  /** La caja ya mandó el reporte completo (POS 2.6.0+). */
  hasReport: boolean;
  reportedAt: string | null;
  hostname: string;
  manufacturer: string;
  model: string;
  serial: string;
  /** desktop | laptop | other | '' */
  kind: string;
  osName: string;
  osVersion: string;
  uptimeHours: number | null;
  cpuName: string;
  cpuCores: number | null;
  cpuLogical: number | null;
  ramGb: number | null;
  ramSlots: number | null;
  ramModules: Array<{ gb: number | null; mhz: number | null; type: string }>;
  disks: EquipmentDisk[];
  volumes: EquipmentVolume[];
  displays: Array<{ width: number; height: number; touch: boolean; primary: boolean }>;
  gpu: string;
  /** null = sin dato (la caja no lo ha reportado); [] = no tiene. */
  cameras: EquipmentDevice[] | null;
  speakers: EquipmentDevice[] | null;
  microphones: EquipmentDevice[] | null;
  biometric: EquipmentDevice[] | null;
  printers: EquipmentPrinter[] | null;
  network: Array<{ name: string; speed: string; medium: string }>;
  batteryPct: number | null;
  hasBattery: boolean;
  performance: {
    samples: number;
    minutes: number;
    cpuAvgPct: number;
    cpuMaxPct: number;
    memAvgPct: number;
    memMaxPct: number;
  } | null;
  inventoryError: string;
}

const devices = (v: unknown): EquipmentDevice[] =>
  dicts(v)
    .map((d) => ({ name: str(d.name), ok: d.ok !== false }))
    .filter((d) => d.name !== '');

/**
 * Lo que se sabe del equipo de una caja. Con reporte completo sale de `system`; sin él,
 * de lo que dejó la activación (hostname, procesador, RAM) y del reporte de cámaras.
 */
export function equipmentFacts(row: Pick<PosEquipmentRow, 'hardwareInfo'>): EquipmentFacts {
  const info = dict(row.hardwareInfo);
  const system = isDict(info.system) ? info.system : null;
  const s = dict(system);
  const computer = dict(s.computer);
  const os = dict(s.os);
  const cpu = dict(s.cpu);
  const memory = dict(s.memory);
  const perf = isDict(s.performance) ? s.performance : null;
  const battery = isDict(s.battery) ? s.battery : null;

  // Cámaras: del reporte completo; si no, del reporte de cámaras del POS 2.5.3.
  let cameras: EquipmentDevice[] | null = system ? devices(s.cameras) : null;
  if (!system && num(info.cameraCount) !== null) {
    const labels = Array.isArray(info.cameraLabels) ? info.cameraLabels.map(str).filter(Boolean) : [];
    const count = Math.max(num(info.cameraCount) ?? 0, labels.length);
    cameras = Array.from({ length: count }, (_, i) => ({ name: labels[i] || 'Cámara', ok: true }));
  }

  return {
    hasReport: system !== null,
    reportedAt: str(info.systemReportedAt) || null,
    hostname: str(computer.hostname) || str(info.hostname),
    manufacturer: str(computer.manufacturer),
    model: str(computer.model),
    serial: str(computer.serial),
    kind: str(computer.kind),
    osName: str(os.name) || [str(info.osPlatform), str(info.osRelease)].filter(Boolean).join(' '),
    osVersion: str(os.version) || str(info.osRelease),
    uptimeHours: num(os.uptimeHours),
    cpuName: str(cpu.name) || str(info.cpuModel),
    cpuCores: num(cpu.cores),
    cpuLogical: num(cpu.logical) ?? num(info.cpuCount),
    ramGb: num(memory.totalGb) ?? num(info.totalMemoryGb),
    ramSlots: num(memory.slots),
    ramModules: dicts(memory.modules).map((m) => ({ gb: num(m.gb), mhz: num(m.mhz), type: str(m.type) })),
    disks: dicts(s.disks).map((d) => ({
      name: str(d.name),
      type: str(d.type).toUpperCase(),
      bus: str(d.bus),
      health: str(d.health),
      gb: num(d.gb),
      wearPct: num(d.wearPct),
      powerOnHours: num(d.powerOnHours),
      temperatureC: num(d.temperatureC),
    })),
    volumes: dicts(s.volumes).map((v) => ({
      drive: str(v.drive),
      gb: num(v.gb),
      freeGb: num(v.freeGb),
      system: v.system === true,
    })),
    displays: dicts(s.displays).map((d) => ({
      width: num(d.width) ?? 0,
      height: num(d.height) ?? 0,
      touch: d.touch === true,
      primary: d.primary === true,
    })),
    gpu: str(s.gpu),
    cameras,
    speakers: system ? devices(s.speakers) : null,
    microphones: system ? devices(s.microphones) : null,
    biometric: system ? devices(s.biometric) : null,
    printers: system
      ? dicts(s.printers)
          .map((p) => ({
            name: str(p.name),
            port: str(p.port),
            isDefault: p.isDefault === true,
            offline: p.offline === true,
            virtual: p.virtual === true,
          }))
          .filter((p) => p.name !== '')
      : null,
    network: dicts(s.network).map((n) => ({ name: str(n.name), speed: str(n.speed), medium: str(n.medium) })),
    batteryPct: battery ? num(battery.chargePct) : null,
    hasBattery: battery !== null,
    performance: perf
      ? {
          samples: num(perf.samples) ?? 0,
          minutes: num(perf.minutes) ?? 0,
          cpuAvgPct: num(perf.cpuAvgPct) ?? 0,
          cpuMaxPct: num(perf.cpuMaxPct) ?? 0,
          memAvgPct: num(perf.memAvgPct) ?? 0,
          memMaxPct: num(perf.memMaxPct) ?? 0,
        }
      : null,
    inventoryError: str(s.inventoryError),
  };
}

// ============================================================================
// EVALUACIÓN
// ============================================================================

export type EquipmentLevel = 'ok' | 'attention' | 'critical' | 'no_report';

export const EQUIPMENT_LEVEL_LABEL: Record<EquipmentLevel, string> = {
  ok: 'Bien',
  attention: 'Revisar',
  critical: 'Urgente',
  no_report: 'Sin reporte',
};

/** Umbrales (un solo lugar para ajustarlos). */
export const EQUIPMENT_RULES = {
  /** El POS pide 4 GB como mínimo; con 4 va justo. */
  ramMinGb: 3.5,
  ramComfortGb: 7.5,
  /** Uso promedio mientras la caja está abierta. */
  memAvgHighPct: 85,
  cpuAvgHighPct: 75,
  /** Con menos muestras el promedio todavía no dice nada. */
  minSamples: 10,
  /** Espacio libre en la unidad de Windows. */
  freeLowGb: 15,
  freeCriticalGb: 5,
  freeLowPct: 10,
  /** Desgaste del SSD (cuando Windows lo entrega). */
  wearHighPct: 80,
  wearCriticalPct: 95,
  /** Hilos del procesador. */
  cpuMinLogical: 2,
} as const;

export interface EquipmentFinding {
  level: 'attention' | 'critical';
  /** Qué pasa y qué conviene hacer, en una línea. */
  text: string;
}

export interface EquipmentEvaluation {
  level: EquipmentLevel;
  findings: EquipmentFinding[];
  /** Avisos que no cambian el nivel (sin cámara, sin bocinas, lleva días sin reiniciar…). */
  notes: string[];
}

const fmt1 = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const isInternal = (d: EquipmentDisk): boolean => d.bus.toUpperCase() !== 'USB';

/** Impresoras de verdad (no PDF, OneNote, fax…). */
export function realPrinters(facts: Pick<EquipmentFacts, 'printers'>): EquipmentPrinter[] {
  return (facts.printers ?? []).filter((p) => !p.virtual);
}

/**
 * Diagnóstico del equipo. Sin reporte completo no se evalúa: `no_report` (eso es «la caja
 * aún no lo manda», no «el equipo está mal»).
 */
export function evaluateEquipment(facts: EquipmentFacts): EquipmentEvaluation {
  if (!facts.hasReport) {
    return { level: 'no_report', findings: [], notes: [] };
  }
  const R = EQUIPMENT_RULES;
  const findings: EquipmentFinding[] = [];
  const notes: string[] = [];
  const add = (level: EquipmentFinding['level'], text: string) => findings.push({ level, text });

  // --- Memoria ---
  if (facts.ramGb !== null) {
    if (facts.ramGb < R.ramMinGb) {
      add('critical', `Solo ${fmt1(facts.ramGb)} GB de RAM: menos del mínimo del POS (4 GB). Ampliar la memoria o cambiar el equipo.`);
    } else if (facts.ramGb < R.ramComfortGb) {
      add('attention', `${fmt1(facts.ramGb)} GB de RAM: el mínimo; va justo con Windows y el POS abiertos. Conviene subir a 8 GB.`);
    }
  }
  const perf = facts.performance;
  if (perf && perf.samples >= R.minSamples) {
    if (perf.memAvgPct >= R.memAvgHighPct) {
      add('attention', `Memoria casi llena en uso normal: promedio ${fmt1(perf.memAvgPct)} % (máximo ${fmt1(perf.memMaxPct)} %).`);
    }
    if (perf.cpuAvgPct >= R.cpuAvgHighPct) {
      add('attention', `Procesador saturado en uso normal: promedio ${fmt1(perf.cpuAvgPct)} % (máximo ${fmt1(perf.cpuMaxPct)} %).`);
    }
  }

  // --- Procesador ---
  if (facts.cpuLogical !== null && facts.cpuLogical <= R.cpuMinLogical) {
    add('attention', `Procesador de ${facts.cpuLogical} hilo${facts.cpuLogical === 1 ? '' : 's'}: se queda corto con varias tareas a la vez.`);
  }

  // --- Discos ---
  const internal = facts.disks.filter(isInternal);
  for (const d of internal) {
    const name = d.name || 'Disco';
    const health = d.health.toLowerCase();
    if (health === 'unhealthy') {
      add('critical', `${name}: Windows lo reporta EN RIESGO de falla. Respaldar y cambiar el disco.`);
    } else if (health === 'warning') {
      add('critical', `${name}: Windows reporta una advertencia de salud. Respaldar y programar el cambio del disco.`);
    }
    if (d.wearPct !== null) {
      if (d.wearPct >= R.wearCriticalPct) {
        add('critical', `${name}: desgaste del ${fmt1(d.wearPct)} %: al final de su vida útil. Cambiar el disco.`);
      } else if (d.wearPct >= R.wearHighPct) {
        add('attention', `${name}: desgaste del ${fmt1(d.wearPct)} %: le queda poca vida útil.`);
      }
    }
  }
  if (internal.length > 0 && internal.every((d) => d.type === 'HDD')) {
    add('attention', 'Disco mecánico (HDD): Windows y el POS arrancan y responden lento. Cambiarlo por un SSD es la mejora más barata.');
  }
  const sys = facts.volumes.find((v) => v.system) ?? facts.volumes[0];
  if (sys && sys.freeGb !== null) {
    const pctFree = sys.gb && sys.gb > 0 ? (sys.freeGb / sys.gb) * 100 : null;
    if (sys.freeGb < R.freeCriticalGb) {
      add('critical', `Unidad ${sys.drive || 'del sistema'} casi llena: quedan ${fmt1(sys.freeGb)} GB. Liberar espacio ya.`);
    } else if (sys.freeGb < R.freeLowGb || (pctFree !== null && pctFree < R.freeLowPct)) {
      add('attention', `Poco espacio en ${sys.drive || 'la unidad del sistema'}: quedan ${fmt1(sys.freeGb)} GB${pctFree !== null ? ` (${fmt1(Math.round(pctFree))} %)` : ''}.`);
    }
  }

  // --- Avisos que no cambian el nivel ---
  if (facts.cameras !== null) {
    if (facts.cameras.length === 0) notes.push('Sin cámara (el Checador la necesita).');
    else if (facts.cameras.every((c) => !c.ok)) notes.push('Tiene cámara, pero Windows la reporta con falla.');
  }
  if (facts.speakers !== null && facts.speakers.length === 0) notes.push('Sin bocinas.');
  if (facts.printers !== null) {
    const real = realPrinters(facts);
    if (real.length === 0) notes.push('Sin impresora instalada.');
    else if (real.every((p) => p.offline)) notes.push('Su impresora está fuera de línea.');
  }
  if (facts.uptimeHours !== null && facts.uptimeHours >= 14 * 24) {
    notes.push(`Lleva ${Math.floor(facts.uptimeHours / 24)} días sin reiniciar Windows.`);
  }
  if (/^microsoft windows (7|8)/i.test(facts.osName)) {
    add('critical', `${facts.osName}: el POS necesita Windows 10 o posterior.`);
  }
  if (facts.inventoryError) {
    notes.push('La caja no pudo leer el inventario completo de Windows; se muestra lo que sí reportó.');
  }

  const level: EquipmentLevel = findings.some((f) => f.level === 'critical')
    ? 'critical'
    : findings.length > 0
      ? 'attention'
      : 'ok';
  return { level, findings, notes };
}

// ============================================================================
// SEÑAL, TEXTOS Y RESUMEN
// ============================================================================

const toTime = (value: string | Date | null | undefined): number | null => {
  if (!value) return null;
  const t = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(t) ? t : null;
};

/** Sin hablar con el servidor en este tiempo = equipo apagado o caja cerrada. */
export const EQUIPMENT_OFFLINE_AFTER_MS = 3 * 60_000;
/** Sin señal en este tiempo = probablemente ya no se usa. */
export const EQUIPMENT_STALE_AFTER_MS = 7 * 24 * 60 * 60_000;

export type EquipmentSignal = 'online' | 'offline' | 'stale' | 'never';

export function equipmentSignal(row: Pick<PosEquipmentRow, 'lastSeenAt'>, now: number = Date.now()): EquipmentSignal {
  const seen = toTime(row.lastSeenAt);
  if (seen === null) return 'never';
  const age = now - seen;
  if (age <= EQUIPMENT_OFFLINE_AFTER_MS) return 'online';
  return age >= EQUIPMENT_STALE_AFTER_MS ? 'stale' : 'offline';
}

/** «hace 5 min», «hace 3 h», «hace 12 días». */
export function agoText(value: string | Date | null | undefined, now: number = Date.now()): string {
  const t = toTime(value);
  if (t === null) return 'nunca';
  const min = Math.max(0, Math.floor((now - t) / 60_000));
  if (min < 1) return 'hace un momento';
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `hace ${h} h`;
  return `hace ${Math.floor(h / 24)} días`;
}

/** «Marca Modelo» o el nombre del equipo en la red. */
export function equipmentName(facts: Pick<EquipmentFacts, 'manufacturer' | 'model' | 'hostname'>): string {
  const brand = [facts.manufacturer, facts.model].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  return brand || facts.hostname || 'Equipo sin identificar';
}

/** «SSD 238 GB · Sano», «HDD 466 GB · Advertencia». */
export function diskLabel(d: EquipmentDisk): string {
  const parts = [d.type || 'Disco', d.gb !== null ? `${fmt1(d.gb)} GB` : '', d.bus && d.bus.toUpperCase() !== 'SATA' ? d.bus : ''].filter(Boolean);
  return `${parts.join(' ')} · ${diskHealthLabel(d)}`;
}

export function diskHealthLabel(d: Pick<EquipmentDisk, 'health'>): string {
  switch (d.health.toLowerCase()) {
    case 'healthy':
      return 'Sano';
    case 'warning':
      return 'Advertencia';
    case 'unhealthy':
      return 'En riesgo';
    default:
      return 'Salud sin dato';
  }
}

/**
 * Vida útil del disco en palabras: con el desgaste del SSD cuando Windows lo entrega; si
 * no, lo dice (la caja no corre como administrador y Windows se guarda ese contador).
 */
export function diskLifeText(d: EquipmentDisk): string {
  if (d.wearPct !== null) {
    const left = Math.max(0, 100 - d.wearPct);
    return `Vida útil restante ≈ ${fmt1(left)} % (desgaste ${fmt1(d.wearPct)} %)${d.powerOnHours !== null ? ` · ${Math.round(d.powerOnHours).toLocaleString('es-MX')} h encendido` : ''}`;
  }
  return 'Desgaste exacto no disponible (Windows solo lo entrega a un administrador); guía: su estado de salud.';
}

export interface EquipmentSummary {
  total: number;
  ok: number;
  attention: number;
  critical: number;
  noReport: number;
  withoutCamera: number;
  withoutSpeakers: number;
}

export interface EvaluatedEquipment {
  row: PosEquipmentRow;
  facts: EquipmentFacts;
  evaluation: EquipmentEvaluation;
  signal: EquipmentSignal;
}

export function evaluateRows(rows: readonly PosEquipmentRow[], now: number = Date.now()): EvaluatedEquipment[] {
  return rows.map((row) => {
    const facts = equipmentFacts(row);
    return { row, facts, evaluation: evaluateEquipment(facts), signal: equipmentSignal(row, now) };
  });
}

export function equipmentSummary(items: readonly EvaluatedEquipment[]): EquipmentSummary {
  const s: EquipmentSummary = { total: items.length, ok: 0, attention: 0, critical: 0, noReport: 0, withoutCamera: 0, withoutSpeakers: 0 };
  for (const it of items) {
    if (it.evaluation.level === 'ok') s.ok += 1;
    else if (it.evaluation.level === 'attention') s.attention += 1;
    else if (it.evaluation.level === 'critical') s.critical += 1;
    else s.noReport += 1;
    if (it.facts.cameras !== null && it.facts.cameras.length === 0) s.withoutCamera += 1;
    if (it.facts.speakers !== null && it.facts.speakers.length === 0) s.withoutSpeakers += 1;
  }
  return s;
}

// ============================================================================
// FILTRO POR SUCURSAL (Sistemas, 9-dic-2026: «un select para filtrar por sucursal»)
// ============================================================================

export interface EquipmentBranchOption {
  value: string;
  /** «101 · CEDEA Morelia TL» */
  label: string;
  /** «2 cajas» */
  hint: string;
}

/** Las sucursales que tienen cajas, por clave, con cuántas cajas tiene cada una. */
export function equipmentBranchOptions(items: readonly EvaluatedEquipment[]): EquipmentBranchOption[] {
  const byBranch = new Map<string, { code: string; name: string; count: number }>();
  for (const it of items) {
    const id = it.row.branchId;
    if (!id) continue;
    const entry = byBranch.get(id) ?? { code: '', name: '', count: 0 };
    entry.code ||= (it.row.branchCode ?? '').trim();
    entry.name ||= (it.row.branchName ?? '').trim();
    entry.count += 1;
    byBranch.set(id, entry);
  }
  return [...byBranch.entries()]
    .sort(
      ([, a], [, b]) =>
        a.code.localeCompare(b.code, 'es', { numeric: true }) || a.name.localeCompare(b.name, 'es'),
    )
    .map(([value, b]) => ({
      value,
      label: [b.code, b.name].filter(Boolean).join(' · ') || 'Sucursal sin nombre',
      hint: b.count === 1 ? '1 caja' : `${b.count} cajas`,
    }));
}

/** Las cajas de esa sucursal. Sin sucursal elegida (o una que ya no tiene cajas) = todas. */
export function filterByBranch(items: readonly EvaluatedEquipment[], branchId: string): EvaluatedEquipment[] {
  if (!branchId || !items.some((it) => it.row.branchId === branchId)) return [...items];
  return items.filter((it) => it.row.branchId === branchId);
}

const LEVEL_ORDER: Record<EquipmentLevel, number> = { critical: 0, attention: 1, no_report: 2, ok: 3 };

/** Primero lo urgente; dentro de cada nivel, por sucursal y caja. */
export function sortEquipment(items: readonly EvaluatedEquipment[]): EvaluatedEquipment[] {
  return [...items].sort(
    (a, b) =>
      LEVEL_ORDER[a.evaluation.level] - LEVEL_ORDER[b.evaluation.level] ||
      (a.row.branchCode ?? '').localeCompare(b.row.branchCode ?? '', 'es', { numeric: true }) ||
      (a.row.label ?? '').localeCompare(b.row.label ?? '', 'es', { numeric: true }),
  );
}
