import { compareMigrations, demoSchemaError } from './demo-schema';

const FIRST = 'CreateUsers1790000000000';
const SECOND = 'CreateTrips1790100000000';
const NEWER = 'DropTimeTolerance1805400000000';

describe('demo schema', () => {
  describe('compareMigrations', () => {
    it('finds no differences when both have the same, in any order', () => {
      expect(compareMigrations([SECOND, FIRST], [FIRST, SECOND])).toEqual({
        missing: [],
        extra: [],
      });
    });

    it('lists the migrations of the code that the database lacks', () => {
      expect(compareMigrations([FIRST], [FIRST, SECOND])).toEqual({
        missing: [SECOND],
        extra: [],
      });
    });

    it('lists the migrations of the database that the code lacks', () => {
      expect(compareMigrations([FIRST, NEWER], [FIRST])).toEqual({
        missing: [],
        extra: [NEWER],
      });
    });

    it('lists both when each side has its own', () => {
      expect(compareMigrations([FIRST, NEWER], [FIRST, SECOND])).toEqual({
        missing: [SECOND],
        extra: [NEWER],
      });
    });
  });

  describe('demoSchemaError', () => {
    it('is null when the database matches the code', () => {
      expect(demoSchemaError({ missing: [], extra: [] })).toBeNull();
    });

    it('names only the missing migrations and the command to run', () => {
      const message = demoSchemaError({ missing: [SECOND], extra: [] });
      expect(message).toContain(`Faltan en la base (1): ${SECOND}`);
      expect(message).not.toContain('Sobran');
      expect(message).toContain('npm run demo:setup');
    });

    it('names only the extra migrations and the command to run', () => {
      const message = demoSchemaError({ missing: [], extra: [NEWER] });
      expect(message).toContain(`Sobran en la base (1): ${NEWER}`);
      expect(message).not.toContain('Faltan');
      expect(message).toContain('npm run demo:setup');
    });

    it('names both kinds', () => {
      const message = demoSchemaError({
        missing: [FIRST, SECOND],
        extra: [NEWER],
      });
      expect(message).toContain(`Faltan en la base (2): ${FIRST}, ${SECOND}`);
      expect(message).toContain(`Sobran en la base (1): ${NEWER}`);
    });
  });
});
