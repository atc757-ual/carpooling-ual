# Demo: viajes de ejemplo y un viaje en curso

Para grabar el vídeo y sacar capturas con datos que no son de nadie. **Solo en desarrollo, nunca en producción.**

La demo usa su propia base de datos, `carpooling_demo`, en el mismo PostgreSQL que la normal. La base de datos de siempre no se toca. Por eso los viajes de la demo tampoco entran en el gemelo digital ni en las copias que usan las simulaciones.

Mientras corre cualquier comando de la demo:
- el correo va a memoria y el SMTP externo está apagado;
- no hay notificaciones push;
- se admite una posición del conductor cada 3 s.

Así la demo no escribe a nadie, aunque las cuentas usen direcciones `@ual.es`.

## Comandos (en `backend/`)

| Comando | Qué hace |
|---|---|
| `npm run demo:setup` | Borra y crea `carpooling_demo` con las migraciones. Siembra 1000 conductores con su vehículo, cada uno con su ida y vuelta de 1 a 4 de 5 días laborables (unos 5000 viajes), desde Almería y 11 poblaciones de alrededor, con llegadas de 7:45 a 18:00 y vueltas de 13:00 a 21:00. Añade también el viaje de hoy de Carlos (Aguadulce → P1), con Pablo ya aceptado. Todo pasa por los servicios de la app, con sus reglas: los días se publican con «publicar varios días», que activa el administrador de la demo. Tarda unos 5 minutos. |
| `npm run demo:dev` | El backend de siempre, conectado a la base de la demo. Usa el mismo puerto: para antes tu `npm run dev`. |
| `npm run demo:drive` | Pone en marcha el viaje de Carlos y mueve el coche por su ruta (ver abajo). |

Opciones de `demo:setup`:
- `--drivers=1000`: cuántos conductores, entre 1 y 5000.
- `--start=AAAA-MM-DD`: primer día de la semana de la demo, entre mañana y 21 días desde hoy. Por defecto, mañana. Sirve para saltarse festivos.

El azar va con una semilla fija: la misma demo cada vez, con las mismas opciones. Un viaje que la app no acepta, por ejemplo uno fuera de la zona de servicio, se salta y se cuenta al final.

Opciones de `demo:drive`:
- `--step=200`: metros que avanza el coche en cada posición.
- `--interval=3`: segundos entre posiciones; 3 como mínimo.

Con los valores por defecto, el viaje de Aguadulce dura unos 5 min.

Para quitar la demo, basta con volver a `npm run dev`. Si quieres borrar también la base, ejecuta `DROP DATABASE carpooling_demo;`. Para empezar de nuevo, `npm run demo:setup`.

## Cuentas

La contraseña de todas es `demo-ual-2026`.

| Cuenta | Para qué |
|---|---|
| `demo.pasajera@ual.es` (Lucía) | La pasajera con la que se graba |
| `demo.conductor0001@ual.es` (Carlos) | El conductor del viaje de hoy |
| `demo.pasajero@ual.es` (Pablo) | Ya va en el viaje de hoy (sin pasajeros no se puede iniciar) |
| `demo.conductor0002@ual.es` … `demo.conductor1000@ual.es` | Los demás conductores |
| `demo.admin@ual.es` | Administrador principal de la demo, para enseñar el panel |

## Buscar con muchos resultados

Buscar solo enseña los viajes cuya ruta pasa a menos de lo que se aparta el conductor (300 m por defecto) y que llegan en el margen de la hora. Para ver muchos, busca desde **Plaza Puerta de Purchena (Almería)**, ida al campus, a las 9:00 de cualquiera de los días de la demo: una parte de los conductores sale de allí. Desde otras direcciones de Almería y de las poblaciones también salen viajes, aunque menos.

## Grabar el viaje en curso

1. `npm run demo:setup`, el mismo día de la grabación. El viaje de hoy sale algo más de una hora después (65 min); la plataforma pide al menos 30 min de antelación.
2. Para tu `npm run dev` y arranca `npm run demo:dev`. El frontend no cambia.
3. Entra como Lucía. Busca el viaje de Carlos de hoy (Aguadulce → Campus) y pide plaza.
4. `npm run demo:drive`. El comando:
   - acepta la solicitud de Lucía;
   - adelanta la salida a dentro de un minuto, solo en la base de la demo, porque la plataforma no deja iniciar un viaje hasta 10 min antes de su salida;
   - inicia el viaje y mueve el coche hasta el campus.

   Lucía lo ve acercarse con los minutos que faltan.
5. Al llegar, termina el viaje desde la cuenta de Carlos, o vuelve a montar la demo.

Si el viaje ya está en marcha, `demo:drive` solo sigue moviendo el coche desde el origen.

## Si algo falla

- **«No demo driver… run demo:setup»:** no existe la base de la demo, o se borró. Ejecuta `npm run demo:setup`.
- **«The demo trip is not active»:** el viaje de hoy ya terminó o se canceló. Ejecuta `npm run demo:setup`.
- **«La base de la demo no se creó con las migraciones de esta copia del código»:** `demo:dev` compara las migraciones de la base con las del código y no arranca si no coinciden. Pasa al montar la demo desde una rama y arrancarla desde otra copia, más vieja o más nueva. El mensaje dice qué migraciones faltan o sobran. Ejecuta `npm run demo:setup` desde la copia con la que vas a arrancar: borra y crea de nuevo la base de la demo.
- **OSRM:** las rutas salen del OSRM de `OSRM_URL` (por defecto `http://localhost:5000`). Sin él, la publicación usa la ruta aproximada.
