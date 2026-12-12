import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsNumber, IsOptional, Max, Min } from 'class-validator';
import type { ScenarioAdjustments } from '../scenario-adjustments';

// Supuestos que se cambian al lanzar una ejecución, con sus límites. También
// es la forma en que salen en la ejecución (los que cambiaron algo)
export class ScenarioAdjustmentsDto implements ScenarioAdjustments {
  @ApiProperty({
    required: false,
    minimum: 100,
    maximum: 50_000,
    example: 15825,
    description: 'Users of the scenario and its baseline',
  })
  @IsOptional()
  @IsInt()
  @Min(100)
  @Max(50_000)
  users?: number;

  @ApiProperty({
    required: false,
    minimum: 0.05,
    maximum: 1,
    example: 0.5,
    description:
      'Share of users who drive their own car (scenario and baseline); the other modes keep their proportion',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0.05)
  @Max(1)
  ownCarShare?: number;

  @ApiProperty({
    required: false,
    minimum: 0.05,
    maximum: 1,
    example: 0.5,
    description: 'Share of car users who carpool',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.05)
  @Max(1)
  adoptionRate?: number;

  @ApiProperty({
    required: false,
    minimum: 5,
    maximum: 60,
    example: 30,
    description:
      'Time tolerance of every user, in minutes (instead of the range of the scenario, if it has one)',
  })
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(60)
  timeWindowMin?: number;

  @ApiProperty({
    required: false,
    minimum: 2,
    maximum: 9,
    example: 5,
    description:
      'Seats of every car, counting the driver (instead of the list of the scenario, if it has one)',
  })
  @IsOptional()
  @IsInt()
  @Min(2)
  @Max(9)
  vehicleCapacity?: number;

  @ApiProperty({
    required: false,
    minimum: 0,
    maximum: 0.5,
    example: 0.1,
    description: 'Share of trips cancelled by the driver',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(0.5)
  cancellationRate?: number;
}
