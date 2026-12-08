import { Component, computed, input } from '@angular/core';
import { DigitalTwinState, TwinKind } from '../../../../../core/models/digital-twin.model';

// Qué tramo del bucle se ilumina: la ida (un evento llega al gemelo) o la
// vuelta (la plataforma actúa con lo que estima)
export type LoopPulse = 'event' | 'action' | null;

// El bucle del gemelo (Kritzinger): la plataforma manda sus eventos, la
// sincronización los aplica en orden al gemelo del sistema y a sus gemelos de
// entidad, y lo que estima el gemelo vuelve a la plataforma (avisos de
// retraso, plazas soltadas y los candidatos de Buscar). Las cifras son texto:
// las flechas solo dibujan el camino
@Component({
  selector: 'app-twin-loop',
  templateUrl: './twin-loop.html',
  styleUrl: './twin-loop.scss',
})
export class TwinLoop {
  readonly state = input.required<DigitalTwinState>();
  readonly pulse = input<LoopPulse>(null);
  // Los gemelos de entidad que cambió el último evento
  readonly activeTwins = input<readonly TwinKind[]>([]);

  readonly lag = computed(() => {
    const { p95Ms, lastMs } = this.state().lag;
    return p95Ms === null ? 'Sin medir aún' : `${lastMs ?? 0} ms (p95 ${p95Ms} ms)`;
  });
  readonly discarded = computed(() => {
    const { duplicateEvents, unsupportedEvents } = this.state();
    return duplicateEvents + unsupportedEvents;
  });
  readonly upcomingTrips = computed(() => {
    const { published, confirmed } = this.state().trips;
    return published + confirmed;
  });

  isActive(kind: TwinKind): boolean {
    return this.pulse() !== null && this.activeTwins().includes(kind);
  }
}
