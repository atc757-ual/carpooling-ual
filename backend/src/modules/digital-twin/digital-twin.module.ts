import { Module } from '@nestjs/common';
import { EventsModule } from '../../events/events.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { SettingsModule } from '../settings/settings.module';
import { DigitalTwinController } from './digital-twin.controller';
import { DigitalTwinSnapshotService } from './digital-twin-snapshot.service';
import { DriverAvailabilityService } from './driver-availability.service';
import { LocationRetentionScheduler } from './location-retention.scheduler';
import { DigitalTwinSyncService } from './sync/digital-twin-sync.service';
import { TripDelayMonitor } from './trip-delay.monitor';

// Gemelo Digital (opción B, DP-10): el gemelo del sistema y sus gemelos de
// entidad (model/, puros) y su sincronización con la plataforma (sync/). Solo
// usa lo que exportan EventsModule, NotificationsModule y SettingsModule (los
// avisos de retraso, PR B), nunca las tablas de otros módulos. Exporta
// la copia del gemelo vivo, ya protegida, para la simulación, y hasta cuándo
// está ocupado cada conductor, para Buscar
@Module({
  imports: [EventsModule, NotificationsModule, SettingsModule],
  controllers: [DigitalTwinController],
  providers: [
    DigitalTwinSyncService,
    DigitalTwinSnapshotService,
    DriverAvailabilityService,
    LocationRetentionScheduler,
    TripDelayMonitor,
  ],
  exports: [DigitalTwinSnapshotService, DriverAvailabilityService],
})
export class DigitalTwinModule {}
