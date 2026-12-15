import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsInt, IsNumber, IsOptional, Max, Min } from 'class-validator';
import type { ScenarioAdjustments } from '../scenario-adjustments';

// Las partes entre dos porcentajes, de 5 en 5. Se dividen enteros para que cada
// valor sea el mismo número que llega escrito (0.55, no 0.5500000000000001)
function sharesBetween(minPct: number, maxPct: number): readonly number[] {
  return Array.from(
    { length: (maxPct - minPct) / 5 + 1 },
    (_, step) => (minPct + step * 5) / 100,
  );
}

// Las ocupaciones entre dos valores en centésimas, de 0,01 en 0,01, escritas
// igual que llegan (1.97, no 1.9700000000000002)
function occupanciesBetween(
  minHundredths: number,
  maxHundredths: number,
): readonly number[] {
  return Array.from(
    { length: maxHundredths - minHundredths + 1 },
    (_, step) => (minHundredths + step) / 100,
  );
}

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

  @ApiProperty({
    required: false,
    minimum: 0.1,
    maximum: 0.6,
    multipleOf: 0.05,
    example: 0.5,
    description:
      'Share of the car users who carpool as drivers (scenario only); the rest are passengers',
  })
  @IsOptional()
  @IsIn(sharesBetween(10, 60))
  driverShare?: number;

  @ApiProperty({
    required: false,
    minimum: 0.5,
    maximum: 1,
    multipleOf: 0.05,
    example: 0.7,
    description:
      'Share of the staff who work the morning shift (scenario and baseline); the rest work the afternoon one',
  })
  @IsOptional()
  @IsIn(sharesBetween(50, 100))
  staffMorningShare?: number;

  @ApiProperty({
    required: false,
    minimum: 1,
    maximum: 2,
    multipleOf: 0.01,
    example: 1.97,
    description:
      'People per car of the students who drive without the app (scenario and baseline): 1.2 and 1.3 from DGT and IDAE (2019), 1.97 from the UAL survey (2010)',
  })
  @IsOptional()
  @IsIn(occupanciesBetween(100, 200))
  baselineOccupancy?: number;
}
