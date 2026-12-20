import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  Max,
  Min,
} from 'class-validator';
import {
  DAILY_SIMULATION_SCENARIOS,
  MAX_DAILY_TIME_WINDOW_MIN,
  MAX_DELAY_THRESHOLD_MIN,
  MAX_EXTERNAL_MAIL_RECIPIENTS,
  MAX_SEATS_PER_REQUEST,
  MIN_DELAY_THRESHOLD_MIN,
  MIN_SEATS_PER_REQUEST,
  SEARCH_RANGE_CONTROLS,
  type SearchRangeControl,
} from '../settings.service';

// Los ajustes que cambian; los que no llegan siguen igual
export class UpdatePlatformSettingsDto {
  @ApiPropertyOptional({
    description: 'Drivers can publish the same trip on several days at once',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  multiDayPublishing?: boolean;

  @ApiPropertyOptional({
    description:
      'Minutes of waiting from which the passenger is told the driver is late',
    example: 5,
    minimum: MIN_DELAY_THRESHOLD_MIN,
    maximum: MAX_DELAY_THRESHOLD_MIN,
  })
  @IsOptional()
  @IsInt()
  @Min(MIN_DELAY_THRESHOLD_MIN)
  @Max(MAX_DELAY_THRESHOLD_MIN)
  delayThresholdMin?: number;

  @ApiPropertyOptional({
    description:
      'Seats a passenger can ask for in one request (1: only their own)',
    example: 1,
    minimum: MIN_SEATS_PER_REQUEST,
    maximum: MAX_SEATS_PER_REQUEST,
  })
  @IsOptional()
  @IsInt()
  @Min(MIN_SEATS_PER_REQUEST)
  @Max(MAX_SEATS_PER_REQUEST)
  maxSeatsPerRequest?: number;

  @ApiPropertyOptional({
    description:
      'Send the emails by the external SMTP server of the tests, only to its allowed recipients (409 EXTERNAL_MAIL_NOT_CONFIGURED if the server has none)',
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  externalMailDelivery?: boolean;

  @ApiPropertyOptional({
    type: [String],
    description:
      'The whole list of addresses that receive by the external SMTP server (it replaces the previous one; stored in lowercase, without repeats)',
    example: ['ana@gmail.com'],
    maxItems: MAX_EXTERNAL_MAIL_RECIPIENTS,
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_EXTERNAL_MAIL_RECIPIENTS)
  @IsEmail({}, { each: true })
  externalMailRecipients?: string[];

  @ApiPropertyOptional({
    description:
      'Daily simulation (synthetic): one simulated day per date in the simulation worker. Turn it off before testing with real users',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  dailySimulation?: boolean;

  @ApiPropertyOptional({
    description: 'Scenario of the daily simulation, paired with S0',
    enum: DAILY_SIMULATION_SCENARIOS,
    example: 'S1',
  })
  @IsOptional()
  @IsIn(DAILY_SIMULATION_SCENARIOS)
  dailySimulationScenario?: string;

  @ApiPropertyOptional({
    description:
      'Time window of the daily simulation, in minutes (0: the one of the scenario). The S0-S5 scenarios do not change',
    example: 25,
    minimum: 0,
    maximum: MAX_DAILY_TIME_WINDOW_MIN,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_DAILY_TIME_WINDOW_MIN)
  dailySimulationTimeWindowMin?: number;

  @ApiPropertyOptional({
    enum: SEARCH_RANGE_CONTROLS,
    description:
      'How the passenger picks the time range in the search: one question with the time wheel (A, question) or a 24-hour tape that slides under a fixed needle (B, tape); in both, the margin (30, 45 or 60 min) is picked with buttons',
    example: 'tape',
  })
  @IsOptional()
  @IsIn(SEARCH_RANGE_CONTROLS)
  searchRangeControl?: SearchRangeControl;
}
