import { ApiProperty } from '@nestjs/swagger';
import {
  SEARCH_RANGE_CONTROLS,
  type PlatformSettings,
  type SearchRangeControl,
} from '../settings.service';

// Los ajustes que necesita la app (p. ej. si enseña «Publicar varios días»)
export class PlatformSettingsResource {
  @ApiProperty({ example: 'PlatformSettings' })
  '@type': string;

  @ApiProperty({ example: '/api/settings' })
  href: string;

  @ApiProperty({
    description: 'Drivers can publish the same trip on several days at once',
    example: false,
  })
  multiDayPublishing: boolean;

  @ApiProperty({
    description:
      'Seats a passenger can ask for in one request (1: only their own; the app then hides the seats picker)',
    example: 1,
    minimum: 1,
    maximum: 4,
  })
  maxSeatsPerRequest: number;

  @ApiProperty({
    enum: SEARCH_RANGE_CONTROLS,
    description:
      'How the passenger picks the time range in the search: one question with the time wheel (A, question) or a 24-hour tape that slides under a fixed needle (B, tape); in both, the margin (30, 45 or 60 min) is picked with buttons',
    example: 'question',
  })
  searchRangeControl: SearchRangeControl;
}

class SettingsEditorResource {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Ana García' })
  name: string;
}

// Lo mismo para el panel, con el último cambio de cualquiera de ellos
export class AdminPlatformSettingsResource extends PlatformSettingsResource {
  // Solo para el panel: la app no lo necesita
  @ApiProperty({
    description:
      'Minutes of waiting from which the passenger is told the driver is late',
    example: 5,
    minimum: 1,
    maximum: 30,
  })
  delayThresholdMin: number;

  @ApiProperty({
    description:
      'The emails go by the external SMTP server of the tests (only to its allowed recipients); otherwise, by the usual one (Mailpit in development)',
    example: false,
  })
  externalMailDelivery: boolean;

  @ApiProperty({
    description:
      'The server has an external SMTP server: without it, externalMailDelivery cannot be turned on',
    example: true,
  })
  externalMailAvailable: boolean;

  @ApiProperty({
    type: [String],
    description:
      'The only addresses that receive by the external SMTP server, changed from the panel',
    example: ['ana@gmail.com'],
  })
  externalMailRecipients: string[];

  @ApiProperty({
    description:
      'Daily simulation (synthetic): one simulated day per date in the simulation worker',
    example: false,
  })
  dailySimulation: boolean;

  @ApiProperty({
    description: 'Scenario of the daily simulation, paired with S0',
    example: 'S1',
  })
  dailySimulationScenario: string;

  @ApiProperty({
    description:
      'Time window of the daily simulation, in minutes (0: the one of the scenario)',
    example: 0,
    minimum: 0,
    maximum: 120,
  })
  dailySimulationTimeWindowMin: number;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Last change; null if never changed since installation',
  })
  updatedAt: string | null;

  @ApiProperty({
    type: SettingsEditorResource,
    nullable: true,
    description: 'Who made the last change; null if unknown or deleted',
  })
  updatedBy: SettingsEditorResource | null;
}

export function toPlatformSettingsResource(
  settings: PlatformSettings,
): PlatformSettingsResource {
  return {
    '@type': 'PlatformSettings',
    href: '/api/settings',
    multiDayPublishing: settings.multiDayPublishing,
    maxSeatsPerRequest: settings.maxSeatsPerRequest,
    searchRangeControl: settings.searchRangeControl,
  };
}

export function toAdminPlatformSettingsResource(
  settings: PlatformSettings,
  change: { updatedAt: Date | null; updatedBy: SettingsEditorResource | null },
  isExternalMailAvailable: boolean,
): AdminPlatformSettingsResource {
  return {
    ...toPlatformSettingsResource(settings),
    href: '/api/admin/settings',
    delayThresholdMin: settings.delayThresholdMin,
    externalMailDelivery: settings.externalMailDelivery,
    externalMailAvailable: isExternalMailAvailable,
    externalMailRecipients: settings.externalMailRecipients,
    dailySimulation: settings.dailySimulation,
    dailySimulationScenario: settings.dailySimulationScenario,
    dailySimulationTimeWindowMin: settings.dailySimulationTimeWindowMin,
    updatedAt: change.updatedAt?.toISOString() ?? null,
    updatedBy: change.updatedBy,
  };
}
