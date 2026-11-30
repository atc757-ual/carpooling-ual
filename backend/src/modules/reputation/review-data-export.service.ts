import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Not, Repository } from 'typeorm';
import { Review } from './entities/review.entity';

// Lo del módulo reputation en «Descargar mis datos» (RGPD, arts. 15 y 20): las
// valoraciones que ha dado y las que ha recibido ya publicadas (las ocultas
// del doble ciego no salen), sin decir quién las escribió
@Injectable()
export class ReviewDataExportService {
  constructor(
    @InjectRepository(Review) private readonly reviews: Repository<Review>,
  ) {}

  async exportForUser(
    userId: string,
  ): Promise<{
    given: Record<string, unknown>[];
    received: Record<string, unknown>[];
  }> {
    const [given, received] = await Promise.all([
      this.reviews.find({
        where: { authorId: userId },
        order: { createdAt: 'ASC' },
      }),
      this.reviews.find({
        where: { targetId: userId, publishedAt: Not(IsNull()) },
        order: { publishedAt: 'ASC' },
      }),
    ]);
    const toExport = (review: Review) => ({
      tripId: review.tripId,
      targetRole: review.targetRole,
      rating: review.rating,
      comment: review.comment,
      createdAt: review.createdAt,
      publishedAt: review.publishedAt,
    });
    return { given: given.map(toExport), received: received.map(toExport) };
  }
}
