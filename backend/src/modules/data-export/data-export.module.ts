import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ChatModule } from '../chat/chat.module';
import { IncidentsModule } from '../incidents/incidents.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ReputationModule } from '../reputation/reputation.module';
import { RequestsModule } from '../requests/requests.module';
import { TripsModule } from '../trips/trips.module';
import { UsersModule } from '../users/users.module';
import { DataExportController } from './data-export.controller';
import { DataExportService } from './data-export.service';

// «Descargar mis datos» (RGPD, arts. 15 y 20): usa lo que cada módulo exporta
// para dar los datos de un usuario y el código por correo de auth. No exporta
// nada: ningún módulo depende de este (sin ciclos)
@Module({
  imports: [
    AuthModule,
    UsersModule,
    TripsModule,
    RequestsModule,
    ChatModule,
    ReputationModule,
    IncidentsModule,
    NotificationsModule,
  ],
  controllers: [DataExportController],
  providers: [DataExportService],
})
export class DataExportModule {}
