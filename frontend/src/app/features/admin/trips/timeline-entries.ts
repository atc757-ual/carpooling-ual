// Un evento de la línea de tiempo del viaje, ya con su nombre y su hora
export interface TimelineEvent {
  id: string;
  type: string;
  label: string;
  time: string;
  occurredAt: string;
}

// Lo que se pinta: un evento, o las posiciones seguidas del conductor en una
// sola fila que se despliega (un viaje de una hora manda cientos)
export type TimelineEntry =
  | { kind: 'event'; event: TimelineEvent }
  | {
      kind: 'positions';
      id: string;
      time: string;
      occurredAt: string;
      summary: string;
      events: readonly TimelineEvent[];
    };

const POSITION_TYPE = 'trip.position_updated';

const CLOCK = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' });

// «Posiciones del conductor · 186 (19:34–20:43)»
export function positionsSummary(events: readonly TimelineEvent[]): string {
  const from = CLOCK.format(new Date(events[0].occurredAt));
  const [last] = events.slice(-1);
  const to = CLOCK.format(new Date(last.occurredAt));
  const range = from === to ? from : `${from}–${to}`;
  return `Posiciones del conductor · ${events.length} (${range})`;
}

// Junta las posiciones que van seguidas; una posición suelta se queda como
// un evento más. El orden no cambia. Pura
export function toTimelineEntries(events: readonly TimelineEvent[]): TimelineEntry[] {
  const entries: TimelineEntry[] = [];
  let run: TimelineEvent[] = [];
  const closeRun = (): void => {
    if (run.length === 1) {
      entries.push({ kind: 'event', event: run[0] });
    } else if (run.length > 1) {
      entries.push({
        kind: 'positions',
        id: run[0].id,
        time: run[0].time,
        occurredAt: run[0].occurredAt,
        summary: positionsSummary(run),
        events: run,
      });
    }
    run = [];
  };
  for (const event of events) {
    if (event.type === POSITION_TYPE) {
      run.push(event);
    } else {
      closeRun();
      entries.push({ kind: 'event', event });
    }
  }
  closeRun();
  return entries;
}
