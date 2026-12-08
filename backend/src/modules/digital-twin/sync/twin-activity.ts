import { readString, type TwinEvent } from '../model/twin-event';

// Cuántas acciones recientes se guardan para el esquema del panel
export const ACTIVITY_LIMIT = 20;

// El motivo con que se suelta una plaza por el retraso del conductor (el de
// requests: DRIVER_DELAYED_REASON). Se repite aquí porque el gemelo solo lee
// el payload de los eventos, no el código de otros módulos
const DRIVER_DELAYED_REASON = 'driver_delayed';

// Los gemelos de entidad que cambian con un evento (como los reparte el
// gemelo del sistema)
export type TwinKind = 'trip' | 'vehicle' | 'user';

// Lo que hace la plataforma con lo que le dice el gemelo (ciclo de vuelta)
export type TwinAction = 'delay_notice' | 'seat_released';

export interface TwinActivityEntry {
  at: Date;
  // Null en las acciones, que no son eventos
  sequence: number | null;
  type: string;
  tripId: string | null;
  twins: TwinKind[];
  action: TwinAction | null;
  // A cuántos pasajeros se avisó (solo en delay_notice)
  count: number | null;
}

export interface TwinActivitySummary {
  startedAt: Date;
  delayNotices: number;
  seatsReleased: number;
  recent: TwinActivityEntry[];
}

// Lo que ha hecho el gemelo vivo desde que arrancó el servidor, para verlo en
// el panel (esquema del gemelo): las últimas ACTIVITY_LIMIT acciones y los
// contadores del ciclo de vuelta. Solo en memoria: al reiniciar empieza de
// cero (para la historia completa está la tabla events)
export class TwinActivity {
  private readonly entries: TwinActivityEntry[] = [];
  private delayNotices = 0;
  private seatsReleased = 0;

  constructor(private readonly startedAt = new Date()) {}

  recordEvent(event: TwinEvent, at = new Date()): void {
    const isSeatReleased =
      event.type === 'request.cancelled' &&
      readString(event.payload, 'rejectionReason') === DRIVER_DELAYED_REASON;
    if (isSeatReleased) {
      this.seatsReleased += 1;
    }
    this.push({
      at,
      sequence: event.sequence,
      type: event.type,
      tripId: tripIdOf(event),
      twins: twinsOf(event.type),
      action: isSeatReleased ? 'seat_released' : null,
      count: null,
    });
  }

  recordDelayNotices(tripId: string, count: number, at = new Date()): void {
    if (count <= 0) {
      return;
    }
    this.delayNotices += count;
    this.push({
      at,
      sequence: null,
      type: 'trip_delayed',
      tripId,
      twins: ['trip'],
      action: 'delay_notice',
      count,
    });
  }

  summary(): TwinActivitySummary {
    return {
      startedAt: this.startedAt,
      delayNotices: this.delayNotices,
      seatsReleased: this.seatsReleased,
      // La más reciente primero
      recent: [...this.entries].reverse(),
    };
  }

  private push(entry: TwinActivityEntry): void {
    this.entries.push(entry);
    if (this.entries.length > ACTIVITY_LIMIT) {
      this.entries.shift();
    }
  }
}

export function twinsOf(type: string): TwinKind[] {
  if (type.startsWith('user.')) {
    return ['user'];
  }
  if (type.startsWith('trip.')) {
    return ['trip', 'vehicle'];
  }
  return ['trip'];
}

function tripIdOf(event: TwinEvent): string | null {
  if (event.type.startsWith('trip.')) {
    return event.sourceEntityId;
  }
  return readString(event.payload, 'tripId');
}
