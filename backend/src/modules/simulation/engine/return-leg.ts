import { busMinutesOf } from './bus-times';
import type { Commuter, Population } from './population';

// La vuelta depende de cómo se fue (corregido el 15/12/2026, docs/supuestos-
// simulacion.md). La ida y la vuelta son solicitudes independientes, como en
// la plataforma, pero quien iba en coche solo pide la vuelta si llegó de
// pasajero: si no consiguió plaza a la ida, fue en su coche y vuelve en él.
// Los de otros modos piden los dos tramos, como antes: tienen su modo
export function returnPopulationOf(
  population: Population,
  outboundUnmatchedIds: ReadonlySet<string>,
): Population {
  const drovePassengers = population.passengers.filter(
    (passenger) =>
      passenger.isOtherMode !== true && outboundUnmatchedIds.has(passenger.id),
  );
  const droveIds = new Set(drovePassengers.map(({ id }) => id));
  return {
    drivers: population.drivers,
    passengers: population.passengers.filter(({ id }) => !droveIds.has(id)),
    soloCommuters: [...population.soloCommuters, ...drovePassengers],
  };
}

// Quien llegó de pasajero y se queda sin vuelta no tiene su coche en el
// campus: vuelve en el bus de su núcleo (bus-times.ts) y no suma ningún
// coche; sin bus conocido, cuenta como quien va solo en coche, con la
// ocupación de su grupo (1/1,2 de coche un alumno), lo prudente. Hoy todos
// los núcleos de origins.ts tienen bus (bus-times.spec.ts). Agatz et al. (2011) estudian este caso con anuncios separados.
// Limitación declarada: no se comprueba el horario del bus de la tarde
export function returnsByBus(commuter: Commuter): boolean {
  return (
    commuter.isOtherMode !== true && busMinutesOf(commuter.originTown) !== null
  );
}

// Los pasajeros que iban en coche y se quedan sin vuelta
export function strandedOf(unmatched: readonly Commuter[]): Commuter[] {
  return unmatched.filter((commuter) => commuter.isOtherMode !== true);
}
