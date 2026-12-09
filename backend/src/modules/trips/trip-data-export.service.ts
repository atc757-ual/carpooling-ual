import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Trip } from './entities/trip.entity';

// Lo del módulo trips en «Descargar mis datos» (RGPD, arts. 15 y 20): los
// viajes que ha publicado como conductor. Sin los pasajeros (son de otros)
@Injectable()
export class TripDataExportService {
  constructor(
    @InjectRepository(Trip) private readonly trips: Repository<Trip>,
  ) {}

  async exportForUser(userId: string): Promise<Record<string, unknown>[]> {
    const trips = await this.trips.find({
      where: { driverId: userId },
      order: { departureAt: 'ASC' },
    });
    return trips.map((trip) => ({
      id: trip.id,
      number: trip.number,
      vehicleId: trip.vehicleId,
      originName: trip.originName,
      originLocality: trip.originLocality,
      origin: trip.origin,
      destinationName: trip.destinationName,
      destinationLocality: trip.destinationLocality,
      destination: trip.destination,
      departureAt: trip.departureAt,
      offeredSeats: trip.offeredSeats,
      pickupMode: trip.pickupMode,
      maxDetourMin: trip.maxDetourMin,
      autoAccept: trip.autoAccept,
      status: trip.status,
      startedAt: trip.startedAt,
      finishedAt: trip.finishedAt,
      createdAt: trip.createdAt,
    }));
  }
}
