import { ApiProperty } from '@nestjs/swagger';
import type { TwinActivitySummary } from '../sync/twin-activity';

const TWIN_KINDS = ['trip', 'vehicle', 'user'];
const TWIN_ACTIONS = ['delay_notice', 'seat_released'];

class TwinActivityEntryResource {
  @ApiProperty({ format: 'date-time' })
  at: string;

  @ApiProperty({
    example: 1834,
    nullable: true,
    type: Number,
    description: 'Null for an action, which is not an event',
  })
  sequence: number | null;

  @ApiProperty({
    example: 'trip.position_updated',
    description: 'Event type, or trip_delayed for a delay notice',
  })
  type: string;

  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  tripId: string | null;

  @ApiProperty({
    enum: TWIN_KINDS,
    isArray: true,
    description: 'Entity twins changed by the event',
  })
  twins: string[];

  @ApiProperty({ enum: TWIN_ACTIONS, nullable: true })
  action: string | null;

  @ApiProperty({
    example: 1,
    nullable: true,
    type: Number,
    description: 'Passengers notified (delay_notice only)',
  })
  count: number | null;
}

// Lo que ha hecho el gemelo vivo desde que arrancó el servidor (esquema del
// panel)
export class TwinActivityResource {
  @ApiProperty({ format: 'date-time' })
  startedAt: string;

  @ApiProperty({ example: 2, description: 'Passengers notified of a delay' })
  delayNotices: number;

  @ApiProperty({
    example: 0,
    description: 'Seats released without penalty after a delay',
  })
  seatsReleased: number;

  @ApiProperty({
    type: [TwinActivityEntryResource],
    description: 'Last 20 actions of the live twin, the newest first',
  })
  recent: TwinActivityEntryResource[];
}

export function toTwinActivityResource(
  activity: TwinActivitySummary,
): TwinActivityResource {
  return {
    startedAt: activity.startedAt.toISOString(),
    delayNotices: activity.delayNotices,
    seatsReleased: activity.seatsReleased,
    recent: activity.recent.map((entry) => ({
      ...entry,
      at: entry.at.toISOString(),
    })),
  };
}
