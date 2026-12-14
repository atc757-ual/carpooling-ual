# Administrador principal y restablecimiento del doble factor

Diseño del 14/12/2026, pendiente del visto bueno del autor.

## Por qué

- Un administrador que pierde el móvil y los códigos de recuperación no puede entrar. Hoy solo lo arregla `npm run reset-totp` en el servidor, o que otro administrador le quite el rol y se lo devuelva.
- Todos los administradores pueden lo mismo: cualquiera puede quitar el rol a otro, también al primero que se creó.

## Objetivo

Un **administrador principal**, uno solo, que es el único que gestiona a los demás administradores y restablece su doble factor.

**No se busca:** más niveles de permisos, que alguien active el doble factor por otro ni recuperar el acceso solo con la contraseña.

## Quién puede qué

| Acción                                                           | Principal | Otro administrador |
| ---------------------------------------------------------------- | --------- | ------------------ |
| Dar o quitar el rol de administrador                             | Sí        | No                 |
| Cambiar los perfiles (conductor, pasajero) de otro administrador | Sí        | No                 |
| Restablecer el doble factor de otro administrador                | Sí        | No                 |
| Inhabilitar la cuenta de otro administrador                      | Sí        | No                 |
| Dar o quitar conductor y pasajero a usuarios y a sí mismo        | Sí        | Sí                 |
| Inhabilitar la cuenta de un usuario                              | Sí        | Sí                 |
| Viajes, incidencias, simulación, ajustes y catálogos             | Sí        | Sí                 |

- **Inhabilitar a un administrador:** hoy no puede nadie sin quitarle antes el rol. El principal podrá hacerlo directamente; al habilitarlo de nuevo, conserva su rol.
- **Al principal no lo cambia nadie desde el panel,** ni él mismo: no puede quitarse el rol, inhabilitarse ni eliminar su cuenta sin traspasarlo antes.

## Cómo se marca al principal

- Columna `is_principal` en `admin_profiles`, con un índice que impide que haya dos.
- La recibe el primer administrador (`npm run create-admin`) y, en las bases que ya existen, el administrador activo al que nadie le dio el rol desde el panel (lo dice el registro de acciones); si hay varios, el de la cuenta más antigua. En el seed, `admin@ual.es`.
- Se traspasa solo en el servidor, a otro administrador activo: `npm run set-principal-admin -- --email=nombre@ual.es`.
- El permiso se comprueba en la base de datos, no en el token: tras un traspaso vale al momento.

## Restablecer el doble factor de un administrador

1. El principal abre la ficha del administrador y pulsa «Restablecer doble factor». Solo sale si esa cuenta lo tiene activado.
2. Escribe el motivo, obligatorio, y el panel le recuerda que confirme antes que es esa persona.
3. En una transacción se borran el secreto y los códigos, se cierran las sesiones y se guarda quién lo hizo y por qué. El afectado recibe un correo.
4. Al entrar con su contraseña, la app le obliga a registrarlo otra vez (`ADMIN_TOTP_REQUIRED`).

El rol, la cuenta y los viajes no cambian.

## Código por correo al activar el doble factor

Antes de enseñar el QR se pide un código de 6 cifras enviado al correo de la cuenta, además de la contraseña como hasta ahora. Se pide **siempre**: la primera vez, al cambiar de móvil y tras un restablecimiento. Así no hace falta un estado «restablecido» aparte, y protege igual después de `reset-totp`. Se reutiliza el servicio de códigos por correo que ya hay, con su caducidad y sus límites.

## Si quien pierde el móvil es el principal

De más a menos cómodo:

1. Uno de sus 8 códigos de recuperación.
2. Un segundo dispositivo: al activarlo, puede escanear el mismo QR con dos. La pantalla se lo aconsejará.
3. En el servidor, `npm run reset-totp -- --email=…`; después entra con su contraseña, escribe el código del correo y lo registra de nuevo.
4. Si ya no está en la organización, `npm run set-principal-admin` nombra a otro.

No hay un «lo he perdido» en la pantalla de entrada: quien tuviera su contraseña y su correo se haría con el panel entero. La última llave es el acceso al servidor.

## Alternativas

| Opción                                               | A favor                                 | En contra                                                |
| ---------------------------------------------------- | --------------------------------------- | -------------------------------------------------------- |
| A. Restablecer y entrar solo con la contraseña       | Menos trabajo                           | Con la contraseña robada, alguien se adelanta al dueño   |
| **B. Además, un código por correo (elegida)**        | También haría falta entrar en su correo | Un paso y una pantalla más                               |
| El principal, por su correo en la configuración      | Sin migración                           | Se cambia sin dejar rastro en la base y puede no existir |
| **El principal, con una marca en la base (elegida)** | La base garantiza que solo hay uno      | Una migración y un comando de traspaso                   |

## Reparto en PR

1. **Administrador principal:** migración, permisos, traspaso en el servidor y panel (etiqueta «Principal» y solo las acciones permitidas).
2. **Doble factor:** código por correo al activarlo y restablecimiento desde el panel, con la ayuda en la pantalla del código.

Pasarán de las 400 líneas recomendadas, por decisión del autor: cada uno se prueba y se usa completo, con commits separados para la API y las pantallas.

Cada uno con sus tests, la documentación de la API, `docs/reglas-de-negocio.md`, `docs/despliegue.md` y el CHANGELOG. Los textos, en español y en inglés.

## Para la memoria y para Javi

Cambia los permisos de RF-25 y la limitación del doble factor. No toca el gemelo ni la simulación.

## Decisiones de quien lo construye

Nombres de las rutas y de los errores, y el texto exacto de los avisos.
