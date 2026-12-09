import { createRandom } from './population';
import { ORIGIN_TOWNS, sampleOrigin, toPlane } from './origins';

const SAMPLES = 20_000;

const distanceKm = ({ x, y }: { x: number; y: number }) => Math.hypot(x, y);

describe('origins (UAL mobility survey)', () => {
  it('places the campus at the origin of the plane', () => {
    expect(toPlane(36.8293, -2.4045)).toEqual({ x: 0, y: 0 });
  });

  it('puts the city of Almería west of the campus, at about 4 km', () => {
    const almeria = ORIGIN_TOWNS[0];
    const point = toPlane(almeria.lat, almeria.lng);

    expect(point.x).toBeLessThan(0);
    expect(distanceKm(point)).toBeGreaterThan(3);
    expect(distanceKm(point)).toBeLessThan(6);
  });

  it('draws the towns with the weights of the survey', () => {
    const random = createRandom(5);
    const origins = Array.from(
      { length: SAMPLES },
      () => sampleOrigin(random).point,
    );
    const total = ORIGIN_TOWNS.reduce((sum, { weight }) => sum + weight, 0);
    const roquetas = ORIGIN_TOWNS[1];
    const centre = toPlane(roquetas.lat, roquetas.lng);
    const nearRoquetas = origins.filter(
      ({ x, y }) =>
        Math.hypot(x - centre.x, y - centre.y) <= roquetas.spreadKm + 1e-9,
    ).length;

    expect(nearRoquetas / SAMPLES).toBeCloseTo(roquetas.weight / total, 1);
    // Unos 20 km por la A-7: Roquetas entra en la zona de servicio
    expect(distanceKm(centre)).toBeGreaterThan(18);
  });

  it('keeps the coastal towns north of their centre (not in the sea)', () => {
    const total = ORIGIN_TOWNS.reduce((sum, { weight }) => sum + weight, 0);
    let before = 0;
    for (const town of ORIGIN_TOWNS) {
      // Fuerza este núcleo (mitad de su tramo de peso) y prueba varios ángulos
      const townDraw = (before + town.weight / 2) / total;
      before += town.weight;
      if (!town.isCoastal) continue;
      const centre = toPlane(town.lat, town.lng);
      for (const angleDraw of [0, 0.25, 0.5, 0.75, 0.999]) {
        const draws = [townDraw, 1, angleDraw];
        const { point, town: drawn } = sampleOrigin(() => draws.shift() ?? 0);
        expect(drawn).toBe(town.name);
        expect(point.y).toBeGreaterThanOrEqual(centre.y - 1e-9);
      }
    }
  });

  it('gives the same origins with the same seed', () => {
    const first = createRandom(3);
    const second = createRandom(3);
    const origins = (random: () => number) =>
      Array.from({ length: 50 }, () => sampleOrigin(random));

    expect(origins(first)).toEqual(origins(second));
  });
});
