// Zona horaria de un horario de RRHH (mig 227): catálogo con nombres en claro y ayudas
// puras para leer una checada en esa zona.
//
// Un horario puede decir en qué zona están sus horas ("Ensenada 9:00 a 18:00" son las
// 9:00 de Baja California). Sin zona, el horario se mide con la hora de la sucursal donde
// se checa. La lista es la misma del API (hr.logic.ts → SCHEDULE_TIMEZONES) y del CHECK
// de la base: agregar una zona pide los tres.

export interface ScheduleTimezoneOption {
  /** Nombre IANA, lo que se guarda. */
  zone: string;
  /** Cómo se lee en el selector. */
  label: string;
  /** Para frases: "Horas en hora del Noroeste". */
  short: string;
}

export const SCHEDULE_TIMEZONES: ScheduleTimezoneOption[] = [
  { zone: 'America/Mexico_City', label: 'Centro de México (CDMX, Guadalajara, Monterrey)', short: 'hora del Centro' },
  { zone: 'America/Tijuana', label: 'Noroeste (Tijuana, Ensenada, Mexicali)', short: 'hora del Noroeste' },
  { zone: 'America/Mazatlan', label: 'Pacífico (Culiacán, Mazatlán, La Paz, Tepic)', short: 'hora del Pacífico' },
  { zone: 'America/Hermosillo', label: 'Sonora (Hermosillo)', short: 'hora de Sonora' },
  { zone: 'America/Cancun', label: 'Sureste (Cancún, Quintana Roo)', short: 'hora del Sureste' },
  { zone: 'America/Bogota', label: 'Colombia (Bogotá)', short: 'hora de Colombia' },
  { zone: 'America/Guatemala', label: 'Guatemala', short: 'hora de Guatemala' },
  { zone: 'America/Chicago', label: 'Estados Unidos, Centro (Dallas, Tulsa)', short: 'hora del Centro de EUA' },
  { zone: 'America/Denver', label: 'Estados Unidos, Montaña (Colorado)', short: 'hora de la Montaña de EUA' },
  { zone: 'America/Los_Angeles', label: 'Estados Unidos, Pacífico (California, Las Vegas)', short: 'hora del Pacífico de EUA' },
  { zone: 'America/New_York', label: 'Estados Unidos, Este (Nueva York, Carolina del Norte)', short: 'hora del Este de EUA' },
];

/** Cómo se llama la opción "sin zona" en pantalla. */
export const NO_SCHEDULE_TIMEZONE_LABEL = 'La de la sucursal donde se checa';

/** Nombre en claro de una zona; la propia zona si no está en el catálogo; '' sin zona. */
export function scheduleTimezoneLabel(zone: string | null | undefined): string {
  if (!zone) return '';
  return SCHEDULE_TIMEZONES.find((z) => z.zone === zone)?.label ?? zone;
}

/** "hora del Noroeste"; '' sin zona. */
export function scheduleTimezoneShort(zone: string | null | undefined): string {
  if (!zone) return '';
  return SCHEDULE_TIMEZONES.find((z) => z.zone === zone)?.short ?? `hora de ${zone}`;
}

function partsInZone(iso: string, zone: string): Record<string, string> | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date);
    return Object.fromEntries(parts.map((p) => [p.type, p.value]));
  } catch {
    // Zona que el navegador no conoce: quien llama usa su respaldo.
    return null;
  }
}

/** 'HH:MM' de un instante en una zona; '' si no se puede calcular. */
export function timeInZone(iso: string, zone: string): string {
  const p = partsInZone(iso, zone);
  return p ? `${p.hour}:${p.minute}` : '';
}

/** 'YYYY-MM-DD' de un instante en una zona; '' si no se puede calcular. */
export function dateInZone(iso: string, zone: string): string {
  const p = partsInZone(iso, zone);
  return p ? `${p.year}-${p.month}-${p.day}` : '';
}
