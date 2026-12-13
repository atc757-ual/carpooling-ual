import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { ScenarioAdjustmentsDto } from './scenario-adjustments.dto';

const MAX_REPLICAS = 100;
const MAX_SEED = 2_147_483_647;
const SCENARIO_CODE = /^S\d{1,2}$/;

// Lo común a una ejecución suelta y a un análisis de sensibilidad
export class SimulationRequestDto {
  @ApiProperty({ example: 'S1', description: 'Scenario code' })
  @Matches(SCENARIO_CODE)
  scenario!: string;

  @ApiProperty({
    example: 'S0',
    required: false,
    default: 'S0',
    description:
      'Scenario to compare with (S0, without carpooling, by default)',
  })
  @IsOptional()
  @Matches(SCENARIO_CODE)
  baselineScenario?: string;

  @ApiProperty({
    minimum: 1,
    maximum: MAX_REPLICAS,
    required: false,
    description: 'Default: the replicas of the scenario',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_REPLICAS)
  replicas?: number;

  @ApiProperty({
    minimum: 0,
    maximum: MAX_SEED,
    example: 20261101,
    description: 'Initial seed; replica i uses seed + i (paired seeds)',
  })
  @IsInt()
  @Min(0)
  @Max(MAX_SEED)
  seed!: number;
}

export class StartSimulationDto extends SimulationRequestDto {
  @ApiProperty({
    type: ScenarioAdjustmentsDto,
    required: false,
    description:
      'Assumptions changed only for this run, which becomes exploratory: the scenario stays the same',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => ScenarioAdjustmentsDto)
  adjustments?: ScenarioAdjustmentsDto;
}
