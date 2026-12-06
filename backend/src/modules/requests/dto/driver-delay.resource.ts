import { ApiProperty } from '@nestjs/swagger';

// Si el pasajero puede soltar la plaza porque su conductor llega tarde
export class DriverDelayResource {
  @ApiProperty({ example: 'DriverDelay' })
  '@type': string;

  @ApiProperty({
    description:
      'The digital twin warned that the driver will be late for this pick-up, and the passenger can still leave the trip without penalty',
    example: true,
  })
  canLeave: boolean;
}

export function toDriverDelayResource(canLeave: boolean): DriverDelayResource {
  return { '@type': 'DriverDelay', canLeave };
}
