# Simulación diaria con datos documentados (diseño, 09/12/2026)

Estado: **borrador para validar con el autor y después con Javi.** No se construye nada hasta aprobarlo.

## Por qué

El MVP no tendrá usuarios reales hasta que se lance una versión aceptada. Sin actividad, el gemelo vivo no tiene nada de lo que aprender y solo se lanzan simulaciones a mano. La idea del autor: **un proceso aparte que simula un día al día**, con una semilla por fecha y los datos documentados más cercanos a la realidad, y que **deja registro de cada viaje y de los resultados**. Con ese historial:

- se enseñan las métricas de lo procesado y su **evolución diaria**;
- el gemelo **propone mejoras supervisadas** (el administrador las acepta o las descarta).

## Objetivos

1. Un «día simulado» por fecha, reproducible (misma fecha → mismo resultado).
2. Cada día parte de **fuentes documentadas**: calendario académico, festivos, día de la semana (extrapolado del wifi) y el tiempo real de AEMET.
3. Registro de **cada viaje** y del **resumen del día**.
4. Serie diaria en el panel.
5. Sugerencias supervisadas con su evidencia.
6. Todo **declarado como sintético** y **apagable** con un interruptor antes de las pruebas con usuarios reales.

## No objetivos

- No toca la app: ni usuarios, ni viajes, ni `events`, ni correos, ni push. Corre en el worker de simulación.
- No es evidencia de HE1: el contraste del 15 % y el 70 % sigue siendo con las 30 réplicas de S0–S5.
- Sin recorridos GPS por viaje (millones de filas sin valor para las métricas).
- Sin aprendizaje automático: las sugerencias son reglas y estadísticas, explicadas.

## Anti-objetivos (sería un fracaso aunque funcione)

- Presentar el historial como datos reales o como prueba de la hipótesis.
- Que una sugerencia cambie algo sin que un administrador la acepte.
- Un parámetro sin fuente ni marca de supuesto.

## Enfoques considerados

| Enfoque | Qué es | Por qué no / por qué sí |
|---|---|---|
| Viajes sintéticos por la API en tiempo real | usuarios generados que publican, piden plaza, inician y envían posiciones | Descartado: servidor encendido 24 h (hoy es el portátil con ngrok), no se pueden crear días pasados, ensucia las tablas y dispara correos, push y avisos |
| **Un día simulado en el worker (elegido)** | una réplica por fecha, con su semilla y sus fuentes, que guarda cada viaje | No necesita servidor 24 h (los días que faltan se rellenan al arrancar), reutiliza el motor y el emparejamiento y no toca la plataforma |
| Solo cifras agregadas por día | como hoy `simulation_results`, sin cada viaje | Descartado: el autor quiere el registro de cada viaje |

Fuentes por día: el autor eligió **calendario + tipo de día + AEMET**, y extrapolar desde el wifi del miércoles (no hay más días de wifi; lo pidió Javi).

## Diseño

### 1. El perfil de cada fecha (fuente de verdad)

Un fichero versionado, `simulation/calendar/2026-2027.json`, con cada fecha del curso:

- `dayType`: `lectivo`, `examenes`, `no_lectivo`, `festivo`, `fin_de_semana`;
- `source`: la referencia (calendario académico UAL 2026/27, BOJA de festivos de Andalucía, festivos locales de Almería).

Y un fichero de factores, `simulation/calendar/day-factors.json`, cada uno con `value`, `source` y `isAssumption`:

- **Asistencia por día de la semana** (lunes a viernes) respecto al miércoles del wifi (04/11/2026, factor 1,0). Propuesta del constructor: sacarla de las horas de clase por día de los horarios oficiales de grado (fuente documentada). Si no se puede, supuesto declarado (p. ej. viernes 0,7) probado en la sensibilidad.
- **Exámenes:** asistencia y curva de llegadas (concentrada en las franjas de examen). Supuesto declarado.
- **No lectivo:** solo personal y una parte de estudiantes (biblioteca). Supuesto declarado.
- **Festivo y fin de semana:** no se simula (día vacío en la serie, con su motivo).

La **semilla** sale de la fecha (`20261209`). Se guarda con el día, junto con la versión de los dos ficheros.

### 2. El tiempo del día (AEMET OpenData)

- Estación **Almería Aeropuerto (6325O)**. Clave de API del autor en `.env` (`AEMET_API_KEY`), nunca en el repositorio. Sin clave, el día se simula «sin dato de tiempo» y queda marcado.
- Se simula **el día anterior**, para tener el tiempo observado: precipitación del día y temperatura máxima.
- **Efecto:** con lluvia (≥ 1 mm), una parte de quien iba a pie o en bici pasa a coche o bus, y sube la demanda de plaza. El porcentaje sale de la literatura (fuente citada) y se prueba en la sensibilidad.
- La respuesta de AEMET se guarda tal cual con el día (trazabilidad) y no se vuelve a pedir.
- **La clave aún no ha llegado (09/12/2026).** Hasta entonces, los días quedan como `sin_tiempo`. Cuando llegue, se vuelven a simular solo esos días con los valores climatológicos diarios de AEMET (tienen histórico), y la nueva versión sustituye a la anterior, sin perder la marca de que se rehicieron.

### 3. La ejecución diaria

- **En el worker:** un trabajo al arrancar y una vez al día. Simula cada fecha que falte, desde la fecha de inicio que fije el autor hasta ayer, y ninguna dos veces.
- **Escenario:** el que se elija en el panel (por defecto S1) **con su S0 emparejado** (misma semilla), para tener los vehículos evitados.
- **Copia del gemelo vivo:** como en las réplicas (PR A), si la hay.
- **Interruptor** en Ajustes del panel, «Simulación diaria (sintética)», apagado por defecto. Apagarlo para el trabajo; los días ya guardados se quedan. Un botón aparte, «Borrar el historial sintético», con confirmación.

### 3b. Retrasos, con los ajustes reales de la app

El motor hoy no modela retrasos. Se añade:

- **Retraso de cada conductor simulado:** sale de una distribución (sin retraso la mayoría y una cola de retrasos de pocos minutos, más con lluvia). Es un **supuesto declarado**, con fuente si se encuentra (p. ej. puntualidad en carpooling o en tráfico urbano), y se prueba en la sensibilidad.
- **La simulación lee los ajustes reales de la plataforma** (`delayThresholdMin`, `maxSeatsPerRequest`) a través de lo que exporta el módulo de ajustes, sin tocar su tabla. Si el retraso estimado de una recogida pasa del umbral, el pasajero simulado recibe el aviso y puede dejar el viaje y buscar otro, con la misma regla del ciclo de vuelta (PR B, #471 y #472).
- Se guarda por día: cuántos avisos, cuántos dejaron el viaje, cuántos se reubicaron y cuántos se quedaron sin plaza por eso. Por viaje: el retraso simulado.
- El valor de los ajustes que se usó queda guardado con el día, para saber con qué umbral salió cada cifra.

### 4. Lo que se guarda (tablas del módulo de simulación)

- **`daily_simulation_days`**: fecha, semilla, tipo de día, factores aplicados, tiempo (y la respuesta de AEMET), versión de los ficheros, escenario y el resumen (vehículos, evitados, ocupación, cubiertos, minutos frente al bus, estados de los viajes, por franja), estado (`ok`, `sin_tiempo`, `vacio`, `fallido`) y duración.
- **`daily_simulation_trips`**: una fila por viaje simulado con conductor sintético (id del agente), pasajeros (ids y número), zona de origen (municipio), sentido, salida y llegada previstas y simuladas, desvío en minutos, plazas ofrecidas y ocupadas, y cómo acabó (lleno, con huecos, vacío, cancelado).
- **`daily_simulation_unmatched`** (o un recuento por motivo en el día): quién pidió plaza y no la consiguió, y por qué (sin conductor compatible, sin plazas, fuera de margen).

Estimación: unos pocos miles de filas al día con la población de 12 000; sin problema para PostgreSQL. Índice por fecha.

### 5. El panel

En Simulación, pestaña **«Día a día»**:

- la serie diaria de vehículos evitados, cubiertos y ocupación, con el tipo de día y la lluvia marcados;
- al elegir un día: su perfil (fuentes y supuestos), su resumen y la lista de viajes (paginada, TMF630);
- un aviso fijo: «Actividad sintética: no son datos de uso real».

Sigue la guía de estilos y el patrón de las gráficas del esquema del gemelo (#554).

### 6. Sugerencias supervisadas

- Unas pocas reglas leen la serie de los últimos N días (N = 14 por defecto) y crean una **sugerencia** con: qué cambiar, el valor actual, el propuesto, la evidencia (cifras y días) y la regla que la creó.
- En el panel, «Sugerencias del gemelo», cada una con **Aceptar** o **Descartar**. Aceptar aplica el cambio y deja constancia (quién, cuándo, y un evento `twin_suggestion.accepted`). Nada se aplica solo.
- Tabla `twin_suggestions` con su máquina de estados (`pendiente` → `aceptada` | `descartada` | `caducada`) y tests de todas las transiciones.
- **Qué puede cambiar una sugerencia (decidido por el autor, 09/12/2026): los ajustes reales de la plataforma** (`delayThresholdMin`, `maxSeatsPerRequest`) y los parámetros de la simulación. En el MVP no hay usuarios reales, así que cambiar la app con evidencia sintética no perjudica a nadie, siempre que lo acepte un administrador y quede declarado. Cada sugerencia de un ajuste real dice en su texto que sale de la simulación diaria. Al aceptarla, el cambio pasa por `SettingsService` como si lo hiciera el administrador desde Ajustes, y los días siguientes ya se simulan con el valor nuevo: la serie enseña el efecto.
- **Reglas iniciales (propuesta del constructor, que el autor revisa):**
  - **Umbral de aviso:** si la mayoría de los avisos fueron por retrasos que luego se recuperaron (el pasajero subió igual), proponer subirlo; si muchos pasajeros se quedaron esperando sin aviso más allá del umbral, bajarlo.
  - **Plazas por solicitud:** si una parte notable de quienes se quedan sin plaza son grupos que piden más de una, proponer subirlo (hoy 1, como la Universidad de Málaga).
  - **Margen horario de la simulación:** si muchas solicitudes se quedan sin plaza «fuera de margen», proponer ampliarlo en la simulación.
- **Cuando haya usuarios reales:** la simulación diaria se apaga y las reglas pueden leer las métricas reales (trabajo futuro).

## Restricciones del proyecto

- Monolito modular + worker: todo esto vive en `simulation/` (y la regla en `digital-twin/` si cambia ajustes); **no consulta las tablas de otros módulos**.
- APIs TMF630 con OpenAPI en el mismo PR, códigos de error en `docs/api/errors.md`.
- Migraciones por cada tabla; tests ≥ 80 %; Sonar (complejidad ≤ 15).
- PR pequeños (< 400 líneas): ficheros de calendario y factores → ejecución diaria y tablas → AEMET → panel «Día a día» → sugerencias.
- Memoria: nuevo RF (con MoSCoW, a decidir con Javi), sección en el capítulo 10 (el gemelo con persona en el bucle) y en el 11 (qué es y qué no es este historial), y DP-06 con las fuentes por fecha. Anotar en `pendientes-memoria.md`.

## Lo que queda al constructor

- La forma exacta de los JSON y del trabajo diario (temporizador del worker).
- Cómo se reparten los factores en el generador (`population.ts`, `campus-schedule.ts`).
- El efecto de la lluvia, con su fuente.
- Las horas de clase por día de la semana, si los horarios oficiales se pueden contar.

## Decisiones del autor (09/12/2026)

1. **Las sugerencias pueden cambiar los ajustes reales de la app**, con aceptación del administrador y declaradas como sintéticas; la simulación modela retrasos usando esos mismos ajustes (sección 3b).
2. **Fecha de inicio del historial: 02/12/2026**, el día en que se recibieron los datos de la UAL (el `.json` del wifi). El día del wifi es el miércoles 04/11/2026, que es la referencia de los factores (1,0).
3. **Clave de AEMET:** pedida, aún no recibida (sección 2).

## Pendiente

- Validarlo con **Javi**: el RF nuevo y su prioridad, que no compite con las 30 réplicas, y los supuestos nuevos (factores por día, efecto de la lluvia, distribución de retrasos).
