import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { EventsModule } from '../../events/events.module';
import { IncidentsModule } from '../incidents/incidents.module';
import { PlacesModule } from '../places/places.module';
import { RequestsModule } from '../requests/requests.module';
import { TripsModule } from '../trips/trips.module';
import { UsersModule } from '../users/users.module';
import { AdminOverviewController } from './admin-overview.controller';
import { AdminParkingsController } from './admin-parkings.controller';
import { AdminParkingsService } from './admin-parkings.service';
import { AdminTripsController } from './admin-trips.controller';
import { AdminTripsService } from './admin-trips.service';
import { AdminUsersController } from './admin-users.controller';
import { AdminUserDetailService } from './admin-user-detail.service';
import { AdminUsersService } from './admin-users.service';

// Panel de administración (bloque b): sin tablas propias, compone lo que
// exportan los demás módulos. Nadie depende de él, así que puede usarlos a
// todos sin dependencias circulares
@Module({
  imports: [
    AuthModule,
    UsersModule,
    TripsModule,
    RequestsModule,
    IncidentsModule,
    EventsModule,
    PlacesModule,
  ],
  controllers: [
    AdminUsersController,
    AdminOverviewController,
    AdminTripsController,
    AdminParkingsController,
  ],
  providers: [
    AdminUsersService,
    AdminUserDetailService,
    AdminTripsService,
    AdminParkingsService,
  ],
})
export class AdminModule {}
