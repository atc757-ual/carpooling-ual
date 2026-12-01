import { Injectable, OnModuleInit } from '@nestjs/common';
import { PublishingLimitsService } from '../trips/publishing-limits.service';
import { RequestOverlapService } from './request-overlap.service';

// Al publicar o mover un viaje, trips comprueba que no se cruce con uno en el
// que el conductor tiene plaza aceptada: se lo dice solicitudes sin que trips
// dependa de ellas (patrón observador, como TripParticipantsRegistration)
@Injectable()
export class SeatScheduleRegistration implements OnModuleInit {
  constructor(
    private readonly publishingLimits: PublishingLimitsService,
    private readonly overlaps: RequestOverlapService,
  ) {}

  onModuleInit(): void {
    this.publishingLimits.onSeatConflictCheck((manager, userId, slot) =>
      this.overlaps.acceptedSeatOverlap(manager, userId, slot),
    );
  }
}
