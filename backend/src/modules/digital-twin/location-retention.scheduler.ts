import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { EventsService } from '../../events/events.service';
import { DigitalTwinSyncService } from './sync/digital-twin-sync.service';

// Cuánto se conservan las ubicaciones en los eventos tras cerrarse el viaje
// (decidido con el autor el 28/11/2026, revisable con el director)
export const LOCATION_RETENTION_MS = 24 * 60 * 60 * 1000;

// Conservación de las ubicaciones (RGPD, minimización): 24 h después de
// cerrarse un viaje, se vacían las de sus eventos. Los km recorridos los pone
// el gemelo, que los calculó con las posiciones. Cada día a las 03:30
@Injectable()
export class LocationRetentionScheduler {
  private readonly logger = new Logger(LocationRetentionScheduler.name);

  constructor(
    private readonly events: EventsService,
    private readonly sync: DigitalTwinSyncService,
  ) {}

  @Cron('30 3 * * *')
  async handleCron(): Promise<void> {
    const redacted = await this.redactExpired();
    if (redacted > 0) {
      this.logger.log(
        `Vaciadas las ubicaciones de ${redacted} viajes cerrados hace más de 24 h`,
      );
    }
  }

  // Devuelve de cuántos viajes las vació. Un viaje que el gemelo aún no tiene
  // (p. ej. reproduciendo eventos tras arrancar) espera a la noche siguiente,
  // para no perder sus km
  async redactExpired(now = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - LOCATION_RETENTION_MS);
    const tripIds = await this.events.listTripsToRedact(cutoff);
    let redacted = 0;
    for (const tripId of tripIds) {
      const trip = this.sync.twin.trips.get(tripId);
      if (trip === undefined) {
        continue;
      }
      await this.events.redactTripLocations(
        tripId,
        trip.route.travelledKm,
        now,
      );
      redacted += 1;
    }
    return redacted;
  }
}
