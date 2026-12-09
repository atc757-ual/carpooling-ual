import { TwinActivityEntry, TwinKind } from '../../../../core/models/digital-twin.model';
import { eventTypeLabel } from '../event-labels';

const TIME_FORMAT = new Intl.DateTimeFormat('es-ES', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  timeZone: 'Europe/Madrid',
});
const HOUR_FORMAT = new Intl.DateTimeFormat('es-ES', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Madrid',
});

const TWIN_LABELS: Record<TwinKind, string> = {
  trip: 'viaje',
  vehicle: 'vehículo',
  user: 'usuario',
};

// El objetivo de RNF-07: del evento al gemelo en 1 s o menos (p95)
export const LAG_TARGET_MS = 1000;

export interface ActivityLine {
  key: string;
  time: string;
  title: string;
  detail: string;
  // Las acciones del ciclo de vuelta se destacan
  isAction: boolean;
  tripId: string | null;
}

// Una línea de la actividad reciente: qué llegó y qué hizo el gemelo con ello
export function activityLine(entry: TwinActivityEntry, index: number): ActivityLine {
  const trip = entry.tripId ? ` ${shortId(entry.tripId)}` : '';
  return {
    key: `${entry.sequence ?? 'a'}-${entry.at}-${index}`,
    time: TIME_FORMAT.format(new Date(entry.at)),
    title: activityTitle(entry),
    detail: activityDetail(entry, trip),
    isAction: entry.action !== null,
    tripId: entry.tripId,
  };
}

function activityTitle(entry: TwinActivityEntry): string {
  if (entry.action === 'delay_notice') {
    return 'Aviso de retraso';
  }
  return eventTypeLabel(entry.type);
}

function activityDetail(entry: TwinActivityEntry, trip: string): string {
  if (entry.action === 'delay_notice') {
    const count = entry.count ?? 0;
    const passengers = count === 1 ? '1 pasajero' : `${count} pasajeros`;
    return `Viaje${trip}: avisado ${passengers}`;
  }
  if (entry.action === 'seat_released') {
    return `Viaje${trip}: un pasajero suelta su plaza por el retraso`;
  }
  const twins = entry.twins.map((kind) => TWIN_LABELS[kind]).join(' y ');
  return `Nº ${entry.sequence ?? '—'} · gemelo de ${twins}${trip}`;
}

// Los 8 primeros caracteres del identificador, para citarlo
export function shortId(id: string): string {
  return id.slice(0, 8);
}

export function formatHour(iso: string): string {
  return HOUR_FORMAT.format(new Date(iso));
}

export interface LagChart {
  points: string;
  // Dónde cae la línea del objetivo (1 s)
  targetY: number;
}

// La gráfica del retraso: las muestras de izquierda a derecha y, en vertical,
// de 0 al mayor entre el objetivo y la peor muestra (con un poco de aire)
export function lagChart(samples: readonly number[], width: number, height: number): LagChart {
  const top = Math.max(LAG_TARGET_MS, ...samples) * 1.1;
  const y = (ms: number): number => Math.round((height - (ms / top) * height) * 10) / 10;
  const step = samples.length > 1 ? width / (samples.length - 1) : 0;
  const points = samples
    .map((ms, index) => `${Math.round(index * step * 10) / 10},${y(ms)}`)
    .join(' ');
  return { points, targetY: y(LAG_TARGET_MS) };
}

export type PickupTone = 'success' | 'warning' | 'danger';

// A tiempo (llega antes o a la hora), tarde pero sin avisar (hasta el umbral)
// o por encima del umbral (el gemelo avisa al pasajero)
export function pickupTone(delayMin: number, thresholdMin: number): PickupTone {
  if (delayMin <= 0) {
    return 'success';
  }
  return delayMin > thresholdMin ? 'danger' : 'warning';
}

// La franja de una recogida va de 15 min antes a 30 min después de la hora
// prevista: dónde cae un retraso, en % del ancho
export const PICKUP_SCALE = { fromMin: -15, toMin: 30 } as const;

export function pickupOffsetPercent(delayMin: number): number {
  const { fromMin, toMin } = PICKUP_SCALE;
  const clamped = Math.min(toMin, Math.max(fromMin, delayMin));
  return ((clamped - fromMin) / (toMin - fromMin)) * 100;
}

export function delayText(delayMin: number): string {
  if (delayMin === 0) {
    return 'a la hora';
  }
  return delayMin > 0 ? `${delayMin} min tarde` : `${-delayMin} min antes`;
}
