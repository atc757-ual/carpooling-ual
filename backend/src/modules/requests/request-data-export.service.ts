import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SeatRequest } from './entities/seat-request.entity';

// Lo del módulo requests en «Descargar mis datos» (RGPD, arts. 15 y 20): las
// plazas que ha pedido como pasajero, con su punto de recogida
@Injectable()
export class RequestDataExportService {
  constructor(
    @InjectRepository(SeatRequest)
    private readonly requests: Repository<SeatRequest>,
  ) {}

  async exportForUser(userId: string): Promise<Record<string, unknown>[]> {
    const requests = await this.requests.find({
      where: { passengerId: userId },
      order: { requestedAt: 'ASC' },
    });
    return requests.map((request) => ({
      id: request.id,
      tripId: request.tripId,
      seats: request.seats,
      pickupName: request.pickupName,
      pickupLocation: request.pickupLocation,
      dropoffName: request.dropoffName,
      dropoffLocation: request.dropoffLocation,
      pickupAt: request.pickupAt,
      status: request.status,
      requestedAt: request.requestedAt,
      answeredAt: request.answeredAt,
      cancelledAt: request.cancelledAt,
      boardedAt: request.boardedAt,
      droppedOffAt: request.droppedOffAt,
    }));
  }
}
