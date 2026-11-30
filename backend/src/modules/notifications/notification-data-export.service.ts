import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Notification } from './entities/notification.entity';

// Lo del módulo notifications en «Descargar mis datos» (RGPD, arts. 15 y 20):
// sus avisos (sin el nombre de quien le valoró: es de otra persona)
@Injectable()
export class NotificationDataExportService {
  constructor(
    @InjectRepository(Notification)
    private readonly notifications: Repository<Notification>,
  ) {}

  async exportForUser(userId: string): Promise<Record<string, unknown>[]> {
    const notifications = await this.notifications.find({
      where: { userId },
      order: { createdAt: 'ASC' },
    });
    return notifications.map((notification) => ({
      type: notification.type,
      tripId: notification.tripId,
      requestId: notification.requestId,
      createdAt: notification.createdAt,
      readAt: notification.readAt,
    }));
  }
}
