# Guía de despliegue

Pasos para poner en marcha el backend en un entorno nuevo (servidor de pruebas, demo o producción). Se ejecutan **en orden**; los comandos `npm run ...` se lanzan dentro de `backend/`.

## 1. Variables de entorno

Partir de [`.env.example`](../.env.example) y revisar en especial:

| Variable | Qué poner fuera de desarrollo |
| --- | --- |
| `DATABASE_URL` | La base de datos de ese entorno (nunca la de desarrollo) |
| `POSTGRES_PASSWORD` | Si la base de datos es el contenedor de `docker compose`: una contraseña **larga y aleatoria**, nunca la de `.env.example` (`carpooling_dev`), y la misma en `DATABASE_URL`. Se fija la primera vez que arranca el contenedor: cambiarla después exige cambiarla también dentro de PostgreSQL (`ALTER USER`) |
| `OSRM_URL` | La dirección del OSRM de ese entorno (p. ej. el contenedor del perfil `routing`, sección 5). Si no responde, el backend estima las rutas en línea recta y los desvíos salen peor |
| `JWT_SECRET` | Un valor **aleatorio y distinto en cada entorno**, de al menos 32 caracteres. Nunca el de `.env.example` ni uno del repositorio. Para generarlo: `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"` |
| `TOTP_ENCRYPTION_KEY` | Cifra los secretos del doble factor en la base de datos. Otro valor **aleatorio y distinto en cada entorno**, de al menos 32 caracteres y **diferente de `JWT_SECRET`** (se genera igual). Guardarla fuera del servidor: si se pierde o se cambia, ningún código vale y hay que quitar el doble factor a cada administrador (sección 3) |
| `ADMIN_TOTP_REQUIRED` | `true` (o sin indicar): los administradores no entran en el panel hasta activar el doble factor. `false` solo en los tests y en las pruebas de carga, que lo fijan por su cuenta |
| `API_DOCS_ENABLED` | `false` en producción si la documentación interactiva no debe ser pública; `true` en desarrollo y en la demo |
| `CALIBRATION_SYNTHETIC` | `false` en producción (el informe de calibración solo con datos reales); `true` en la demo, para que los días sin recogidas salgan con cifras sintéticas, marcadas |
| `ALLOWED_EMAIL_DOMAINS` | Los dominios de la UAL (`ual.es,inlumine.ual.es`) |
| `MAIL_TRANSPORT` | `smtp` (envío real). `memory` solo en los tests: no envía nada |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | El servidor de correo de ese entorno (p. ej. el de la UAL o un proveedor): `SMTP_PORT=465` con `SMTP_SECURE=true`, o `587` con `false` (STARTTLS). **Nunca** el Mailpit de desarrollo (`localhost:1025`): los usuarios no recibirían el código |
| `SMTP_USER`, `SMTP_PASSWORD` | Las credenciales del servidor SMTP (los dos o ninguno). Son secretos: solo en el `.env` del servidor, nunca en el repositorio |
| `MAIL_FROM` | Un remitente del dominio del servidor SMTP, p. ej. `Carpooling UAL <no-reply@ual.es>`; si no, muchos servidores rechazan o marcan como spam los correos |
| `EXTERNAL_SMTP_*`, `EXTERNAL_MAIL_FROM` | Solo para **probar** los correos con un servidor real (p. ej. Gmail con una contraseña de aplicación) mientras el de siempre sigue siendo Mailpit; en un servidor con su SMTP real, vacías. Con `EXTERNAL_SMTP_HOST`, `EXTERNAL_MAIL_FROM` es obligatoria. El administrador lo enciende y lo apaga en Ajustes → «Correos» (empieza apagado), añade allí las únicas direcciones que reciben por él (empieza sin ninguna). La contraseña es un secreto: solo en el `.env` |
| `PUBLIC_WEB_URL` | La dirección HTTPS pública de la app web (p. ej. `https://carpooling.ual.es`), sin barra final: la usan los enlaces de los correos del viaje («Ver tu plaza» al confirmarse la plaza y «Valorar» al terminar). Si falta, apuntan a `http://localhost:4200` y no funcionan fuera del equipo de desarrollo |
| `SUPPORT_EMAIL` | El buzón del equipo de soporte, que recibe los mensajes de «Ayuda y soporte» y responde al correo del usuario (p. ej. `soporte@ual.es`). Sin ella, llegan a `soporte@carpooling-ual.local` y en producción se pierden |
| `SMS_TRANSPORT` | En desarrollo y demo sin coste, `mailpit` (guarda el SMS en Mailpit con `X-Tags: SMS`); en tests, `memory`. **Pendiente para producción:** conectar el transporte del proveedor real de SMS cuando se contrate |
| `FIREBASE_SERVICE_ACCOUNT_PATH` | La ruta del JSON de la cuenta de servicio de Firebase (Configuración del proyecto → Cuentas de servicio → Generar nueva clave privada). **Es un secreto:** fuera del repositorio y con permisos solo para el usuario del servidor. Sin ella no se envían notificaciones push (los avisos siguen dentro de la app) |
| `PUSH_TRANSPORT` | Opcional: `fcm` (con la cuenta de servicio), `disabled` o `memory` (tests). Si se deja vacío, `fcm` con cuenta de servicio y `disabled` sin ella |
| `SMS_OTP_DOMAIN` | El dominio público de la app (p. ej. `carpooling.ual.es`) para que el móvil rellene el código por WebOTP (`@<dominio> #123456`); dejar vacío si no aplica |
| `LOG_FORMAT` | `json` en el servidor (una línea JSON por mensaje, para Loki y Grafana: sección 8); `text` en desarrollo |
| `GRAFANA_ADMIN_PASSWORD` | Si se usa la observabilidad (sección 8): una contraseña propia, nunca la de por defecto (`admin`) |

Si `JWT_SECRET`, `TOTP_ENCRYPTION_KEY` o `DATABASE_URL` faltan o no son válidas, el servidor no arranca y explica por qué. Lo mismo con una configuración de correo incompleta (p. ej. `SMTP_USER` sin `SMTP_PASSWORD`).

Sin un servidor SMTP que funcione, el registro sigue funcionando pero **nadie recibe el código** y no puede iniciar sesión: comprobarlo en el paso 4.

## 2. Base de datos

    npm run migrate

Aplica las migraciones pendientes. Entre ellas van los escenarios de simulación S0–S5, así que el panel puede lanzar simulaciones sin más datos, y las preguntas frecuentes iniciales. Las migraciones crean las extensiones `postgis`, `citext` y `unaccent`: el usuario de la base de datos tiene que poder crearlas (basta con que sea su propietario; `unaccent` y `citext` son extensiones de confianza). **No** ejecutar `npm run seed` fuera de desarrollo: carga usuarios de prueba con la contraseña `carpooling`.

## 3. Primer administrador (solo la primera vez)

El perfil de administrador no se puede pedir en el registro (RF-01): el primero se crea en el despliegue.

    npm run create-admin -- --email=nombre@ual.es --first-name=Nombre --last-name="Apellido1 Apellido2"

- Genera una **contraseña aleatoria** y la muestra **una sola vez**: guardarla en ese momento en un gestor de contraseñas.
- El correo debe ser de un dominio permitido (`ALLOWED_EMAIL_DOMAINS`).
- Queda como **administrador principal**: el único que da o quita el perfil de administrador, cambia los perfiles de otro administrador o inhabilita su cuenta (RF-25). Solo hay uno.
- Si ya existe un administrador, no hace nada: los siguientes los asigna el principal desde el panel.
- La primera vez que entra en el panel tiene que activar el **doble factor**: un código que llega a su correo y una app autenticadora (Google Authenticator, Microsoft Authenticator, Aegis…) y guardar sus 8 códigos de recuperación. Por eso **el correo tiene que funcionar antes** (variables `SMTP_*`) y la dirección del administrador, existir: sin ese código no entra en el panel. El reloj del servidor tiene que estar en hora (NTP): los códigos cambian cada 30 segundos.

**Para cambiar de administrador principal** (por ejemplo, si deja la organización), solo desde el servidor y a otro administrador activo. El anterior sigue siendo administrador, y el principal no puede eliminar su cuenta sin hacerlo antes:

    npm run set-principal-admin -- --email=nombre@ual.es

**Al actualizar desde una versión sin administrador principal**, la migración nombra al administrador activo al que nadie le dio el perfil desde el panel (si hay varios, el de la cuenta más antigua). Comprobar en el panel, en Usuarios, quién sale como «Administrador principal» y, si no es quien debe, cambiarlo con el mismo comando.

**Si un administrador pierde el móvil y los códigos de recuperación**, el principal se lo restablece desde su ficha del panel («Restablecer doble factor»), tras comprobar que es esa persona. Entra entonces con su contraseña y lo vuelve a activar con otro código de su correo. Si quien los pierde es el **principal**, solo se puede desde el servidor:

    npm run reset-totp -- --email=nombre@ual.es

## 4. Arranque y comprobación

    npm run build
    npm run start:prod

- `GET /api/health` debe responder `200` con `"database": "up"`.
- Iniciar sesión con el administrador del paso 3 (`POST /api/auth/login`). Se crea con el correo ya verificado: no necesita el código del correo. Al entrar en el panel, activar el doble factor con el código que llega a su correo; al volver a iniciar sesión, pide el código de la app.
- Registrar una cuenta de prueba (`POST /api/auth/register`) y comprobar que **llega el correo con el código**. Si no llega, revisar las variables `SMTP_*` y el log del servidor (`Could not send the verification code`). Después, borrar esa cuenta.

## 5. Servicios externos de mapas

- **Rutas (OSRM, DP-02):** va en el propio servidor. La primera vez (y para actualizar el mapa), `bash scripts/osrm-prepare.sh` descarga el extracto de Andalucía de OpenStreetMap y lo procesa; después, `docker compose --profile routing up -d` y `OSRM_URL` apuntando a él. Comprobarlo con una búsqueda: si OSRM no responde, el backend sigue funcionando con rutas en línea recta.
- **Direcciones (CartoCiudad, IGN):** el backend lo llama directamente, sin clave. Hay que dejar salir el tráfico HTTPS hacia `www.cartociudad.es`. Su licencia exige citar «CartoCiudad cedido por © Instituto Geográfico Nacional» (la app ya lo muestra junto a las sugerencias).
- **Tiles del mapa (OpenStreetMap):** el navegador los pide a `tile.openstreetmap.org`, cuyo uso está limitado a tráfico moderado y con atribución (ya visible en el mapa). Para una demo vale; para un despliegue con usuarios reales, usar un servidor de tiles propio o un proveedor y cambiar `TILES_URL` en `location-modal.ts`.
- **Tiempo de AEMET OpenData (simulación diaria):** `AEMET_API_KEY` con la clave gratuita que se pide en https://opendata.aemet.es/centrodedescargas/altaUsuario (llega por correo). El backend pide los valores diarios de la estación de Almería Aeropuerto (6325O) a `opendata.aemet.es`: hay que dejar salir el tráfico HTTPS hacia ese dominio. AEMET publica cada día con unos días de retraso; mientras, el día simulado queda «sin tiempo» y se vuelve a pedir cada 6 h. Sin clave, la simulación diaria funciona igual, sin tiempo. La clave va solo en el `.env`, nunca en el repositorio.

## 6. Notificaciones push en la web

- **HTTPS obligatorio:** el navegador solo deja usar el *service worker* de las push (`push-sw.js`, en la raíz de la web) con HTTPS o en `localhost`.
- `push-sw.js` tiene que servirse desde la raíz del dominio (`/push-sw.js`) y **sin caché larga**, para que los navegadores recojan sus cambios.
- La configuración web de Firebase y la clave VAPID pública van en los `environment` del frontend (no son secretas). Si se cambia de proyecto de Firebase, hay que cambiarlas allí.
- **Comprobar:** en Mi perfil → Notificaciones, activarlas; con otra cuenta, pedir plaza en un viaje de la primera: le llega la push aunque tenga la pestaña cerrada (con el navegador abierto).

## 7. App Android (Capacitor)

La app nativa empaqueta el frontend (`frontend/www`) en `frontend/android/`. Hace falta Android Studio 2026.1.4 o posterior (trae el SDK, Java y `adb`) y JDK 21. Con Capacitor 9, la app se instala desde Android 8 (API 26) y se compila contra la API 37; se dibuja de borde a borde (bajo las barras del sistema) y respeta las zonas seguras con las variables `safe-area` de Ionic.

**Para probarla con el backend del ordenador** (emulador o móvil por USB):

    cd frontend
    npm run build:android          # ng build --configuration android + cap sync android
    adb reverse tcp:3000 tcp:3000  # el localhost:3000 del móvil es el del ordenador
    npx cap open android           # y lanzarla desde Android Studio

- **API:** en la app, `/api` (relativa) no llega al backend. La configuración `android` (`environment.android.ts`) usa `http://localhost:3000/api`, que con `adb reverse` llega al backend en marcha del ordenador (`npm run dev`). Las peticiones salen por CapacitorHttp: sin CORS.
- **HTTP sin cifrar:** solo la versión de depuración lo permite (`android/app/src/debug/AndroidManifest.xml`); la de publicación exige HTTPS.
- **Avatares con imagen** (los subidos desde el panel): la WebView (`https://localhost`) no carga imágenes por HTTP, así que con el backend del ordenador no se ven. Con el servidor en HTTPS, sí.
- **Para publicarla** hará falta otra configuración con la dirección HTTPS del servidor.
- **Enlaces que se comparten** (viaje en directo, plazas libres): en la app, el origen de la página es el de la WebView (`localhost`), así que se construyen con `publicWebUrl` de `environment.android.ts`. Hoy apunta a un túnel de Tailscale Funnel al `ng serve` del autor (provisional: solo funciona con el túnel y `ng serve` levantados, y `ng serve` debe admitir ese host en `allowedHosts`); al desplegar, cambiarla por la dirección HTTPS del servidor.
- **Ubicación en segundo plano** (`@capgo/background-geolocation`): mientras el conductor comparte su ubicación, un servicio en primer plano con la notificación «Compartiendo tu ubicación» sigue enviándola con la app minimizada o la pantalla bloqueada. No usa `ACCESS_BACKGROUND_LOCATION` (no hace falta justificarlo en Google Play). `capacitor.config.ts` activa `android.useLegacyBridge` y `CapacitorHttp` para que no se pare a los 5 min en segundo plano.
- **Notificaciones push** (`@capacitor/push-notifications`): necesitan el `google-services.json` de la app Android del proyecto de Firebase en `frontend/android/app/` (Consola de Firebase → Configuración del proyecto → Tus apps → Android, con el id `es.ual.carpooling`). Está en el `.gitignore`: cada equipo que compile la app lo descarga. Sin él, la app compila y las notificaciones salen como no disponibles (`PushSupportPlugin` comprueba si está antes de registrarse: el plugin de Capacitor llamaría a Firebase sin inicializar y Android cerraría la app). La release lo toma del secreto `GOOGLE_SERVICES_JSON` de *Actions*, el fichero en base64: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("rutagoogle-services.json")) | gh secret set GOOGLE_SERVICES_JSON`. Llegan al canal «Viajes y mensajes» (`trips`), con el icono `ic_stat_notify`. En el emulador, usar una imagen con Google Play.
- **Icono y splash:** el icono (adaptativo: el coche blanco del logo sobre el azul de la marca, `#1235FF`) se generó una vez desde `public/logo.png` en `res/mipmap-*` (`ic_launcher_foreground`, `ic_launcher` e `ic_launcher_round`). Si cambia el logo, hay que volver a generarlos (p. ej. con Image Asset de Android Studio). El splash es el nativo de Android (tema `AppTheme.NoActionBarLaunch`: el coche del logo y «Carpooling UAL» sobre el mismo azul, dibujados en vectorial en `res/drawable/splash_icon.xml` para que no se vean borrosos y, desde Android 12, animados en `res/drawable-v31/splash_icon.xml`; si cambia el logo o el nombre, hay que cambiar los dos a mano) y, con `@capacitor/splash-screen` (`launchAutoHide: false`), se queda hasta que la app pinta su primera pantalla (`SplashScreenPlugin`; como mucho 10 s).
- **Entrar con huella** (`@capgo/capacitor-native-biometric`): el correo y la contraseña se guardan en el Keystore con una clave que solo se usa tras la huella (`BIOMETRY_ANY`: siguen valiendo si se añade otra huella). En el emulador, dar de alta una huella en Ajustes → Seguridad (pide un PIN) y, cuando la app la pida, simularla con `adb -e emu finger touch 1`.
- **Permisos** (`android/app/src/main/AndroidManifest.xml`): se declaran todos los que usa la app, cada uno con su motivo, aunque algún plugin los traiga: ubicación (aproximada y precisa), servicio en primer plano de ubicación y `WAKE_LOCK` (posición con la pantalla bloqueada, sin `ACCESS_BACKGROUND_LOCATION`), notificaciones (`POST_NOTIFICATIONS`, Android 13+) y huella (`USE_BIOMETRIC`). Si se añade un plugin que pide un permiso nuevo, se declara también ahí.
- **Comprobar en el móvil o el emulador:** que el icono y el splash salen con el logo, sin pantalla en blanco al abrir la app, que pide el permiso de ubicación y el de notificaciones, que al activar «Notificaciones» en Mi perfil llega la push de una solicitud con la app cerrada y que, al pulsarla, abre su pantalla, que aparece la notificación al iniciar un viaje y que el mapa del pasajero sigue moviéndose con la pantalla del conductor bloqueada. Para la huella: que tras entrar con la contraseña se ofrece, que al cerrar sesión «Entrar con huella» vuelve a entrar y que desde Mi perfil se desactiva.

## 8. Observabilidad: logs, Loki y Grafana

El backend escribe un log JSON (`LOG_FORMAT=json`) con una línea por petición (método, patrón de la ruta, estado, duración en ms y `X-Request-Id`; nunca la URL con sus identificadores ni el cuerpo). El perfil `observabilidad` de `docker compose` lo recoge y lo muestra:

- **Alloy** lee los ficheros `logs/*.log` de la raíz del repositorio y los envía a Loki con las etiquetas `app`, `level` y `context`.
- **Loki** los guarda **7 días** (`observability/loki.yaml`).
- **Grafana** (http://localhost:3001, solo desde el propio equipo) trae ya la fuente de datos y el panel **«API del backend»** (carpeta «Carpooling UAL»): peticiones, errores 4xx y 5xx y p95 por ruta (RNF-01, RNF-07), y los mensajes de error.

**Arrancarlo:**

    docker compose --profile observabilidad up -d
    cd backend
    npm run build
    LOG_FORMAT=json npm run start:prod >> ../logs/backend.log 2>&1

En un servidor, el servicio del sistema que arranque el backend (p. ej. systemd con `StandardOutput=append:/ruta/al/repo/logs/backend.log`) escribe en ese fichero, y `logrotate` lo rota (con `copytruncate`). Grafana no se publica en Internet: se llega por un túnel SSH (`ssh -L 3001:localhost:3001 servidor`) o detrás de Nginx con autenticación, y con `GRAFANA_ADMIN_PASSWORD` propia.

## 9. Nginx: HTTPS y cabeceras de seguridad

Nginx va delante de todo (RNF-04): sirve el frontend compilado, pasa `/api` al backend, pone HTTPS y las cabeceras de seguridad y limita las peticiones por IP. La configuración está versionada en [`deploy/nginx/`](../deploy/nginx/) y no hace falta ninguna dependencia en la aplicación (sin `helmet`).

1. **Frontend:** `cd frontend && npm run build` y copiar `frontend/www` al servidor (p. ej. `/srv/carpooling/frontend/www`).
2. **Certificado** de Let's Encrypt: `sudo certbot certonly --webroot -w /var/www/certbot -d <dominio>` (renueva solo con el temporizador de certbot).
3. **Configuración:** copiar `deploy/nginx/carpooling.conf` a `/etc/nginx/conf.d/` y `deploy/nginx/carpooling-proxy.conf` a `/etc/nginx/snippets/`; cambiar `carpooling.example.org` por el dominio y, si hace falta, las rutas del certificado y del frontend.
4. `sudo nginx -t && sudo systemctl reload nginx`.

**Qué hace:**

- **HTTPS:** HTTP redirige a HTTPS; TLS 1.2 y 1.3 (configuración intermedia de Mozilla), HTTP/2 y sin la versión de Nginx en las respuestas.
- **Cabeceras** en todas las respuestas, también en las de la API y en los errores: `Strict-Transport-Security` (un año), `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` (solo la ubicación, y desde la propia app) y `Cross-Origin-Opener-Policy`.
- **CSP:** solo recursos propios, más los mosaicos del mapa (`tile.openstreetmap.org`) y Firebase (`*.googleapis.com`) para las notificaciones web. Ionic necesita estilos en línea (`style-src 'unsafe-inline'`); los scripts en línea no se permiten, salvo el único que mete el build de Angular (el que activa la hoja de estilos), por su hash. **Al actualizar Angular**, si la app se ve sin estilos y la consola del navegador muestra un error de CSP, recalcular el hash del `<script>` de `www/index.html` y cambiarlo en la configuración: `node -e "const h=require('fs').readFileSync('www/index.html','utf8');const s=/<script>([\s\S]*?)<\/script>/.exec(h)[1];console.log('sha256-'+require('crypto').createHash('sha256').update(s).digest('base64'))"`.
- **Límite por IP:** 20 peticiones/s a la API (con ráfagas de 40) y 10 logins por minuto (ráfaga de 5); al pasarse, `429`. Complementa el límite de intentos por correo del backend.
- **Caché:** los ficheros con hash en el nombre, un año; `index.html` y las rutas de la app, sin caché, para que una versión nueva llegue al momento.

**Comprobación:** las cabeceras, con `curl -sI https://<dominio>/`; la nota, con [Security Headers](https://securityheaders.com) o [Mozilla Observatory](https://developer.mozilla.org/en-US/observatory); y un escaneo pasivo de OWASP ZAP sobre el despliegue: `docker run --rm -t zaproxy/zap-stable zap-baseline.py -t https://<dominio>`. Guardar el informe como evidencia de RNF-04. En el navegador, la app no debe mostrar errores de CSP en la consola.

## 10. Copias de seguridad de la base de datos

`scripts/backup-db.sh` hace una copia completa con `pg_dump` (formato comprimido, con PostGIS) desde el contenedor `carpooling-db` y borra las de más de 14 días (`BACKUP_KEEP_DAYS`). Las deja en `backups/`, que está en el `.gitignore` y solo puede leer el usuario que las crea.

- **Cada noche**, con cron (desde la raíz del repositorio): `30 3 * * * cd /ruta/al/repo && bash scripts/backup-db.sh >> logs/backup.log 2>&1`.
- **Fuera del servidor:** copiar las copias a otro sitio (otro disco o un almacenamiento de la UAL), cifradas (p. ej. `gpg --symmetric`), para no perderlas con el servidor.
- **Restaurar** (sobre una base de datos vacía con el mismo usuario):

      docker exec -i carpooling-db pg_restore -U <POSTGRES_USER> -d <POSTGRES_DB> --no-owner --exit-on-error < backups/carpooling-<fecha>.dump

- **Probar la restauración** de vez en cuando en una base de datos aparte y comparar los recuentos (usuarios, viajes, eventos, migraciones): una copia que no se ha restaurado nunca no se sabe si sirve.
- **Datos personales:** una cuenta eliminada sigue en las copias hasta que caducan (14 días). Ese plazo debe constar en la Política de privacidad.

## 11. Releases automáticas (entrega continua)

El workflow `.github/workflows/release.yml` compila el backend, la web y la app Android y deja los tres ficheros listos, con su SHA-256 (`SHA256SUMS.txt`). No repite los tests: ya los pasan `backend-ci` y `frontend-ci` antes de cada merge.

| Fichero | Qué es | Cómo se usa |
|---|---|---|
| `carpooling-backend-<versión>.tar.gz` | `dist/` (compilado), `src/` y la configuración de TypeScript (`npm run migrate` y `create-admin` usan `ts-node`), `package.json` y `package-lock.json` | Descomprimir, `npm ci`, el `.env` de la sección 1, `npm run migrate` (la primera vez, también `npm run create-admin`, sección 3) y `npm run start:prod` |
| `carpooling-web-<versión>.zip` | La web compilada (`www/`) | Servirla con Nginx (sección 9) |
| `carpooling-<versión>-debug.apk` | La app Android de depuración, sin firma | Instalarla en el móvil (abajo) |

**Cuándo se lanza:**

- **Al subir una etiqueta `v*`** sobre `main` (p. ej. `git tag v0.9.0 && git push origin v0.9.0`, tras el PR `dev → main`): crea la release de GitHub con los tres ficheros y, como notas, el resumen de la versión (el párrafo entre `## [0.9.0]` y su primer `###` en el CHANGELOG) más el enlace al CHANGELOG completo de esa etiqueta; la sección entera no cabe en una release de GitHub (máximo 125 000 caracteres). Antes, pasar `[Unreleased]` a esa versión y escribir su resumen.
- **A mano**, en cualquier rama: *Actions → Release → Run workflow*. Los ficheros se descargan de la ejecución (*Artifacts*, 30 días), sin crear release. El campo «Dirección de la API» cambia la de la APK; vacío, la del túnel de Tailscale.

**La APK y la API.** La APK lleva grabada la dirección de la API. El workflow la cambia solo en su copia (el `environment.android.ts` del repositorio sigue con `localhost` para `adb reverse`, sección 7). Por defecto apunta al túnel de Tailscale Funnel del autor (`https://desktop-21d64ud.tailbe734c.ts.net/api`), que reenvía al `ng serve` del ordenador y este, `/api`, al backend. Para usarla:

1. En el ordenador: la base de datos, el backend (`npm run dev`), el frontend (`npm start`) y el túnel: `tailscale funnel --bg "http://[::1]:4200"` (`ng serve` escucha solo en la dirección local IPv6: con `4200` a secas, Tailscale va a `127.0.0.1` y da 502; queda activo hasta `tailscale funnel reset`; `tailscale funnel status` enseña la dirección).
2. En el móvil: descargar la APK (desde la release o el artefacto) y abrirla; Android pide permitir instalar apps de ese origen.
3. Funciona con wifi o con datos móviles, sin cable.
4. **El túnel (Tailscale Funnel):** publica el 4200 en una dirección HTTPS fija del equipo (`<equipo>.<red>.ts.net`), sin página de aviso para los navegadores. Se instala Tailscale, se inicia sesión y, en su consola web (*DNS*), se activan MagicDNS y los certificados HTTPS; la primera vez, `tailscale funnel` da un enlace para permitir Funnel en la red. `ng serve` debe admitir ese host en `allowedHosts` (el `angular.json` local de quien lo levanta). Tiene un límite de ancho de banda que Tailscale no publica; para un móvil de pruebas sobra. Sustituye al túnel de ngrok, cuyo plan gratuito se queda en 1 GB.

Es la APK de **depuración**: lleva el `google-services.json` del secreto `GOOGLE_SERVICES_JSON` (sin él, sale sin notificaciones push) y no tiene firma de publicación, por eso Android avisa de que la app es de un desarrollador desconocido al instalarla. Publicarla en Google Play exige firmarla y una dirección HTTPS propia del servidor (trabajo futuro).
