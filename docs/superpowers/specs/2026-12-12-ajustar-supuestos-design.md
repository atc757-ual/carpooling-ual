# Ajustar los supuestos de un escenario al lanzarlo

Diseño corto, aprobado por el autor el 12/12/2026 (opción B).

## Para qué

Probar combinaciones de supuestos desde el panel («¿y si la adopción fuera del 50 % con 30 min de margen?») sin tocar los escenarios de referencia. Cubre lo útil de la «parametrización libre de escenarios» (Podría, capítulo 6 de la memoria).

## Qué no hace

- No crea, edita ni borra escenarios: S0–S5 siguen fijos (RF-16).
- No sirve para contrastar HE1: una ejecución ajustada es **exploratoria**. Probar valores hasta llegar al 15 % no demuestra nada.
- No se combina con el análisis de sensibilidad, que ya varía un supuesto.

## Opciones

- **A. Dejarlo fuera:** no cuesta nada, pero no deja combinar supuestos.
- **B. Ajustar al lanzar (elegida):** un objeto `adjustments` opcional al lanzar una ejecución.
- **C. Escenarios propios guardados:** altas, ediciones, borrados y permisos, y deja cambiar los de referencia. Aporta poco más que B.

## Ajustes y límites

| Ajuste              | Límites                        | A quién afecta                                              |
| ------------------- | ------------------------------ | ----------------------------------------------------------- |
| `users`             | 100 a 50 000                   | Escenario y base                                            |
| `ownCarShare`       | 5 % a 100 %                    | Escenario y base; el resto de modos se reparte lo que queda |
| `adoptionRate`      | 5 % a 100 %                    | Escenario                                                   |
| `timeWindowMin`     | 5 a 60 min                     | Escenario; en S3 sustituye a su rango                       |
| `vehicleCapacity`   | 2 a 9 plazas, con el conductor | Escenario; en S4 sustituye a su lista                       |
| `cancellationRate`  | 0 % a 50 %                     | Escenario                                                   |
| `driverShare`       | 10 % a 60 %, de 5 en 5         | Escenario; el resto de quienes se apuntan va de pasajero    |
| `staffMorningShare` | 50 % a 100 %, de 5 en 5        | Escenario y base; el resto del personal va de tarde         |
| `baselineOccupancy` | 1 a 2, con dos decimales       | Escenario y base; solo los alumnos (el personal, 1,32)      |

`staffMorningShare` y `driverShare` se añadieron el 13/12/2026, para la sensibilidad de los turnos del personal (70/30 y 90/10; por defecto, 80/20) y del reparto entre conductores y pasajeros (20/80, 35/65 y 50/50; por defecto, 40/60). `baselineOccupancy` se añadió el 15/12/2026, para la sensibilidad de la ocupación sin la app: 1,2 (por defecto) y 1,3, de la DGT y el IDAE (2019), y 1,97, de la encuesta de la UAL (2010).

## Reglas

- La base tiene siempre la población del escenario ya ajustado.
- Un ajuste igual al valor del escenario no cuenta: si no queda ninguno, la ejecución es normal.
- Los ajustes se guardan con la ejecución (`scenario_config.adjustments`, sin migración), salen en la API (`adjustments`, `null` en una ejecución normal) y en el evento `simulation.requested`. Con la semilla y la configuración, la ejecución se puede repetir (RNF-06).
- Fijar una sola capacidad no consume números aleatorios: la población es la misma que sin el ajuste.

## Partes

1. **API:** DTO con límites, función pura que aplica los ajustes y campo en el recurso.
2. **Panel:** bloque «Ajustar supuestos» plegado en «Configurar ejecución» (S1–S5), «S1 ajustado» en el historial y, en los resultados, qué se cambió y el aviso de ejecución exploratoria.
