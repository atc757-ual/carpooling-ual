import { ApiProperty } from '@nestjs/swagger';

export class MetricStatResource {
  @ApiProperty({ example: 18.4 })
  mean: number;

  @ApiProperty({ example: 1.2, description: 'Standard deviation' })
  sd: number;

  @ApiProperty({ example: 17.95, description: 'Lower bound of the 95 % CI' })
  ciLow: number;

  @ApiProperty({ example: 18.85, description: 'Upper bound of the 95 % CI' })
  ciHigh: number;
}

class WilcoxonResource {
  @ApiProperty({ example: 28, description: 'Pairs with a non-zero difference' })
  pairs: number;

  @ApiProperty({ example: 4.2, description: 'Normal approximation, one-sided' })
  z: number;

  @ApiProperty()
  rejectsNull: boolean;
}

// Contraste de una hipótesis (HE1 frente a HE0, o HE2) sobre las
// réplicas emparejadas
export class PairedTestResource {
  @ApiProperty({
    example: 0.01,
    description:
      'One-sided; HE1: Bonferroni 0.05 / 5 comparisons; HE2: 0.05, a single comparison',
  })
  alpha: number;

  @ApiProperty({ example: 30 })
  replicas: number;

  @ApiProperty({
    example: 7.4,
    description: 'Mean of baseline minus scenario vehicles (positive = fewer)',
  })
  meanDifference: number;

  @ApiProperty({ example: 2.1 })
  sdDifference: number;

  @ApiProperty({
    example: 6.45,
    description: 'Lower bound of the one-sided (1 - alpha) interval',
  })
  lowerBound: number;

  @ApiProperty({
    example: 19.3,
    nullable: true,
    description: 'Paired t; null when every difference is equal',
  })
  tStatistic: number | null;

  @ApiProperty({ description: 'HE0 is rejected: the scenario uses fewer cars' })
  rejectsNull: boolean;

  @ApiProperty({
    type: WilcoxonResource,
    nullable: true,
    description: 'Signed-rank check; null with fewer than 10 non-zero pairs',
  })
  wilcoxon: WilcoxonResource | null;
}
