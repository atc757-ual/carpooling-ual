import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { NotificationsService } from '../notifications/notifications.service';
import { SettingsService } from '../settings/settings.service';
import { detectPickupDelays, type PickupDelay } from './model/pickup-delays';
import type { TwinEvent } from './model/twin-event';
import { DigitalTwinSyncService } from './sync/digital-twin-sync.service';

// Una posición más antigua no dice dónde está el conductor ahora
export const MAX_POSITION_AGE_MS = 2 * 60_000;

const CLOSING_EVENTS: ReadonlySet<string> = new Set([
  'trip.finished',
  'trip.cancelled',
  'trip.expired',
]);

// Ciclo de vuelta del gemelo (PR B): con cada posición del conductor, el
// gemelo estima a qué hora llegará a cada recogida y la plataforma avisa al
// pasajero que va a esperar más del umbral (trip_delayed, dentro de la app y
// por push). Una sola vez por pasajero y viaje: en memoria, para las
// posiciones seguidas, y en la tabla de avisos, para después de reiniciar
@Injectable()
export class TripDelayMonitor implements OnModuleInit {
  private readonly logger = new Logger(TripDelayMonitor.name);
  // Por viaje, las solicitudes ya avisadas; se olvida al cerrarse el viaje
  private readonly notified = new Map<string, Set<string>>();

  constructor(
    private readonly sync: DigitalTwinSyncService,
    private readonly notifications: NotificationsService,
    private readonly settings: SettingsService,
    private readonly dataSource: DataSource,
  ) {}

  onModuleInit(): void {
    this.sync.onLiveEvent((event) => this.handleEvent(event));
  }

  private handleEvent({ type, sourceEntityId, occurredAt }: TwinEvent): void {
    if (CLOSING_EVENTS.has(type)) {
      this.notified.delete(sourceEntityId);
      return;
    }
    if (type !== 'trip.position_updated') {
      return;
    }
    this.check(sourceEntityId, occurredAt).catch((error: unknown) =>
      this.logger.error(
        `No se ha podido avisar del retraso del viaje ${sourceEntityId}`,
        error,
      ),
    );
  }

  // Devuelve a cuántos pasajeros ha avisado
  async check(
    tripId: string,
    positionAt: Date,
    now = new Date(),
  ): Promise<number> {
    const trip = this.sync.twin.trips.get(tripId);
    if (
      trip === undefined ||
      now.getTime() - positionAt.getTime() > MAX_POSITION_AGE_MS
    ) {
      return 0;
    }
    // El umbral, del panel (ajustes de la plataforma)
    const { delayThresholdMin } = await this.settings.get();
    const notified = this.notified.get(tripId) ?? new Set<string>();
    this.notified.set(tripId, notified);
    const delays = detectPickupDelays(trip, delayThresholdMin).filter(
      ({ requestId }) => !notified.has(requestId),
    );
    if (delays.length === 0) {
      return 0;
    }
    // Se marcan antes de esperar a la base de datos: la siguiente posición
    // puede llegar mientras tanto
    delays.forEach(({ requestId }) => notified.add(requestId));
    const sent = await this.notifyDelays(tripId, delays);
    this.sync.activity.recordDelayNotices(tripId, sent);
    // Lo que tarda desde la posición hasta el aviso (criterio de RNF-07)
    this.logger.log(
      `Retraso en el viaje ${tripId}: avisados ${sent} pasajeros a los ${Date.now() - positionAt.getTime()} ms de la posición`,
    );
    return sent;
  }

  private notifyDelays(
    tripId: string,
    delays: readonly PickupDelay[],
  ): Promise<number> {
    return this.dataSource.transaction(async (manager) => {
      const isNotified = await Promise.all(
        delays.map(({ passengerId }) =>
          this.notifications.hasNotified(manager, {
            userId: passengerId,
            type: 'trip_delayed',
            tripId,
          }),
        ),
      );
      const pending = delays.filter((_, index) => !isNotified[index]);
      await Promise.all(
        pending.map(({ passengerId, requestId }) =>
          this.notifications.notify(manager, [passengerId], {
            type: 'trip_delayed',
            tripId,
            requestId,
          }),
        ),
      );
      return pending.length;
    });
  }
}
