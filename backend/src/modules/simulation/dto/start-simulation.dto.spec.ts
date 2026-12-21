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
        driverShare: 0.35,
        staffMorningShare: 0.55,
      },
    };
    await expect(validate(StartSimulationDto, adjusted)).resolves.toMatchObject(
      adjusted,
    );
  });

  it.each([0.1, 0.2, 0.35, 0.5, 0.6])(
    'accepts %d of drivers among the adopters',
    async (driverShare) => {
      const adjusted = { ...RUN, adjustments: { driverShare } };
      await expect(
        validate(StartSimulationDto, adjusted),
      ).resolves.toMatchObject(adjusted);
    },
  );

  it.each([1, 1.2, 1.3, 1.97, 2])(
    'accepts %d people per car without the app',
    async (baselineOccupancy) => {
      const adjusted = { ...RUN, adjustments: { baselineOccupancy } };
      await expect(
        validate(StartSimulationDto, adjusted),
      ).resolves.toMatchObject(adjusted);
    },
  );

  it.each([0.5, 0.7, 0.8, 0.9, 1])(
    'accepts %d of the staff in the morning',
    async (staffMorningShare) => {
      const adjusted = { ...RUN, adjustments: { staffMorningShare } };
      await expect(
        validate(StartSimulationDto, adjusted),
      ).resolves.toMatchObject(adjusted);
    },
  );

  it.each([
    { users: 99 },
    { users: 50_001 },
    { ownCarShare: 0 },
    { adoptionRate: 1.1 },
    { timeWindowMin: 61 },
    { timeWindowMin: 10.5 },
    { vehicleCapacity: 1 },
    { cancellationRate: 0.6 },
    { driverShare: 0.05 },
    { driverShare: 0.65 },
    { driverShare: 0.33 },
    { staffMorningShare: 0.45 },
    { staffMorningShare: 1.05 },
    { staffMorningShare: 0.72 },
    { staffMorningShare: '0.7' },
    { baselineOccupancy: 0.99 },
    { baselineOccupancy: 2.01 },
    { baselineOccupancy: 1.205 },
    { baselineOccupancy: '1.2' },
    { unknown: 1 },
  ])('rejects %j', async (adjustments) => {
    await expect(
      validate(StartSimulationDto, { ...RUN, adjustments }),
    ).rejects.toThrow();
  });
});

describe('StartSweepDto', () => {
  // Con los supuestos ajustados de la ejecución, validados igual
  it('accepts valid adjustments and rejects invalid ones', async () => {
    const sweep = { ...RUN, parameter: 'adoptionRate', values: [0.1, 0.3] };
    await expect(validate(StartSweepDto, sweep)).resolves.toMatchObject(sweep);
    await expect(
      validate(StartSweepDto, { ...sweep, adjustments: { timeWindowMin: 60 } }),
    ).resolves.toMatchObject({ adjustments: { timeWindowMin: 60 } });
    await expect(
      validate(StartSweepDto, { ...sweep, adjustments: { timeWindowMin: 90 } }),
    ).rejects.toThrow();
  });
});
