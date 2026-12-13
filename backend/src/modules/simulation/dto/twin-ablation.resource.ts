import { ApiProperty } from '@nestjs/swagger';
import { MetricStatResource, PairedTestResource } from './stat.resource';

// Una variante (con o sin gemelo) agregada entre réplicas
class TwinVariantStatsResource {
  @ApiProperty({
    type: MetricStatResource,
    description: 'Passengers who left a delayed trip and found another one',
  })
  relocated: MetricStatResource;

  @ApiProperty({
    type: MetricStatResource,
    description: 'Passengers who left a delayed trip and found no other one',
  })
  stranded: MetricStatResource;

  @ApiProperty({
    type: MetricStatResource,
    description: 'Relocated over those who left, in % (100 if nobody left)',
  })
  recoveryPct: MetricStatResource;

  @ApiProperty({
    type: MetricStatResource,
    description: 'Minutes waiting at the pick-up per affected passenger',
  })
  waitMinPerAffected: MetricStatResource;
}

// HE2 (exploratoria): el mismo día de S5 con retrasos, con y sin gemelo
export class TwinAblationStatsResource {
  @ApiProperty({
    type: MetricStatResource,
    description: 'Passengers of trips delayed beyond the alert threshold',
  })
  affectedPassengers: MetricStatResource;

  @ApiProperty({
    type: MetricStatResource,
    description: 'Affected passengers who leave the trip (both variants)',
  })
  leftPassengers: MetricStatResource;

  @ApiProperty({
    type: TwinVariantStatsResource,
    description: 'The twin alerts before the pick-up',
  })
  withTwin: TwinVariantStatsResource;

  @ApiProperty({
    type: TwinVariantStatsResource,
    description:
      'No alert: the passenger waits up to the threshold and searches with that much less margin',
  })
  withoutTwin: TwinVariantStatsResource;

  @ApiProperty({
    type: PairedTestResource,
    description:
      'HE2 test on recoveryPct, with twin minus without (alpha 0.05, one-sided)',
  })
  recoveryGain: PairedTestResource;

  @ApiProperty({
    type: MetricStatResource,
    description:
      'Wait minutes per affected passenger, without twin minus with (descriptive)',
  })
  waitSaved: MetricStatResource;
}
