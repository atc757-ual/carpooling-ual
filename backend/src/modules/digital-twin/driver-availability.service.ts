import { Injectable } from '@nestjs/common';
import { driversBusyUntil } from './model/driver-availability';
import { DigitalTwinSyncService } from './sync/digital-twin-sync.service';

// Lo que el gemelo vivo sabe de los conductores en este momento, para otros
// módulos (fronteras: no leen el gemelo directamente). Buscar lo usa para
// avisar de que un viaje puede salir tarde porque su conductor sigue en otro
// viaje (PR C)
@Injectable()
export class DriverAvailabilityService {
  constructor(private readonly sync: DigitalTwinSyncService) {}

  // Hasta cuándo estará ocupado cada uno de esos conductores (solo los que
  // llevan un viaje en curso con posición)
  busyUntil(driverIds: readonly string[]): Map<string, Date> {
    if (driverIds.length === 0) {
      return new Map();
    }
    return driversBusyUntil(this.sync.twin.trips.values(), new Set(driverIds));
  }
}
