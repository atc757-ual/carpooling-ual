import { ScenarioConfig } from '../../../../core/models/admin-simulation.model';
import { SCENARIO_CONFIG } from '../simulation.testing';
import {
  ADJUSTMENT_FIELDS,
  adjustmentsSummary,
  draftsOf,
  fieldHint,
  readAdjustments,
} from './adjustment-fields';

const S1: ScenarioConfig = {
  ...SCENARIO_CONFIG,
  users: 15825,
  modalSplit: { own_car: 0.3635, public_transport: 0.6365 },
};
// El margen y las plazas se sortean para cada persona
const RANDOM: ScenarioConfig = {
  ...S1,
  parameters: { timeWindowRangeMin: [5, 60], vehicleCapacities: [2, 4] },
};

function read(config: ScenarioConfig, changes: Partial<ReturnType<typeof draftsOf>>) {
  return readAdjustments(config, { ...draftsOf(config), ...changes });
}

describe('adjustment fields', () => {
  it('starts with the values of the scenario, and nothing where it draws them', () => {
    expect(draftsOf(S1)).toEqual({
      users: '15825',
      ownCarShare: '36,35',
      adoptionRate: '30',
      timeWindowMin: '15',
      vehicleCapacity: '4',
      cancellationRate: '0',
      driverShare: '40',
      staffMorningShare: '80',
      baselineOccupancy: '1,2',
    });
    expect(draftsOf(RANDOM)).toMatchObject({ timeWindowMin: '', vehicleCapacity: '' });
    expect(Object.values(draftsOf(undefined)).every((text) => text === '')).toBe(true);
  });

  it('changes nothing with the values of the scenario or an empty field', () => {
    expect(read(S1, {})).toEqual({ adjustments: null, errors: {} });
    expect(read(S1, { users: ' ', adoptionRate: '30,0' })).toEqual({
      adjustments: null,
      errors: {},
    });
  });

  it('reads only what changes, with the shares from 0 to 1', () => {
    const { adjustments, errors } = read(S1, {
      ownCarShare: '40',
      adoptionRate: '33,3',
      timeWindowMin: '30',
      cancellationRate: '7.5',
    });

    expect(errors).toEqual({});
    expect(adjustments).toEqual({
      ownCarShare: 0.4,
      adoptionRate: 0.333,
      timeWindowMin: 30,
      cancellationRate: 0.075,
    });
  });

  it('reads the occupancy without the app with two decimals and tells its sources', () => {
    expect(read(S1, { baselineOccupancy: '1,97' }).adjustments).toEqual({
      baselineOccupancy: 1.97,
    });
    for (const text of ['0,9', '2,5', '1,205']) {
      expect(read(S1, { baselineOccupancy: text }).errors).toEqual({
        baselineOccupancy: 'De 1 a 2, con dos decimales.',
      });
    }
    const occupancy = ADJUSTMENT_FIELDS.find(({ name }) => name === 'baselineOccupancy')!;
    expect(fieldHint(occupancy, S1)).toBe(
      '1,2 y 1,3: DGT e IDAE (2019); 1,97: encuesta de la UAL (2010). De 1 a 2, con dos decimales.',
    );
    expect(adjustmentsSummary({ baselineOccupancy: 1.97 })).toBe(
      '1,97 personas por coche sin la app',
    );
  });

  it('reads the share of drivers in steps of 5', () => {
    expect(read(S1, { driverShare: '35' }).adjustments).toEqual({ driverShare: 0.35 });
    for (const text of ['33', '5', '65']) {
      expect(read(S1, { driverShare: text }).errors).toEqual({
        driverShare: 'De 10 a 60, de 5 en 5.',
      });
    }
    expect(adjustmentsSummary({ driverShare: 0.35 })).toBe(
      '35 % de conductores entre quienes se apuntan',
    );
  });

  it('reads the staff shifts in steps of 5', () => {
    expect(read(S1, { staffMorningShare: '70' }).adjustments).toEqual({ staffMorningShare: 0.7 });
    expect(read(S1, { staffMorningShare: '55' }).adjustments).toEqual({ staffMorningShare: 0.55 });
    for (const text of ['72', '70,5', '45', '105']) {
      expect(read(S1, { staffMorningShare: text })).toEqual({
        adjustments: null,
        errors: { staffMorningShare: 'De 50 a 100, de 5 en 5.' },
      });
    }
    const other = { ...S1, parameters: { staffMorningShare: 0.9 } };
    expect(draftsOf(other).staffMorningShare).toBe('90');
  });

  it('takes a fixed value where the scenario draws it', () => {
    expect(read(RANDOM, { timeWindowMin: '15', vehicleCapacity: '4' }).adjustments).toEqual({
      timeWindowMin: 15,
      vehicleCapacity: 4,
    });
  });

  it('rejects text, decimals it does not admit and values out of range', () => {
    const { adjustments, errors } = read(S1, {
      users: '50001',
      adoptionRate: '33,33',
      timeWindowMin: '10,5',
      vehicleCapacity: 'cinco',
      cancellationRate: '51',
    });

    expect(adjustments).toBeNull();
    expect(Object.keys(errors).sort()).toEqual([
      'adoptionRate',
      'cancellationRate',
      'timeWindowMin',
      'users',
      'vehicleCapacity',
    ]);
    expect(errors.timeWindowMin).toBe('De 5 a 60.');
  });

  it('tells the range of each field and when the scenario draws the value', () => {
    const margin = ADJUSTMENT_FIELDS.find(({ name }) => name === 'timeWindowMin')!;

    expect(fieldHint(margin, S1)).toBe('De 5 a 60.');
    expect(fieldHint(margin, RANDOM)).toBe('Vacío, al azar. De 5 a 60.');
  });

  it('tells the changes in plain words', () => {
    expect(adjustmentsSummary({ timeWindowMin: 30, adoptionRate: 0.5 })).toBe(
      'adopción del 50 % · margen de 30 min',
    );
    expect(adjustmentsSummary({ staffMorningShare: 0.7 })).toBe('70 % del personal de mañana');
    expect(
      adjustmentsSummary({
        users: 20000,
        ownCarShare: 0.3635,
        vehicleCapacity: 5,
        cancellationRate: 0.1,
      }),
    ).toMatch(/^20\.?000 usuarios · 36,35 % en su coche · coches de 5 plazas · 10 % de/);
  });
});
