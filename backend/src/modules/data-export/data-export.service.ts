import { Injectable } from '@nestjs/common';
import { DataExportCodesService } from '../auth/data-export-codes.service';
import { ChatDataExportService } from '../chat/chat-data-export.service';
import { IncidentDataExportService } from '../incidents/incident-data-export.service';
import { NotificationDataExportService } from '../notifications/notification-data-export.service';
import { RequestDataExportService } from '../requests/request-data-export.service';
import { ReviewDataExportService } from '../reputation/review-data-export.service';
import { TripDataExportService } from '../trips/trip-data-export.service';
import { UserDataExportService } from '../users/user-data-export.service';
import { DataExportResource } from './dto/data-export.resource';

// Versión del formato del fichero: sube si cambia su estructura
export const DATA_EXPORT_FORMAT_VERSION = 1;

// «Descargar mis datos» (RGPD, arts. 15 y 20): con el código del correo, reúne
// lo que cada módulo da de ese usuario (fronteras: nadie lee tablas ajenas) y
// lo devuelve en un solo JSON. Ningún módulo depende de este
@Injectable()
export class DataExportService {
  constructor(
    private readonly codes: DataExportCodesService,
    private readonly users: UserDataExportService,
    private readonly trips: TripDataExportService,
    private readonly requests: RequestDataExportService,
    private readonly chat: ChatDataExportService,
    private readonly reviews: ReviewDataExportService,
    private readonly incidents: IncidentDataExportService,
    private readonly notifications: NotificationDataExportService,
  ) {}

  requestCode(userId: string): Promise<void> {
    return this.codes.requestCode(userId);
  }

  // Gasta el código (un solo uso) y, si vale, reúne los datos
  async confirm(
    userId: string,
    code: string,
    now = new Date(),
  ): Promise<DataExportResource> {
    await this.codes.consumeCode(userId, code);
    const [
      user,
      tripsAsDriver,
      seatRequests,
      messages,
      reviews,
      incidents,
      notifications,
    ] = await Promise.all([
      this.users.exportForUser(userId),
      this.trips.exportForUser(userId),
      this.requests.exportForUser(userId),
      this.chat.exportForUser(userId),
      this.reviews.exportForUser(userId),
      this.incidents.exportForUser(userId),
      this.notifications.exportForUser(userId),
    ]);
    return {
      '@type': 'DataExport',
      formatVersion: DATA_EXPORT_FORMAT_VERSION,
      generatedAt: now.toISOString(),
      ...user,
      tripsAsDriver,
      seatRequests,
      messages,
      reviews,
      incidents,
      notifications,
    };
  }
}

// Nombre del fichero que se descarga: carpooling-ual-mis-datos-AAAA-MM-DD.json
export function dataExportFileName(now: Date): string {
  return 'carpooling-ual-mis-datos-' + now.toISOString().slice(0, 10) + '.json';
}
