import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Incident } from './entities/incident.entity';

// Lo del módulo incidents en «Descargar mis datos» (RGPD, arts. 15 y 20): las
// incidencias que ha reportado y cómo se resolvieron
@Injectable()
export class IncidentDataExportService {
  constructor(
    @InjectRepository(Incident)
    private readonly incidents: Repository<Incident>,
  ) {}

  async exportForUser(userId: string): Promise<Record<string, unknown>[]> {
    const incidents = await this.incidents.find({
      where: { reporterId: userId },
      order: { createdAt: 'ASC' },
    });
    return incidents.map((incident) => ({
      number: incident.number,
      tripId: incident.tripId,
      source: incident.source,
      category: incident.category,
      description: incident.description,
      status: incident.status,
      resolution: incident.resolution,
      createdAt: incident.createdAt,
      reviewedAt: incident.reviewedAt,
    }));
  }
}
