import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { RequestsModule } from '../requests/requests.module';
import { SettingsModule } from '../settings/settings.module';
import { TripsModule } from '../trips/trips.module';
import { CalibrationController } from './calibration/calibration.controller';
import { CalibrationService } from './calibration/calibration.service';
import { MetricsController } from './metrics.controller';
import { UserImpactService } from './user-impact.service';

// Métricas: el impacto de cada usuario y el informe de calibración del gemelo
// (trips, requests y notifications le dan sus datos; ninguno depende de este
// módulo)
@Module({
  imports: [TripsModule, RequestsModule, NotificationsModule, SettingsModule],
  controllers: [MetricsController, CalibrationController],
  providers: [UserImpactService, CalibrationService],
})
export class MetricsModule {}
