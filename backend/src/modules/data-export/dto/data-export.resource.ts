import { ApiProperty } from '@nestjs/swagger';

// Una lista de registros de un tipo (viajes, solicitudes…): objetos con los
// campos de cada uno, tal como los da su módulo
const RECORDS = {
  type: 'array',
  items: { type: 'object', additionalProperties: true },
} as const;

export class DataExportReviewsResource {
  @ApiProperty({ ...RECORDS, description: 'Reviews written by the user' })
  given: Record<string, unknown>[];

  @ApiProperty({
    ...RECORDS,
    description: 'Published reviews received, without their author',
  })
  received: Record<string, unknown>[];
}

// «Descargar mis datos» (RGPD, arts. 15 y 20): todo lo del usuario, en JSON.
// Nunca la contraseña ni datos de otra persona
export class DataExportResource {
  @ApiProperty({ example: 'DataExport' })
  '@type': string;

  @ApiProperty({ example: 1, description: 'Version of this format' })
  formatVersion: number;

  @ApiProperty({ type: String, format: 'date-time' })
  generatedAt: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'Account: name, email, phone, language, bio, preferences',
  })
  account: Record<string, unknown>;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'Driver and passenger profiles (null if not enrolled)',
  })
  profiles: Record<string, unknown>;

  @ApiProperty({ ...RECORDS, description: 'Vehicles of the user' })
  vehicles: Record<string, unknown>[];

  @ApiProperty({
    ...RECORDS,
    description: 'Consents and legal acceptances, in order',
  })
  consents: Record<string, unknown>[];

  @ApiProperty({ ...RECORDS, description: 'Trips published as driver' })
  tripsAsDriver: Record<string, unknown>[];

  @ApiProperty({ ...RECORDS, description: 'Seat requests as passenger' })
  seatRequests: Record<string, unknown>[];

  @ApiProperty({ ...RECORDS, description: 'Chat messages written by the user' })
  messages: Record<string, unknown>[];

  @ApiProperty({ type: DataExportReviewsResource })
  reviews: DataExportReviewsResource;

  @ApiProperty({ ...RECORDS, description: 'Incidents reported by the user' })
  incidents: Record<string, unknown>[];

  @ApiProperty({ ...RECORDS, description: 'Notifications of the user' })
  notifications: Record<string, unknown>[];
}
