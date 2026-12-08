import { Injectable, OnModuleInit } from '@nestjs/common';
import { TripViewerAccessService } from '../trips/trip-viewer-access.service';
import { RequestsService } from './requests.service';

// Los pasajeros aceptados ven su trayecto en el viaje (su recogida y, a la
// vuelta, su bajada) en vez de la casa del conductor: se lo dice a trips sin
// que trips dependa de las solicitudes (patrón observador, como
// TripChangesListener)
@Injectable()
export class TripParticipantsRegistration implements OnModuleInit {
  constructor(
    private readonly viewerAccess: TripViewerAccessService,
    private readonly requestsService: RequestsService,
  ) {}

  onModuleInit(): void {
    this.viewerAccess.onPassengerLeg((tripId, userId) =>
      this.requestsService.acceptedPassengerLeg(tripId, userId),
    );
  }
}
