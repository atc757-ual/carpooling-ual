# Simulación diaria Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un día simulado por fecha en el worker, con su perfil documentado (calendario, día de la semana, tiempo de AEMET y retrasos con los ajustes reales), el registro de cada viaje, la serie en el panel y sugerencias del gemelo que un administrador acepta o descarta.

**Architecture:** Todo vive en `backend/src/modules/simulation/daily/` y reutiliza el motor (`simulateDay`) en el hilo del worker, con un registro de viajes opcional que no cambia las réplicas de S0–S5. Un servicio rellena los días que faltan desde el 02/12/2026 hasta ayer (hora de Madrid) cuando el interruptor está encendido. Las sugerencias viven en `digital-twin/` y, al aceptarse, cambian los ajustes con `SettingsService.update`.

**Tech Stack:** NestJS 12 + TypeORM + PostgreSQL (backend, Jest), Angular 22 + Ionic 9 (frontend, Vitest), AEMET OpenData (fetch nativo, sin dependencias nuevas).

**Spec:** `docs/superpowers/specs/2026-12-09-simulacion-diaria-design.md`

## Global Constraints

- No toca la plataforma: ni `users`, ni `trips`, ni `requests`, ni `events` de viajes, ni correos, ni push.
- Un módulo no consulta las tablas de otro: los ajustes, por `SettingsService.get()`; la copia del gemelo, por `DigitalTwinSnapshotService.copyLiveTwin`.
- Fecha de inicio: `2026-12-02`. Día de referencia del wifi: `2026-11-04` (factor 1,0). Zona horaria de los días: `Europe/Madrid`.
- Semilla: `Number(fecha sin guiones)`, p. ej. `2026-12-09` → `20261209`.
- Estación AEMET: `6325O` (Almería Aeropuerto); clave en `AEMET_API_KEY` (`.env`, documentada en `.env.example`, nunca en el repositorio).
- Lluvia: precipitación ≥ 1 mm.
- Interruptor `dailySimulation` apagado por defecto; escenario por defecto `S1` con su S0.
- Sugerencias, N = 14 días; estados `pending` → `accepted` | `dismissed` | `expired`.
- Cada factor y supuesto lleva `source` o `isAssumption: true`.
- Sin dependencias nuevas, sin cambios en tsconfig ni angular.json.
- APIs TMF630 con OpenAPI en el mismo PR (`npm run openapi`) y cada `code` nuevo en `docs/api/errors.md`.
- Conventional Commits en inglés y PR < 400 líneas.
- Sin firma de Claude en commits ni PR.
- Texto del PR enseñado al autor antes de publicarlo.
- Tests ≥ 80 %, complejidad de Sonar ≤ 15 y Prettier solo en los ficheros tocados.

## Review Focus

1. **Las réplicas de S0–S5 no cambian:** con el registro de viajes y los retrasos apagados, `agentReplica` da exactamente las mismas cifras que antes (mismas extracciones del generador aleatorio). Test en la Task 3.
2. **No se duplican días:** dos arranques seguidos, o un reinicio a mitad, no crean dos filas para la misma fecha. Un día en `running` de hace más de 1 h se considera fallido y se repite. Test en la Task 5.
3. **«Ayer» en hora de Madrid:** a las 00:30 de Madrid (23:30 UTC del día anterior), ayer es el día anterior en Madrid, no en UTC. Test en la Task 5.
4. **AEMET falla o devuelve formatos raros** (`"Ip"`, comas decimales, 401, 429 o un día que falta): el día se simula como `no_weather` y nunca como `failed`. Test en la Task 7.
5. **Apagar el interruptor a mitad del relleno:** termina el día en curso y no empieza el siguiente. Test en la Task 5.

---

## PR 1 · Perfil del día

### Task 1: Calendario, factores y perfil de una fecha

**Files:**
- Create: `backend/src/modules/simulation/daily/data/calendar-2026-2027.ts` (cada fecha del curso con su `dayType` y su `source`; transcribir el calendario académico oficial de la UAL 2026/27, los festivos de Andalucía del BOJA y los locales de Almería, con la URL de cada fuente en un comentario)
- Create: `backend/src/modules/simulation/daily/data/day-factors.ts`
- Create: `backend/src/modules/simulation/daily/day-profile.ts`
- Test: `backend/src/modules/simulation/daily/day-profile.spec.ts`

Decisión del plan: datos en `.ts` y no en `.json`, para no tocar `tsconfig` (`resolveJsonModule`). Siguen siendo ficheros versionados con su fuente.

**Interfaces:**
- Produces:
  - `type DayType = 'teaching' | 'exams' | 'non_teaching' | 'holiday' | 'weekend'`
  - `interface Factor { value: number; source: string | null; isAssumption: boolean }`
  - `interface DayProfile { date: string; seed: number; dayType: DayType; attendance: Factor; isSimulated: boolean; calendarVersion: string }`
  - `seedOf(date: string): number`
  - `dayProfileOf(date: string): DayProfile` (las fechas fuera del calendario lanzan `DateOutOfCalendarError`)
  - `applyDayProfile(config: ScenarioConfig, profile: DayProfile): ScenarioConfig` (multiplica `users` por la asistencia y deja el resto igual)

- [ ] **Step 1: Write the failing tests**

```ts
it('takes the seed from the date', () => expect(seedOf('2026-12-09')).toBe(20261209));
it('uses the wifi Wednesday as the reference', () => {
  const profile = dayProfileOf('2026-11-04');
  expect(profile).toMatchObject({ dayType: 'teaching', isSimulated: true });
  expect(profile.attendance.value).toBe(1);
});
it('does not simulate weekends or holidays', () => {
  expect(dayProfileOf('2026-12-05').isSimulated).toBe(false); // sábado
  expect(dayProfileOf('2026-12-08').dayType).toBe('holiday'); // Inmaculada
});
it('scales the population by the attendance', () => {
  const config = applyDayProfile(s1Config({ users: 1000 }), profileWith(0.7));
  expect(config.users).toBe(700);
});
it('cites a source or flags an assumption for every factor', () => {
  for (const factor of allFactors()) expect(factor.source !== null || factor.isAssumption).toBe(true);
});
```

- [ ] **Step 2: Run and see it fail**
  - Run: `cd backend && node --experimental-vm-modules --disable-warning=ExperimentalWarning node_modules/jest/bin/jest.js src/modules/simulation/daily/day-profile.spec.ts`
  - Expected: FAIL, «Cannot find module './day-profile'».
- [ ] **Step 3: Implement the calendar, the factors and `day-profile.ts`**
  - Asistencia por día de la semana: lunes a viernes respecto al miércoles. Si se pueden contar las horas de clase de los horarios oficiales de grado, `source` es esa URL; si no, `isAssumption: true` (valores iniciales 0,9 / 1,0 / 1,0 / 0,95 / 0,7).
  - `exams`: 0,6. `non_teaching`: 0,25, con `isAssumption`.
- [ ] **Step 4: Run and see it pass** (el mismo comando: PASS).
- [ ] **Step 5: Commit**
  - `git commit -m "feat(sim): add documented day profile for the daily simulation"`

---

## PR 2 · El día simulado y su registro

### Task 2: Tablas del día y de sus viajes

**Files:**
- Create: `backend/src/modules/simulation/entities/daily-simulation-day.entity.ts`
- Create: `backend/src/modules/simulation/entities/daily-simulation-trip.entity.ts`
- Create: `backend/src/database/migrations/1804500000000-AddDailySimulation.ts`
- Modify: `backend/src/modules/simulation/simulation.module.ts` (registrar las entidades)
- Test: `backend/test/daily-simulation.e2e-spec.ts` (migración y restricciones)

**Interfaces:**
- Produces:
  - `DailySimulationDay`, tabla `daily_simulation_days`:
    - `date` (`date`, PK) y `seed`;
    - `dayType`, `factors` (jsonb), `weather` (jsonb, nullable) y `aemetRaw` (jsonb, nullable);
    - `settings` (jsonb: `delayThresholdMin` y `maxSeatsPerRequest` usados), `scenarioCode` y `calendarVersion`;
    - `status`: `running` | `ok` | `no_weather` | `empty` | `failed`;
    - `summary` (jsonb, nullable), `unmatchedByReason` (jsonb, nullable) y `delays` (jsonb, nullable);
    - `durationMs`, `isRerun`, `createdAt` y `updatedAt`.
  - `DailySimulationTrip`, tabla `daily_simulation_trips`:
    - `id` (uuid) y `date` (FK a `daily_simulation_days` con `ON DELETE CASCADE`);
    - `driverAgentId`, `passengerAgentIds` (`text[]`), `originTown`, `leg`;
    - `plannedDepartureMin`, `plannedArrivalMin` y `delayMin`;
    - `detourMin`, `offeredSeats`, `occupiedSeats` y `outcome` (`full` | `partial` | `empty` | `cancelled`);
    - índice `(date, id)`.

- [ ] **Step 1: e2e que falla:** insertar un día y dos viajes; borrar el día borra los viajes; una segunda fila con la misma `date` lanza `QueryFailedError`.
- [ ] **Step 2: Run:** `npx jest --config test/jest-e2e.json daily-simulation` (con `--experimental-vm-modules`). Debe dar FAIL: la relación no existe.
- [ ] **Step 3: Implementar las entidades y la migración** (tipos numéricos con `shared/database/numeric.transformer.ts`).
- [ ] **Step 4: `npm run migrate` y repetir el Step 2:** PASS.
- [ ] **Step 5: Commit:** `feat(sim): add daily simulation tables`.

### Task 3: Registro de viajes y retrasos en el motor (opcionales)

**Files:**
- Create: `backend/src/modules/simulation/engine/trip-log.ts`
- Create: `backend/src/modules/simulation/engine/delays.ts`
- Modify: `backend/src/modules/simulation/engine/agent-replica.ts` (`ReplicaContext` gana `tripLog?` y `delays?`; `simulateDay` gana un cuarto parámetro opcional `options?: DayOptions`)
- Test: `engine/trip-log.spec.ts`, `engine/delays.spec.ts`, `engine/agent-replica.spec.ts`

**Interfaces:**
- Produces:
  - `interface SimulatedTripRecord`, con los campos de `DailySimulationTrip` salvo `id` y `date`.
  - `interface DelaySettings { thresholdMin: number; isRainy: boolean; leaveRate: Factor }`
  - `sampleDelayMin(random: Random, isRainy: boolean): number`. Distribución, supuesto declarado: 70 % sin retraso; si no, exponencial de media 4 min (6 con lluvia), con un tope de 30.
  - `interface DelayTally { alerts: number; left: number; relocated: number; stranded: number }`
  - `interface DayOptions { tripLog?: SimulatedTripRecord[]; delays?: DelaySettings }`
  - `DayResult` gana `delays?: DelayTally`.
- Algoritmo de retrasos, por tramo y después del emparejamiento:
  1. A cada oferta con pasajeros se le saca `delayMin`.
  2. Si `delayMin > thresholdMin`, cada pasajero recibe un aviso (`alerts++`).
  3. Con probabilidad `leaveRate`, el pasajero deja el viaje (`left++`) y vuelve a buscar con `findRide` entre las ofertas con plaza: si encuentra una, `relocated++`; si no, `stranded++` y pasa a no cubierto.
  4. Los números aleatorios de los retrasos salen de un generador aparte, `createRandom(seed ^ 0x5eed)`, para no mover las extracciones de la población.

- [ ] **Step 1: Write the failing tests**

```ts
it('keeps S0–S5 replicas identical without options', () => {
  expect(agentReplica(jobS1(seed 7), 0)).toEqual(SNAPSHOT_BEFORE); // fijar antes de tocar el motor
});
it('logs one record per trip with its passengers', () => {
  const log: SimulatedTripRecord[] = [];
  const day = simulateDay(s1Config(), createRandom(3), null, { tripLog: log });
  expect(log.length).toBe(day.trips.finished + day.trips.expired + day.trips.cancelled);
  expect(log.reduce((n, t) => n + t.passengerAgentIds.length, 0)).toBe(day.coveredPassengers);
});
it('alerts only above the real threshold', () => {
  const tally = runDelays({ delays: [3, 6], thresholdMin: 5, leaveRate: 0 });
  expect(tally).toEqual({ alerts: 1, left: 0, relocated: 0, stranded: 0 });
});
it('relocates or strands those who leave', () => { /* leaveRate 1, una oferta libre: relocated 1; sin ofertas: stranded 1 */ });
it('delays more when it rains', () => expect(mean(rainy)).toBeGreaterThan(mean(dry)));
```

- [ ] **Step 2: Run and see it fail.** El snapshot se fija ejecutando el primer test sobre el código **sin cambiar** y guardando el resultado en el spec.
- [ ] **Step 3: Implement `trip-log.ts`, `delays.ts` and the hooks in `simulateLeg`** (lo pesado, en funciones puras fuera de `agent-replica.ts`, que ya tiene unas 460 líneas).
- [ ] **Step 4: Run all the engine tests:** `jest src/modules/simulation`. Debe dar PASS, con el snapshot intacto.
- [ ] **Step 5: Commit:** `feat(sim): log simulated trips and model delays on demand`.

### Task 4: Ejecutar un día en el worker

**Files:**
- Create: `backend/src/modules/simulation/daily/daily-day.ts`
- Modify: `backend/src/modules/simulation/runner/simulation-worker.ts` (mensaje nuevo `{ type: 'daily'; output: DailyOutput }`)
- Modify: `backend/src/modules/simulation/runner/simulation-runner.ts` y `worker-simulation-runner.ts` (`runDaily(job: DailyJob): Promise<DailyOutput>`, en un hilo como las réplicas), y `fake-simulation-runner.ts` (lo mismo, en el hilo, para los tests)
- Test: `daily/daily-day.spec.ts`

**Interfaces:**
- Consumes: `simulateDay(config, random, snapshot, options)`, `applyDayProfile` y `agentReplica` (la métrica emparejada con S0).
- Produces:
  - `interface DailyJob { profile: DayProfile; scenario: ScenarioConfig; baseline: ScenarioConfig; settings: { delayThresholdMin: number; maxSeatsPerRequest: number }; weather: DayWeather | null; twinSnapshot: SystemTwinSnapshot | null }`
  - `interface DailyOutput { metrics: ReplicaMetrics; trips: SimulatedTripRecord[]; delays: DelayTally; unmatchedByReason: Record<'no_driver' | 'no_seats' | 'out_of_window', number> }`
  - `runDailyJob(job: DailyJob): DailyOutput`. Es puro: semilla `profile.seed`. Con lluvia, aplica `rainShift` (Task 7) antes de generar la población.

- [ ] **Step 1: Tests:**
  - la misma fecha da la misma salida dos veces;
  - `maxSeatsPerRequest` y `delayThresholdMin` llegan al motor (umbral 30 → `alerts` 0);
  - `metrics.baselineVehiclesUsed` sale de S0 con la misma semilla.
- [ ] **Step 2: FAIL.** **Step 3: Implementar.** **Step 4: PASS.**
- [ ] **Step 5: Commit:** `feat(sim): run one documented day in the simulation worker`.

### Task 5: Rellenar los días que faltan

**Files:**
- Create: `backend/src/modules/simulation/daily/daily-simulation.service.ts`
- Create: `backend/src/modules/simulation/daily/madrid-date.ts`
- Modify: `backend/src/modules/settings/settings.service.ts` (`dailySimulation: boolean` → `daily_simulation`, por defecto `false`; `dailySimulationScenario: string` → `daily_simulation_scenario`, por defecto `'S1'`) y su migración `1804510000000-AddDailySimulationSettings.ts`
- Modify: `simulation.module.ts` (importa `SettingsModule`)
- Test: `daily/daily-simulation.service.spec.ts` y `daily/madrid-date.spec.ts`

**Interfaces:**
- Produces:
  - `yesterdayInMadrid(now: Date): string`
  - `datesBetween(from: string, to: string): string[]`
  - `DailySimulationService.runMissingDays(now?: Date): Promise<number>`: devuelve los días hechos. Lo llaman `onApplicationBootstrap` y un `setInterval` de 1 h, que solo actúa si el interruptor está encendido. No se solapa: si ya hay una pasada en curso, no hace nada.
  - Por cada fecha:
    1. si no está en el calendario o `isSimulated` es falso, `status: 'empty'`;
    2. si ya existe con `ok`, `no_weather` o `empty`, se salta;
    3. se marca `running`, se ejecuta `runner.runDaily` y se guardan el día y sus viajes en una transacción;
    4. si falla, `failed` (y se repite en la siguiente pasada).
  - `DailySimulationService.clearHistory(): Promise<void>`

- [ ] **Step 1: Tests:**
  - `yesterdayInMadrid(new Date('2026-12-09T23:30:00Z'))` es `'2026-12-09'` (ya es día 10 en Madrid);
  - con los días del 02/12 al 04/12 hechos y `now` el 08/12, `runMissingDays` hace 05, 06 y 07 (sábado y domingo, `empty`);
  - dos llamadas a la vez ejecutan el runner una vez por fecha;
  - un `running` de hace más de 1 h se repite;
  - con el interruptor apagado tras el primer día, para.
- [ ] **Step 2: FAIL.** **Step 3: Implementar.** **Step 4: PASS.**
- [ ] **Step 5: Commit:** `feat(sim): backfill missing simulated days from the start date`.

### Task 6: API del historial

**Files:**
- Create: `backend/src/modules/simulation/daily-simulation.controller.ts` y `dto/daily-simulation-day.resource.ts`, `dto/daily-simulation-trip.resource.ts`
- Modify: `docs/api/errors.md` (`DAILY_SIMULATION_DAY_NOT_FOUND`), `docs/api/openapi.json` (`npm run openapi`)
- Test: `backend/test/daily-simulation.e2e-spec.ts` (ampliar)

**Interfaces:**
- Produces, todos solo para administradores:
  - `GET /api/admin/daily-simulation/days?offset&limit`: paginado, más reciente primero, sin `trips`;
  - `GET /api/admin/daily-simulation/days/:date`: perfil, tiempo, ajustes usados y resumen;
  - `GET /api/admin/daily-simulation/days/:date/trips?offset&limit`;
  - `DELETE /api/admin/daily-simulation/days`: `204`, llama a `clearHistory`.

- [ ] **Step 1: e2e:**
  - un pasajero recibe `403`;
  - paginación con `X-Total-Count`;
  - una fecha que no existe da `404` con `DAILY_SIMULATION_DAY_NOT_FOUND`;
  - el borrado deja 0 días y 0 viajes.
- [ ] **Steps 2-4:** FAIL, implementar y PASS, más `npm run openapi` y el test `api-docs.e2e-spec.ts` en PASS.
- [ ] **Step 5: Commit:** `feat(api): expose the daily simulation history to admins`.

---

## PR 3 · El tiempo de AEMET

### Task 7: Fuente del tiempo y efecto de la lluvia

**Files:**
- Create: `backend/src/modules/simulation/daily/weather/weather-source.ts` (interfaz y token `WEATHER_SOURCE`)
- Create: `backend/src/modules/simulation/daily/weather/aemet-weather-source.ts`
- Create: `backend/src/modules/simulation/daily/weather/rain-shift.ts`
- Modify: `backend/src/config/configuration.ts` (`aemetApiKey`), `.env.example`, `docs/despliegue.md` (cómo pedir la clave) y `daily-simulation.service.ts` (`rerunWithoutWeather()`)
- Test: un spec junto a cada fichero

**Interfaces:**
- Produces:
  - `interface DayWeather { precipitationMm: number; maxTempC: number | null; isRainy: boolean }`
  - `interface WeatherSource { getDay(date: string): Promise<{ weather: DayWeather; raw: unknown } | null> }`
  - `AemetWeatherSource` hace dos pasos con `fetch`:
    1. `GET https://opendata.aemet.es/opendata/api/valores/climatologicos/diarios/datos/fechaini/{date}T00:00:00UTC/fechafin/{date}T23:59:59UTC/estacion/6325O` con la cabecera `api_key`;
    2. `GET` del campo `datos`.
  - Devuelve `null` sin clave, con estado HTTP distinto de 200, con `estado` distinto de 200 en el JSON o si falta el día.
  - `parseAemetNumber(value: string): number`: `"Ip"` → 0 y `"1,4"` → 1.4.
  - `applyRainShift(config: ScenarioConfig, weather: DayWeather, shift: Factor): ScenarioConfig`: con lluvia, mueve `shift.value` (supuesto declarado, inicial 0,15) de la parte de `walk` y `bike` de `modalSplit` a `bus` y `own_car` a partes iguales, y la suma sigue siendo 1.
  - `rerunWithoutWeather()` vuelve a simular los `no_weather` cuando ya hay clave y deja `isRerun: true`.

- [ ] **Step 1: Tests:**
  - `parseAemetNumber('Ip')` es 0 y `parseAemetNumber('1,4')` es 1.4;
  - con 401, 429 o un día que falta, `getDay` devuelve `null` y el día queda `no_weather`;
  - con 3,2 mm, `isRainy` es `true` y el reparto modal sigue sumando 1;
  - `rerunWithoutWeather` solo toca los `no_weather`.
- [ ] **Steps 2-4:** FAIL, implementar y PASS. `fetch` se sustituye en los tests; nunca se llama a AEMET de verdad.
- [ ] **Step 5: Commit:** `feat(sim): read the day's weather from AEMET OpenData`.

---

## PR 4 · Panel «Día a día»

### Task 8: Pestaña «Día a día» e interruptor

**Files:**
- Create: `frontend/src/app/features/admin/simulation/daily/admin-daily-simulation.page.{ts,html,scss,spec.ts}` y `frontend/src/app/core/services/admin/daily-simulation.service.ts`
- Modify: `frontend/src/app/features/admin/admin.routes.ts`, `features/admin/simulation/admin-simulation.page.html` (pestaña), `features/admin/settings/admin-settings.page.html` (interruptor con `aria-label`, como en el #576), `public/i18n/es.json` y `en.json`, `docs/guia-estilos.html` (patrón de la serie diaria)

**Interfaces:**
- Consumes: la API de la Task 6.
- Produces, en la ruta `/admin/simulation/daily`:
  - aviso fijo `«Actividad sintética: no son datos de uso real»`;
  - serie de `vehiclesAvoidedPct`, `requestsCoveredPct` y `averageOccupancy` por fecha, con los días `empty` y `no_weather` marcados y la lluvia con un icono;
  - al elegir un día, su perfil (cada factor con su fuente o «supuesto»), los ajustes usados, los retrasos y la lista de viajes paginada;
  - botón «Borrar el historial sintético» con confirmación.
  - La carga por fecha va en `resource()`.

- [ ] **Step 1: Specs:**
  - pinta el aviso;
  - un día `empty` sale con su motivo;
  - un factor sin fuente sale como «Supuesto»;
  - borrar pide confirmación y recarga.
- [ ] **Steps 2-4:** FAIL, implementar y PASS (`npx ng test --watch=false --include=...`).
- [ ] **Step 5: El autor la ve en 4200 antes de seguir** (regla «validar la pantalla antes de los tests»). Después, axe a mano.
- [ ] **Step 6: Commit:** `feat(admin): show the daily simulation history`.

---

## PR 5 · Sugerencias supervisadas

### Task 9: Sugerencias, reglas y su máquina de estados

**Files:**
- Create: `backend/src/modules/digital-twin/suggestions/twin-suggestion.entity.ts`, `twin-suggestion-status.ts`, `suggestion-rules.ts`, `twin-suggestions.service.ts`, `twin-suggestions.controller.ts` y la migración `1804520000000-AddTwinSuggestions.ts`
- Modify: `backend/src/events/domain-event-type.ts` (`twin_suggestion.accepted` y `twin_suggestion.dismissed`), `docs/api/errors.md` y `docs/api/openapi.json`
- Modify: `simulation.module.ts`, que exporta `DailySimulationService.getRecentDays(n)` para que el gemelo no lea las tablas de la simulación
- Test: un spec por fichero y `backend/test/twin-suggestions.e2e-spec.ts`

**Interfaces:**
- Produces:
  - Tabla `twin_suggestions`, con:
    - `id`, `rule` (`delay_threshold` | `seats_per_request` | `time_window`) y `target` (`platform` | `simulation`);
    - `settingName`, `currentValue` y `proposedValue` (jsonb);
    - `evidence` (jsonb: días, cifras y el texto «Sale de la simulación diaria»);
    - `status`, `decidedBy`, `decidedAt` y `createdAt`;
    - como mucho una `pending` por regla.
  - `canTransition(from, to)` con tests de las 16 combinaciones.
  - `evaluateRules(days: DailyDaySummary[], settings: PlatformSettings): SuggestionDraft[]`, una función pura con umbrales fijos y comentados:
    - **`delay_threshold`:** si en ≥ 60 % de los avisos el pasajero subió igual, propone `threshold + 2` (tope `MAX_DELAY_THRESHOLD_MIN`). Si se quedaron sin plaza por retraso más del 5 % de los cubiertos, propone `threshold − 2` (mínimo `MIN_DELAY_THRESHOLD_MIN`).
    - **`seats_per_request`:** si ≥ 20 % de los `no_seats` eran grupos, propone `+1` (tope `MAX_SEATS_PER_REQUEST`).
    - **`time_window`:** si `out_of_window` es ≥ 30 % de los no cubiertos, propone `timeWindowMin + 10` en la simulación.
  - Tras cada día nuevo, `TwinSuggestionsService.refresh()` evalúa los últimos 14 días, crea las nuevas y pasa a `expired` las `pending` que la regla ya no propone.
  - `POST /api/admin/twin-suggestions/:id/accept`:
    - con `target` `platform`, llama a `SettingsService.update(adminId, { [settingName]: proposedValue })`;
    - con `target` `simulation`, guarda el parámetro en el escenario diario;
    - registra el evento, todo en una transacción y con la fila bloqueada.
  - `POST /api/admin/twin-suggestions/:id/dismiss` y `GET /api/admin/twin-suggestions?status=` (paginado).
  - Aceptar o descartar una que no está `pending` da `409 TWIN_SUGGESTION_NOT_PENDING`.

- [ ] **Step 1: Tests:**
  - cada regla, con su caso a favor, su caso en contra y su tope;
  - las 16 transiciones;
  - aceptar una de plataforma cambia `delayThresholdMin` y los días siguientes se simulan con el nuevo valor;
  - aceptar dos veces da 409;
  - un pasajero recibe 403.
- [ ] **Steps 2-4:** FAIL, implementar y PASS.
- [ ] **Step 5: Commit:** `feat(dt): propose supervised setting changes from simulated days`.

### Task 10: «Sugerencias del gemelo» en el panel

**Files:**
- Create: `frontend/src/app/features/admin/digital-twin/suggestions/admin-twin-suggestions.page.{ts,html,scss,spec.ts}`
- Modify: rutas, la pestaña en Gemelo digital, i18n y la guía de estilos

**Interfaces:**
- Consumes: la API de la Task 9.
- Produces: una tarjeta por sugerencia con:
  - el valor actual → el propuesto;
  - su evidencia en texto («En 9 de 14 días…») y la marca «Sale de la simulación diaria»;
  - **Aceptar** (con confirmación si cambia la app real) y **Descartar**;
  - el historial de las decididas.

- [ ] **Step 1: Specs:**
  - una sugerencia de la app real pide confirmación;
  - tras aceptarla, sale en el historial;
  - sin pendientes, el estado vacío.
- [ ] **Steps 2-4:** FAIL, implementar y PASS. **Step 5:** el autor la ve, y después axe.
- [ ] **Step 6: Commit:** `feat(admin): review twin suggestions`.

---

## Fuera de los PR (local)

- `pendientes-memoria.md`, anotar:
  - el RF nuevo (con su MoSCoW, para comprobarlo con Javi);
  - el capítulo 10: el gemelo con persona en el bucle;
  - el capítulo 11: el historial es sintético y no es evidencia de HE1;
  - DP-06: las fuentes por fecha, el efecto de la lluvia y los retrasos como supuestos.
- `CHANGELOG.md` en cada PR, con su número.
