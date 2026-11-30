import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ChatMessage } from './entities/chat-message.entity';

// Lo del módulo chat en «Descargar mis datos» (RGPD, arts. 15 y 20): los
// mensajes que ha escrito. Los de la otra persona son suyos y no salen
@Injectable()
export class ChatDataExportService {
  constructor(
    @InjectRepository(ChatMessage)
    private readonly messages: Repository<ChatMessage>,
  ) {}

  async exportForUser(userId: string): Promise<Record<string, unknown>[]> {
    const messages = await this.messages.find({
      where: { authorId: userId },
      order: { createdAt: 'ASC' },
    });
    return messages.map((message) => ({
      tripId: message.tripId,
      kind: message.kind,
      body: message.body,
      quickReply: message.quickReply,
      createdAt: message.createdAt,
    }));
  }
}
