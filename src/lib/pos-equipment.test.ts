import { describe, expect, it } from 'vitest';
import {
  agoText,
  diskHealthLabel,
  diskLabel,
  diskLifeText,
  equipmentBranchOptions,
  equipmentFacts,
  equipmentName,
  equipmentSignal,
  equipmentSummary,
  evaluateEquipment,
  evaluateRows,
  filterByBranch,
  realPrinters,
  sortEquipment,
  type PosEquipmentRow,
} from './pos-equipment';

const NOW = Date.parse('2026-12-08T22:30:00.000Z');

/** Reporte como lo guarda el API (POS 2.6.0). */
const system = (over: Record<string, unknown> = {}) => ({
  v: 1,
  computer: { hostname: 'CAJA-EJEMPLO-01', manufacturer: 'Marca', model: 'Modelo 3020', serial: 'ABC1234', kind: 'desktop' },
  os: { name: 'Microsoft Windows 10 Pro', version: '10.0.19045', uptimeHours: 26 },
  cpu: { name: 'Intel(R) Core(TM) i5-10400', cores: 6, logical: 12, maxMhz: 2900 },
  memory: { totalGb: 15.8, freeGb: 8, slots: 2, modules: [{ gb: 8, mhz: 2666, type: 'DDR4' }, { gb: 8, mhz: 2666, type: 'DDR4' }] },
  disks: [{ name: 'SSD EJEMPLO', type: 'SSD', bus: 'NVMe', health: 'Healthy', gb: 238, wearPct: null, powerOnHours: null }],
  volumes: [{ drive: 'C:', gb: 237, freeGb: 120, system: true }],
  displays: [{ width: 1920, height: 1080, touch: false, primary: true }],
  gpu: 'Gráficos integrados',
  cameras: [{ name: 'USB2.0 HD UVC WebCam', ok: true }],
  speakers: [{ name: 'Altavoces', ok: true }],
  microphones: [{ name: 'Micrófono', ok: true }],
  biometric: [],
  printers: [
    { name: 'EPSON TM-T20III', port: 'USB001', isDefault: true, offline: false, virtual: false },
    { name: 'Microsoft Print to PDF', port: 'PORTPROMPT:', isDefault: false, offline: false, virtual: true },
  ],
  network: [{ name: 'Realtek GbE', speed: '1 Gbps', medium: '802.3' }],
  battery: null,
  performance: { samples: 120, minutes: 121, cpuAvgPct: 18, cpuMaxPct: 80, memAvgPct: 55, memMaxPct: 70 },
  inventoryError: '',
  ...over,
});

const row = (sys: Record<string, unknown> | null, over: Partial<PosEquipmentRow> = {}): PosEquipmentRow => ({
  id: 'lic-1',
  label: 'Caja 1',
  branchId: 'b1',
  branchName: 'Sucursal de ejemplo',
  branchCode: '901',
  appVersion: '2.6.0',
  lastSeenAt: '2026-12-08T22:29:30.000Z',
  hardwareInfo: sys ? { hostname: 'CAJA-EJEMPLO-01', system: sys, systemReportedAt: '2026-12-08T22:00:00.000Z' } : { hostname: 'CAJA-VIEJA', cpuModel: 'CPU vieja', totalMemoryGb: 3.9, cpuCount: 2 },
  ...over,
});

const evalOf = (sys: Record<string, unknown>) => evaluateEquipment(equipmentFacts(row(sys)));

describe('equipmentFacts', () => {
  it('lee el reporte completo de la caja', () => {
    const f = equipmentFacts(row(system()));
    expect(f.hasReport).toBe(true);
    expect(f.reportedAt).toBe('2026-12-08T22:00:00.000Z');
    expect(equipmentName(f)).toBe('Marca Modelo 3020');
    expect(f.serial).toBe('ABC1234');
    expect(f.cpuName).toBe('Intel(R) Core(TM) i5-10400');
    expect(f.cpuLogical).toBe(12);
    expect(f.ramGb).toBe(15.8);
    expect(f.ramModules).toHaveLength(2);
    expect(f.disks[0]).toMatchObject({ type: 'SSD', bus: 'NVMe', health: 'Healthy', gb: 238 });
    expect(f.cameras).toEqual([{ name: 'USB2.0 HD UVC WebCam', ok: true }]);
    expect(realPrinters(f).map((p) => p.name)).toEqual(['EPSON TM-T20III']);
    expect(f.performance?.cpuAvgPct).toBe(18);
  });

  it('sin reporte (POS anterior a 2.6.0) usa lo de la activación y no inventa periféricos', () => {
    const f = equipmentFacts(row(null));
    expect(f.hasReport).toBe(false);
    expect(f.hostname).toBe('CAJA-VIEJA');
    expect(f.cpuName).toBe('CPU vieja');
    expect(f.ramGb).toBe(3.9);
    expect(f.cpuLogical).toBe(2);
    // Sin dato no es «no tiene».
    expect(f.cameras).toBeNull();
    expect(f.speakers).toBeNull();
    expect(f.printers).toBeNull();
    expect(equipmentName(f)).toBe('CAJA-VIEJA');
  });

  it('con el reporte de cámaras del POS 2.5.3 sí sabe si tiene cámara', () => {
    const con = equipmentFacts({ hardwareInfo: { cameraCount: 1, cameraLabels: ['HD Webcam'] } });
    expect(con.cameras).toEqual([{ name: 'HD Webcam', ok: true }]);
    const sin = equipmentFacts({ hardwareInfo: { cameraCount: 0, cameraLabels: [] } });
    expect(sin.cameras).toEqual([]);
  });

  it('nunca truena con datos rotos o vacíos', () => {
    for (const bad of [null, undefined, {}, { system: 'x' }, { system: { disks: 'no', cameras: [1, null, 'a'], memory: [] } }]) {
      const f = equipmentFacts({ hardwareInfo: bad as never });
      expect(Array.isArray(f.disks)).toBe(true);
      expect(equipmentName(f)).toBe('Equipo sin identificar');
    }
  });
});

describe('evaluateEquipment', () => {
  it('un equipo sano: Bien, sin hallazgos', () => {
    expect(evalOf(system())).toEqual({ level: 'ok', findings: [], notes: [] });
  });

  it('sin reporte no se juzga el equipo: «Sin reporte»', () => {
    expect(evaluateEquipment(equipmentFacts(row(null)))).toEqual({ level: 'no_report', findings: [], notes: [] });
  });

  it('memoria: menos de 4 GB es urgente; 4 GB es revisar; 8 GB está bien', () => {
    const con = (totalGb: number) => evalOf(system({ memory: { totalGb, modules: [] } }));
    expect(con(1.9).level).toBe('critical');
    expect(con(1.9).findings[0].text).toMatch(/Solo 1\.9 GB de RAM/);
    expect(con(3.9).level).toBe('attention');
    expect(con(3.9).findings[0].text).toMatch(/3\.9 GB de RAM: el mínimo/);
    expect(con(7.9).level).toBe('ok');
  });

  it('disco mecánico: revisar (cambiar a SSD); con un SSD además del HDD no se marca', () => {
    const hdd = { name: 'HDD EJEMPLO', type: 'HDD', bus: 'SATA', health: 'Healthy', gb: 466 };
    const ssd = { name: 'SSD EJEMPLO', type: 'SSD', bus: 'SATA', health: 'Healthy', gb: 238 };
    const soloHdd = evalOf(system({ disks: [hdd] }));
    expect(soloHdd.level).toBe('attention');
    expect(soloHdd.findings[0].text).toMatch(/Disco mecánico \(HDD\)/);
    expect(evalOf(system({ disks: [ssd, hdd] })).level).toBe('ok');
    // Un disco USB (respaldo) no cuenta como el disco del equipo.
    expect(evalOf(system({ disks: [ssd, { ...hdd, bus: 'USB' }] })).level).toBe('ok');
  });

  it('salud del disco: advertencia o en riesgo es urgente', () => {
    const disk = (health: string) => evalOf(system({ disks: [{ name: 'SSD X', type: 'SSD', bus: 'SATA', health, gb: 238 }] }));
    expect(disk('Warning').level).toBe('critical');
    expect(disk('Warning').findings[0].text).toMatch(/SSD X: Windows reporta una advertencia/);
    expect(disk('Unhealthy').findings[0].text).toMatch(/EN RIESGO/);
    expect(disk('Healthy').level).toBe('ok');
  });

  it('desgaste del SSD cuando Windows lo entrega: 80 % revisar, 95 % urgente', () => {
    const wear = (wearPct: number) => evalOf(system({ disks: [{ name: 'SSD X', type: 'SSD', bus: 'SATA', health: 'Healthy', gb: 238, wearPct }] }));
    expect(wear(40).level).toBe('ok');
    expect(wear(82).level).toBe('attention');
    expect(wear(96).level).toBe('critical');
  });

  it('espacio en la unidad de Windows: poco es revisar, casi lleno es urgente', () => {
    const free = (gb: number, freeGb: number) => evalOf(system({ volumes: [{ drive: 'C:', gb, freeGb, system: true }, { drive: 'D:', gb: 900, freeGb: 1, system: false }] }));
    expect(free(237, 120).level).toBe('ok');
    expect(free(237, 12).level).toBe('attention');
    expect(free(1000, 60).findings[0].text).toMatch(/Poco espacio en C:: quedan 60 GB \(6 %\)/);
    expect(free(237, 3).level).toBe('critical');
    expect(free(237, 3).findings[0].text).toMatch(/Unidad C: casi llena: quedan 3 GB/);
  });

  it('uso real: memoria o procesador saturados en promedio (con muestras suficientes)', () => {
    const perf = (p: Record<string, number>) => evalOf(system({ performance: { samples: 120, minutes: 121, cpuAvgPct: 18, cpuMaxPct: 80, memAvgPct: 55, memMaxPct: 70, ...p } }));
    expect(perf({ memAvgPct: 91 }).findings[0].text).toMatch(/Memoria casi llena en uso normal: promedio 91 %/);
    expect(perf({ cpuAvgPct: 80 }).findings[0].text).toMatch(/Procesador saturado/);
    // Con pocas muestras (recién abierta) el promedio todavía no cuenta.
    expect(perf({ samples: 3, memAvgPct: 99, cpuAvgPct: 99 }).level).toBe('ok');
    // Un pico no es saturación.
    expect(perf({ cpuMaxPct: 100 }).level).toBe('ok');
  });

  it('procesador de 2 hilos: revisar', () => {
    const r = evalOf(system({ cpu: { name: 'Celeron', cores: 2, logical: 2 } }));
    expect(r.level).toBe('attention');
    expect(r.findings[0].text).toMatch(/Procesador de 2 hilos/);
  });

  it('periféricos y reinicio: avisos que no cambian el nivel', () => {
    const r = evalOf(
      system({
        cameras: [],
        speakers: [],
        printers: [{ name: 'Microsoft Print to PDF', port: 'PORTPROMPT:', virtual: true }],
        os: { name: 'Microsoft Windows 11 Pro', uptimeHours: 20 * 24 + 5 },
      }),
    );
    expect(r.level).toBe('ok');
    expect(r.notes).toEqual([
      'Sin cámara (el Checador la necesita).',
      'Sin bocinas.',
      'Sin impresora instalada.',
      'Lleva 20 días sin reiniciar Windows.',
    ]);
    const falla = evalOf(system({ cameras: [{ name: 'Cam', ok: false }], printers: [{ name: 'EPSON', port: 'USB001', offline: true, virtual: false }] }));
    expect(falla.notes).toEqual(['Tiene cámara, pero Windows la reporta con falla.', 'Su impresora está fuera de línea.']);
  });

  it('varios problemas: manda el más grave y se listan todos', () => {
    const r = evalOf(
      system({
        memory: { totalGb: 3.9, modules: [] },
        disks: [{ name: 'HDD VIEJO', type: 'HDD', bus: 'SATA', health: 'Warning', gb: 466 }],
        volumes: [{ drive: 'C:', gb: 465, freeGb: 9, system: true }],
      }),
    );
    expect(r.level).toBe('critical');
    expect(r.findings.map((f) => f.level)).toEqual(['attention', 'critical', 'attention', 'attention']);
  });
});

describe('señal, textos y resumen', () => {
  it('señal de la caja: en línea, apagada, sin usarse hace días o nunca', () => {
    expect(equipmentSignal({ lastSeenAt: '2026-12-08T22:29:00.000Z' }, NOW)).toBe('online');
    expect(equipmentSignal({ lastSeenAt: '2026-12-08T20:00:00.000Z' }, NOW)).toBe('offline');
    expect(equipmentSignal({ lastSeenAt: '2026-11-20T20:00:00.000Z' }, NOW)).toBe('stale');
    expect(equipmentSignal({ lastSeenAt: null }, NOW)).toBe('never');
    expect(agoText('2026-12-08T22:25:00.000Z', NOW)).toBe('hace 5 min');
    expect(agoText('2026-12-08T19:30:00.000Z', NOW)).toBe('hace 3 h');
    expect(agoText('2026-11-26T22:30:00.000Z', NOW)).toBe('hace 12 días');
    expect(agoText(null, NOW)).toBe('nunca');
  });

  it('discos: etiqueta, salud y vida útil', () => {
    const d = { name: 'SSD', type: 'SSD', bus: 'NVMe', health: 'Healthy', gb: 238, wearPct: null, powerOnHours: null, temperatureC: null };
    expect(diskLabel(d)).toBe('SSD 238 GB NVMe · Sano');
    expect(diskLabel({ ...d, type: 'HDD', bus: 'SATA', gb: 466, health: 'Warning' })).toBe('HDD 466 GB · Advertencia');
    expect(diskHealthLabel({ health: 'Unhealthy' })).toBe('En riesgo');
    expect(diskHealthLabel({ health: '' })).toBe('Salud sin dato');
    expect(diskLifeText({ ...d, wearPct: 12, powerOnHours: 8400 })).toBe('Vida útil restante ≈ 88 % (desgaste 12 %) · 8,400 h encendido');
    expect(diskLifeText(d)).toMatch(/Desgaste exacto no disponible/);
  });

  it('resumen y orden: primero lo urgente, luego por sucursal y caja', () => {
    const items = evaluateRows(
      [
        row(system(), { id: 'a', branchCode: '254', label: 'Caja 2' }),
        row(null, { id: 'b', branchCode: '100', label: 'Caja 1' }),
        row(system({ memory: { totalGb: 3.9, modules: [] }, cameras: [], speakers: [] }), { id: 'c', branchCode: '426', label: 'Caja 1' }),
        row(system({ disks: [{ name: 'D', type: 'SSD', bus: 'SATA', health: 'Unhealthy', gb: 100 }] }), { id: 'd', branchCode: '901', label: 'Caja 1' }),
        row(system(), { id: 'e', branchCode: '102', label: 'Caja 1' }),
      ],
      NOW,
    );
    expect(equipmentSummary(items)).toEqual({ total: 5, ok: 2, attention: 1, critical: 1, noReport: 1, withoutCamera: 1, withoutSpeakers: 1 });
    expect(sortEquipment(items).map((i) => i.row.id)).toEqual(['d', 'c', 'b', 'e', 'a']);
  });
});

describe('filtro por sucursal', () => {
  const items = evaluateRows(
    [
      row(system(), { id: 'a', branchId: 'b254', branchCode: '254', branchName: 'Irapuato de ejemplo', label: 'Caja 2' }),
      row(null, { id: 'b', branchId: 'b101', branchCode: '101', branchName: 'CEDEA de ejemplo', label: 'Caja 1' }),
      row(system({ cameras: [] }), { id: 'c', branchId: 'b101', branchCode: '101', branchName: 'CEDEA de ejemplo', label: 'Caja 2' }),
      row(system(), { id: 'd', branchId: 'b20', branchCode: '20', branchName: 'Otra de ejemplo', label: 'Caja 1' }),
      row(system(), { id: 'e', branchId: 'b254', branchCode: '254', branchName: 'Irapuato de ejemplo', label: 'Caja 1' }),
    ],
    NOW,
  );

  it('las sucursales que tienen cajas, por clave (numérica) y con cuántas cajas', () => {
    expect(equipmentBranchOptions(items)).toEqual([
      { value: 'b20', label: '20 · Otra de ejemplo', hint: '1 caja' },
      { value: 'b101', label: '101 · CEDEA de ejemplo', hint: '2 cajas' },
      { value: 'b254', label: '254 · Irapuato de ejemplo', hint: '2 cajas' },
    ]);
    expect(equipmentBranchOptions([])).toEqual([]);
    // Sin clave o sin nombre no se queda en blanco.
    const odd = evaluateRows([row(system(), { id: 'x', branchId: 'bx', branchCode: null, branchName: null })], NOW);
    expect(equipmentBranchOptions(odd)).toEqual([{ value: 'bx', label: 'Sucursal sin nombre', hint: '1 caja' }]);
  });

  it('deja solo las cajas de la sucursal elegida, y el resumen sale de ellas', () => {
    const only = filterByBranch(items, 'b101');
    expect(only.map((i) => i.row.id).sort()).toEqual(['b', 'c']);
    expect(equipmentSummary(only)).toMatchObject({ total: 2, noReport: 1, withoutCamera: 1 });
  });

  it('sin sucursal elegida, o con una que ya no tiene cajas, se ven todas', () => {
    expect(filterByBranch(items, '')).toHaveLength(5);
    expect(filterByBranch(items, 'ya-no-existe')).toHaveLength(5);
  });
});
