import { ApiProperty } from '@nestjs/swagger';
import { MetricStatResource, PairedTestResource } from './stat.resource';

// Una variante (con o sin gemelo) agregada entre réplicas
class TwinVariantStatsResource {
  @ApiProperty({
    type: MetricStatResource,
    description:
      'Passengers who found another trip and left the delayed one (nobody leaves without another trip)',
  })
  relocated: MetricStatResource;

  @ApiProperty({
    type: MetricStatResource,
    description:
      'Relocated over those who searched, in % (100 if nobody searched)',
  })
  recoveryPct: MetricStatResource;

  @ApiProperty({
    type: MetricStatResource,
    description: 'Minutes waiting at the pick-up per affected passenger',
  })
  waitMinPerAffected: MetricStatResource;

  @ApiProperty({
    type: MetricStatResource,
    description:
      'Minutes late per affected passenger against the original trip: arrival at the campus on the way there, departure from it on the way back',
  })
  arrivalDelayMinPerAffected: MetricStatResource;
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
    description:
      'Affected passengers who look for another trip without giving up their seat (both variants)',
  })
  searchedPassengers: MetricStatResource;

  @ApiProperty({
    type: TwinVariantStatsResource,
    description:
      'The twin alerts before the pick-up: the passenger searches right away',
  })
  withTwin: TwinVariantStatsResource;

  @ApiProperty({
    type: TwinVariantStatsResource,
    description:
      'No alert: the passenger waits up to the threshold at the pick-up and searches then, when more trips have left',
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

  @ApiProperty({
    type: MetricStatResource,
    description:
      'Minutes late per affected passenger, without twin minus with (descriptive)',
  })
  arrivalDelaySaved: MetricStatResource;
}
