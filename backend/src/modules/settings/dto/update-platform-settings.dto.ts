import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  MAX_DELAY_THRESHOLD_MIN,
  MIN_DELAY_THRESHOLD_MIN,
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
}
