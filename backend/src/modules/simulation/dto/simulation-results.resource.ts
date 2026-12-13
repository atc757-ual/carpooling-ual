import { ApiProperty } from '@nestjs/swagger';
import type { SimulationRun } from '../entities/simulation-run.entity';
import { simulationHref } from './simulation-run.resource';
import { MetricStatResource, PairedTestResource } from './stat.resource';
import { TwinAblationStatsResource } from './twin-ablation.resource';

class ComparedStatResource {
  @ApiProperty({ type: MetricStatResource })
  scenario: MetricStatResource;

  @ApiProperty({ type: MetricStatResource })
  baseline: MetricStatResource;
}

// Métricas de RF-18 agregadas entre réplicas
class LegStatsResource {
  @ApiProperty({
    type: MetricStatResource,
    description: 'Vehicles avoided on the way to campus, in %',
  })
  toCampusAvoidedPct: MetricStatResource;

  @ApiProperty({
    type: MetricStatResource,
    description: 'Vehicles avoided on the way back from campus, in %',
  })
  fromCampusAvoidedPct: MetricStatResource;
}

class TripStateStatsResource {
  @ApiProperty({
    type: MetricStatResource,
    description: 'Driver trips done with passengers, per replica',
  })
  finished: MetricStatResource;

  @ApiProperty({
    type: MetricStatResource,
    description: 'Driver trips that expired without passengers, per replica',
  })
  expired: MetricStatResource;

  @ApiProperty({
    type: MetricStatResource,
    description: 'Driver trips cancelled (S5), per replica',
  })
  cancelled: MetricStatResource;
}

class OtherModeStatsResource {
  @ApiProperty({
    type: MetricStatResource,
    description:
      'Trips (to and from campus) in which people who came by public transport or another mode got a seat, per replica',
  })
  coveredTrips: MetricStatResource;

  @ApiProperty({
    type: MetricStatResource,
    description: 'Share of their requested trips that got a seat, in %',
  })
  coveredPct: MetricStatResource;

  @ApiProperty({
    type: MetricStatResource,
    description:
      'Extra cars: those of people from another mode who drive because they got passengers, per replica',
  })
  addedVehicles: MetricStatResource;

  @ApiProperty({
    type: MetricStatResource,
    nullable: true,
    description:
      'Minutes each trip with a seat saves against the bus from its town, on average (null for runs from before it was measured)',
  })
  minutesSavedPerTrip: MetricStatResource | null;
}

class RealTripStatsResource {
  @ApiProperty({
    type: MetricStatResource,
    description:
      'Real trips of the copy of the live twin offered to the simulated passengers (both legs), per replica',
  })
  offeredTrips: MetricStatResource;

  @ApiProperty({
    type: MetricStatResource,
    description: 'Real trips that carry at least one passenger, per replica',
  })
  usedTrips: MetricStatResource;

  @ApiProperty({
    type: MetricStatResource,
    description: 'Passenger trips covered by real trips, per replica',
  })
  coveredTrips: MetricStatResource;

  @ApiProperty({
    type: MetricStatResource,
    description:
      'Share of all covered passenger trips carried by real trips, in %',
  })
  coveredSharePct: MetricStatResource;
}

class SimulationSummaryResource {
  @ApiProperty({
    type: ComparedStatResource,
    description: 'Vehicles of the whole day (to and from campus)',
  })
  vehiclesUsed: ComparedStatResource;

  @ApiProperty({
    type: ComparedStatResource,
    description: 'People per car (each person makes two trips a day)',
  })
  averageOccupancy: ComparedStatResource;

  @ApiProperty({ type: MetricStatResource })
  vehiclesAvoidedPct: MetricStatResource;

  @ApiProperty({ type: MetricStatResource })
  requestsCoveredPct: MetricStatResource;

  @ApiProperty({ type: MetricStatResource })
  matchingP95Ms: MetricStatResource;

  @ApiProperty({
    type: MetricStatResource,
    nullable: true,
    description: 'Only in scenarios with incidents (S5)',
  })
  recoveryPct: MetricStatResource | null;

  @ApiProperty({
    type: LegStatsResource,
    nullable: true,
    description:
      'Vehicles avoided on each leg; null in runs saved before the return trip was simulated',
  })
  legs: LegStatsResource | null;

  @ApiProperty({
    type: TripStateStatsResource,
    nullable: true,
    description:
      'How the driver trips end; null in runs saved before it was recorded',
  })
  tripStates: TripStateStatsResource | null;

  @ApiProperty({
    type: OtherModeStatsResource,
    nullable: true,
    description:
      'People who came by public transport or another mode and joined carpooling (nonCarAdoptionRate and nonCarDriverShare of the scenario); null in runs saved before it was measured',
  })
  otherMode: OtherModeStatsResource | null;

  @ApiProperty({
    type: RealTripStatsResource,
    nullable: true,
    description:
      'What the real trips of the copy of the live twin bring to the simulated passengers (twinOffers of the scenario); null in runs saved before it was measured',
  })
  realTrips: RealTripStatsResource | null;

  @ApiProperty({
    type: PairedTestResource,
    nullable: true,
    description: 'Hypothesis test; null in runs saved before it existed',
  })
  vehiclesReduction: PairedTestResource | null;

  @ApiProperty({
    type: TwinAblationStatsResource,
    nullable: true,
    description:
      'HE2 (exploratory): S5 with delays, with and without the digital twin; null in other scenarios and in runs saved before it was measured',
  })
  twinAblation: TwinAblationStatsResource | null;
}

class SlotSeriesResource {
  @ApiProperty({ example: '08:00' })
  slot: string;

  @ApiProperty({
    example: 42.5,
    description: 'Mean vehicles arriving in the scenario',
  })
  vehicles: number;

  @ApiProperty({
    example: 51.3,
    description: 'Mean vehicles arriving in the baseline',
  })
  baselineVehicles: number;
}

export class SimulationResultsResource {
  @ApiProperty({ enum: ['SimulationResults'] })
  '@type': 'SimulationResults';

  @ApiProperty({
    example:
      '/api/admin/simulations/0b6f8a52-3c1e-4f7a-9d2b-5e8c1a4f7b90/results',
  })
  href: string;

  @ApiProperty({ example: 30 })
  replicas: number;

  @ApiProperty()
  criterionMet: boolean;

  @ApiProperty({ type: SimulationSummaryResource })
  summary: SimulationSummaryResource;

  @ApiProperty({ type: [SlotSeriesResource] })
  series: SlotSeriesResource[];
}

// Los datos que no existían en las ejecuciones guardadas antes, a null
function withOptionalStats(
  summary: Partial<SimulationSummaryResource>,
): SimulationSummaryResource {
  return {
    ...(summary as SimulationSummaryResource),
    legs: summary.legs ?? null,
    tripStates: summary.tripStates ?? null,
    otherMode: summary.otherMode ?? null,
    realTrips: summary.realTrips ?? null,
    vehiclesReduction: summary.vehiclesReduction ?? null,
    twinAblation: summary.twinAblation ?? null,
  };
}

// Solo para ejecuciones terminadas, que siempre tienen resumen y serie
export function toSimulationResultsResource(
  run: SimulationRun,
): SimulationResultsResource {
  return {
    '@type': 'SimulationResults',
    href: `${simulationHref(run.id)}/results`,
    replicas: run.progress,
    criterionMet: run.criterionMet ?? false,
    summary: withOptionalStats(
      run.summary as Partial<SimulationSummaryResource>,
    ),
    series: run.series ?? [],
  };
}
