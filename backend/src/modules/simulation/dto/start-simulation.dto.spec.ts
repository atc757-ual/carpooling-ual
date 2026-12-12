import { createValidationPipe } from '../../../shared/http/validation';
import { StartSimulationDto } from './start-simulation.dto';
import { StartSweepDto } from './start-sweep.dto';

const pipe = createValidationPipe();
const validate = (
  metatype: typeof StartSimulationDto | typeof StartSweepDto,
  body: object,
): Promise<unknown> =>
  pipe.transform(body, { type: 'body', metatype }) as Promise<unknown>;

const RUN = { scenario: 'S1', seed: 1 };

describe('StartSimulationDto', () => {
  it('accepts a run with and without adjustments', async () => {
    await expect(validate(StartSimulationDto, RUN)).resolves.toMatchObject(RUN);
    const adjusted = {
      ...RUN,
      adjustments: {
        users: 100,
        ownCarShare: 0.3635,
        adoptionRate: 1,
        timeWindowMin: 60,
        vehicleCapacity: 9,
        cancellationRate: 0,
      },
    };
    await expect(validate(StartSimulationDto, adjusted)).resolves.toMatchObject(
      adjusted,
    );
  });

  it.each([
    { users: 99 },
    { users: 50_001 },
    { ownCarShare: 0 },
    { adoptionRate: 1.1 },
    { timeWindowMin: 61 },
    { timeWindowMin: 10.5 },
    { vehicleCapacity: 1 },
    { cancellationRate: 0.6 },
    { unknown: 1 },
  ])('rejects %j', async (adjustments) => {
    await expect(
      validate(StartSimulationDto, { ...RUN, adjustments }),
    ).rejects.toThrow();
  });
});

describe('StartSweepDto', () => {
  // El barrido ya varía un supuesto: no admite más cambios
  it('rejects adjustments', async () => {
    const sweep = { ...RUN, parameter: 'adoptionRate', values: [0.1, 0.3] };
    await expect(validate(StartSweepDto, sweep)).resolves.toMatchObject(sweep);
    await expect(
      validate(StartSweepDto, { ...sweep, adjustments: { users: 500 } }),
    ).rejects.toThrow();
  });
});
