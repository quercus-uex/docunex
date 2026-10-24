# Despliegue en producción

Guía para poner DocUNEx en marcha para todo el personal de la UEx: una imagen Docker, PostgreSQL, un
proceso que atiende la web y procesos _worker_ que hacen el trabajo pesado, con los ficheros cifrados
en disco y copias de seguridad diarias.

## Arquitectura

```
navegador ──HTTPS──▶ proxy inverso (nginx…) ──HTTP──▶ api (PROCESS_ROLE=api)
                                                        │  API /api/* + aplicación web compilada
                                                        │  encola trabajos (pg-boss)
                                                        ▼
                                                  PostgreSQL 18 ◀── LISTEN/NOTIFY ── worker × N
                                                        ▲                (PROCESS_ROLE=worker)
                                                        │                OCR, normalización,
                         volumen de ficheros ◀──────────┴─────────────── generación de expedientes
                         (cifrados, AES-256-GCM)
```

- **Una sola imagen** (`Dockerfile`) para todo: la API sirve también la aplicación web (`apps/web/dist`,
  con _fallback_ a `index.html` para las rutas de react-router; `/api` queda fuera).
- **`PROCESS_ROLE`** decide qué hace cada contenedor:
  - `api`: atiende HTTP y solo encola los trabajos. Aplica las migraciones al arrancar.
  - `worker`: solo procesa trabajos (`document.normalize` con OCR y `procedure.generate`) y las tareas
    de arranque sobre los datos (completar el análisis de documentos antiguos). No abre las rutas de la
    API: solo `GET /api/health` en su `PORT`, para el _healthcheck_. No aplica migraciones.
  - `all` (por defecto, para desarrollo): todo en un proceso.
- **Progreso de la generación**: el worker avisa con `NOTIFY docunex_generation` (solo el identificador
  del expediente) y la API, que escucha con `LISTEN`, relee el expediente de la base de datos y lo envía
  por SSE a quien lo esté siguiendo. Si se pierde la conexión de escucha, al reconectar relee todos los
  expedientes seguidos.
- **Trabajo pesado que sigue en la API**: subir varios ficheros con `combine=true` (`POST /documents`)
  convierte y une las imágenes/PDF dentro de la propia petición HTTP (mupdf/sharp). Ten en cuenta su
  memoria y su duración al dimensionar el contenedor `api` y los _timeouts_ del proxy.

## Requisitos

- Docker con Compose v2 (o Node ≥ 24.11 + pnpm 12 + PostgreSQL 18 para una instalación sin contenedores).
- Un proxy inverso con HTTPS delante (nginx, Traefik, Caddy…). La cookie de sesión es `Secure` en
  producción: sin HTTPS no se puede iniciar sesión (salvo `COOKIE_SECURE=false`, solo para pruebas).
- Memoria orientativa: `api` 512 MB–1 GB; cada `worker` 1–2 GB con `GENERATION_CONCURRENCY=1` y
  `DOCUMENT_CONCURRENCY=2` (cada generación de un expediente de 10 MB puede ocupar varios cientos de MB;
  cada worker de Tesseract, unos 100 MB); PostgreSQL 1 GB.

## Variables de entorno

| Variable                          | Obligatoria       | Por defecto                    | Descripción                                                                                                                  |
| --------------------------------- | ----------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                        | no                | `development` (`production` en la imagen) | En `production` exige `STORAGE_ENCRYPTION_KEY`, `APP_URL`, `SMTP_URL` y `MAIL_FROM`, sirve la web y activa `COOKIE_SECURE`. |
| `PORT`                            | no                | `3000`                         | Puerto HTTP (en el worker, solo para `/api/health`).                                                                         |
| `DATABASE_URL`                    | sí                |                                | `postgres://usuario:contraseña@host:5432/docunex`.                                                                           |
| `JWT_SECRET`                      | sí                |                                | Firma de las sesiones, mínimo 32 caracteres (`openssl rand -base64 48`). Cambiarlo cierra todas las sesiones.                |
| `SESSION_TTL_DAYS`                | no                | `7`                            | Duración de la sesión.                                                                                                       |
| `COOKIE_SECURE`                   | no                | `true` en producción           | Cookie de sesión solo por HTTPS.                                                                                             |
| `TRUST_PROXY`                     | no                | (desactivado)                  | `trust proxy` de Express tras el proxy inverso: `1` (un salto), `loopback`, una lista de redes…                              |
| `STORAGE_DIR`                     | no                | `./data/storage` (`/data/storage` en la imagen) | Directorio de los ficheros. Compartido entre `api` y `worker`.                                          |
| `STORAGE_ENCRYPTION_KEY`          | sí en producción  |                                | Clave AES-256 de los ficheros: 32 bytes en base64 (`openssl rand -base64 32`).                                               |
| `STORAGE_ENCRYPTION_KEY_PREVIOUS` | no                |                                | Claves anteriores (separadas por comas), solo para leer durante una rotación.                                                |
| `PROCESS_ROLE`                    | no                | `all`                          | `all`, `api` o `worker`.                                                                                                     |
| `GENERATION_CONCURRENCY`          | no                | `1`                            | Expedientes que genera a la vez cada proceso worker.                                                                         |
| `DOCUMENT_CONCURRENCY`            | no                | `2`                            | Documentos que normaliza y analiza a la vez cada worker (y workers de Tesseract que mantiene; se cierran tras 1 min sin uso). |
| `JOBS_STOP_TIMEOUT_SECONDS`       | no                | `110`                          | Segundos que espera un worker al pararse a que acaben sus trabajos. Algo menos que `stop_grace_period` (2 min en el compose). |
| `WEB_DIST_DIR`                    | no                | `apps/web/dist` en producción  | Aplicación web compilada que sirve la API.                                                                                   |
| `UEX_PCI_URL`                     | no                | web de la UEx                  | Página de convocatorias PCI.                                                                                                 |
| `APP_URL`                         | sí en producción  | `http://localhost:5173`        | Dirección pública de la web (`https://docunex.unex.es`): enlaces de los correos y vuelta del inicio de sesión único.         |
| `SMTP_URL`                        | sí en producción  |                                | Servidor de correo, `smtp://usuario:clave@servidor:587` (o `smtps://…:465`). Ver «Correo y cuentas».                          |
| `MAIL_FROM`                       | sí en producción  | `DocUNEx <no-responder@localhost>` | Remitente de los correos, p. ej. `"DocUNEx <no-responder@unex.es>"`.                                                     |
| `MAIL_DISABLED`                   | no                | `false`                        | `true` para arrancar en producción sin `SMTP_URL` a sabiendas: nadie podrá crear cuenta con contraseña ni recuperarla.        |
| `ALLOWED_EMAIL_DOMAINS`           | no                | `unex.es,alumnos.unex.es`      | Dominios exactos con los que se puede crear una cuenta (los subdominios hay que listarlos).                                  |
| `PRIVACY_CONTACT`                 | no                |                                | Correo de contacto que muestra el aviso de privacidad.                                                                       |
| `SUPPORT_EMAIL`                   | no                |                                | Correo que recibe un aviso de cada mensaje de «¿Algo no funciona?» (se leen también con `pnpm feedback:list`).              |
| `OIDC_ISSUER`                     | no                |                                | Inicio de sesión único (OpenID Connect): emisor del proveedor de identidad. Se activa con `OIDC_ISSUER` y `OIDC_CLIENT_ID`.  |
| `OIDC_CLIENT_ID`                  | no                |                                | Identificador del cliente registrado en el proveedor.                                                                        |
| `OIDC_CLIENT_SECRET`              | no                |                                | Secreto del cliente (si el proveedor lo exige).                                                                              |
| `OIDC_LABEL`                      | no                | `Entrar con tu cuenta de la UEx` | Texto del botón de inicio de sesión único.                                                                                 |

Con `compose.prod.yml`, los secretos van en `.env.prod` (plantilla en `.env.prod.example`); `NODE_ENV`,
`PORT`, `STORAGE_DIR`, `DATABASE_URL` y `PROCESS_ROLE` los pone el propio compose.

## Primer arranque

```bash
cp .env.prod.example .env.prod
# Rellena POSTGRES_PASSWORD, JWT_SECRET, STORAGE_ENCRYPTION_KEY (y guarda la clave aparte, ver abajo),
# APP_URL, SMTP_URL y MAIL_FROM (ver «Correo y cuentas»).
docker compose -f compose.prod.yml --env-file .env.prod up -d --build --wait
docker compose -f compose.prod.yml --env-file .env.prod ps   # db, api y worker "healthy"
```

La API escucha en `127.0.0.1:${HTTP_PORT:-3000}`; publica esa dirección con el proxy inverso.

### Correo y cuentas

Cada persona crea su cuenta con su correo de la UEx (`ALLOWED_EMAIL_DOMAINS`) y una contraseña, y la
confirma con el enlace que recibe por correo, escribiendo de nuevo esa contraseña. La recuperación de
la contraseña también va por correo. Por eso, en producción la API no arranca sin:

- **`APP_URL`**: la dirección pública con la que se entra (`https://docunex.unex.es`, sin barra final).
  Los enlaces de los correos apuntan ahí.
- **`SMTP_URL`**: el servidor de correo saliente de la UEx (pide al Servicio de Informática un buzón o
  relé para aplicaciones, p. ej. `smtp://usuario:clave@smtp.unex.es:587`; con TLS directo,
  `smtps://…:465`). Comprueba que los correos no acaban en spam (SPF/DKIM del dominio del remitente).
- **`MAIL_FROM`**: el remitente, p. ej. `"DocUNEx <no-responder@unex.es>"`.

Sin correo (`MAIL_DISABLED=true`) la API arranca, pero **nadie puede confirmar una cuenta nueva ni
recuperar la contraseña**: solo se entra con el inicio de sesión único o con usuarios creados con
`create-user` (abajo). Los correos que no se envían solo se anotan en el registro, sin sus enlaces.

**Inicio de sesión único (opcional)**: con `OIDC_ISSUER` y `OIDC_CLIENT_ID` (y `OIDC_CLIENT_SECRET` si el
proveedor lo exige) aparece el botón «Entrar con tu cuenta de la UEx». Registra en el proveedor de
identidad la dirección de vuelta **`APP_URL/api/auth/oidc/callback`** (p. ej.
`https://docunex.unex.es/api/auth/oidc/callback`). El proveedor debe dar un correo confirmado
(`email_verified`) de un dominio permitido. Si ya había una cuenta con ese correo, se vincula la
primera vez; si esa cuenta ya estaba vinculada a otra identidad del proveedor, no se cambia y se pide
a la persona que escriba a soporte.

### Crear el primer usuario

```bash
docker compose -f compose.prod.yml --env-file .env.prod exec api \
  node dist/cli/create-user.js --email persona@unex.es
# Pide la contraseña sin mostrarla; el mismo comando la cambia si el usuario ya existe.
```

(Fuera de Docker: `pnpm user:create`.)

### Proxy inverso (ejemplo con nginx)

```nginx
server {
    listen 443 ssl http2;
    server_name docunex.unex.es;
    # ssl_certificate …; ssl_certificate_key …;

    # Subidas: hasta 20 ficheros de 50 MB por petición (MAX_UPLOAD_FILES × MAX_UPLOAD_BYTES). Conviene
    # un límite menor si no se necesita tanto: toda la petición se lee en memoria en la API.
    client_max_body_size 200m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        # Subidas con combine=true y descargas grandes.
        proxy_read_timeout 300s;
        proxy_send_timeout 300s;
    }

    # Progreso de la generación (Server-Sent Events): sin búfer.
    location ~ ^/api/packages/[^/]+/events$ {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;
        proxy_read_timeout 1h;
    }
}
```

Con el proxy delante, pon `TRUST_PROXY=1` para que Express tome la IP real del cliente.

## Seguridad

- **Cabeceras** (helmet): `X-Content-Type-Options`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`,
  HSTS (si `COOKIE_SECURE`)… en todas las respuestas, y una CSP en las de la aplicación web: `script-src
  'self' 'wasm-unsafe-eval'` (WebAssembly de react-pdf), `style-src 'self' 'unsafe-inline'` (Mantine),
  `blob:` para las vistas previas de PDF (iframe, worker de compresión) y `data:` para imágenes y fuentes.
  Las respuestas de `/api` no llevan CSP, para que el visor de PDF del navegador abra los documentos.
- **Cuerpos**: JSON hasta 1 MB; los ficheros van por multer con sus propios límites.
- **Ficheros cifrados en disco** (ver la sección siguiente). La base de datos no se cifra en la
  aplicación: usa cifrado del disco/volumen del servidor si lo exige la política de la UEx.

## Cifrado de los ficheros y gestión de la clave

Los ficheros guardados (DNI, nóminas, IBAN… y los expedientes generados) se cifran con AES-256-GCM al
escribirlos. Cada fichero lleva una cabecera (`DUXENC`, versión, identificador de la clave y sal), una
clave propia derivada con HKDF de `STORAGE_ENCRYPTION_KEY`, y va por trozos de 64 KiB autenticados: se
sirve descifrándolo sobre la marcha y cualquier manipulación, truncado o clave equivocada da error. Los
ficheros sin la cabecera (anteriores al cifrado) se siguen leyendo tal cual.

**La clave es imprescindible**: sin ella no se puede leer ningún fichero ni ninguna copia de seguridad.

- Guárdala en un gestor de secretos o, como mínimo, en un sitio distinto de las copias (p. ej. el
  gestor de contraseñas del servicio, con dos personas con acceso). **Nunca** en el mismo archivo o
  disco que las copias, ni en el repositorio.
- `.env.prod` contiene la clave: protégelo (`chmod 600`) y no lo copies junto a las copias.

### Activar el cifrado en una instalación que ya tenía ficheros

1. Pon `STORAGE_ENCRYPTION_KEY` y reinicia: desde ese momento, lo nuevo se guarda cifrado y lo antiguo
   se sigue leyendo.
2. Cifra lo que ya había (se puede hacer con la aplicación en marcha y repetir sin riesgo):

   ```bash
   docker compose -f compose.prod.yml --env-file .env.prod exec api node dist/cli/encrypt-storage.js --dry-run
   docker compose -f compose.prod.yml --env-file .env.prod exec api node dist/cli/encrypt-storage.js
   ```

   (Fuera de Docker: `pnpm storage:encrypt [--dry-run]`.) Si algún fichero cambia mientras tanto, se
   indica y basta con volver a ejecutarlo.

### Rotar la clave

1. Genera una clave nueva. Pon la nueva en `STORAGE_ENCRYPTION_KEY` y la anterior en
   `STORAGE_ENCRYPTION_KEY_PREVIOUS`; reinicia `api` y `worker`. Lo nuevo se cifra con la nueva y lo
   antiguo se sigue leyendo con la anterior.
2. Vuelve a cifrar todo con la nueva: `node dist/cli/encrypt-storage.js` (igual que arriba).
3. Cuando termine sin errores, quita `STORAGE_ENCRYPTION_KEY_PREVIOUS` y reinicia. Conserva la clave
   anterior mientras existan copias de seguridad hechas con ella.

## Copias de seguridad

`scripts/backup.sh` (`pnpm backup`) crea en `BACKUP_DIR` un directorio `docunex-AAAAMMDDTHHMMSSZ` con:

- `db.dump`: `pg_dump` en formato _custom_ de toda la base de datos (incluida la cola `pgboss`),
- `storage.tar`: los ficheros de `STORAGE_DIR` (ya cifrados; no se comprimen porque no se reduce casi),
- `manifest.txt` y `SHA256SUMS`.

Después borra las copias antiguas: conserva todas las de los últimos `BACKUP_KEEP_DAYS` días (7) y, de
las anteriores, la última de cada semana durante `BACKUP_KEEP_WEEKS` semanas (4).

Configuración (variables de entorno o, si faltan, `apps/api/.env` o el fichero de `ENV_FILE`):
`DATABASE_URL`, `STORAGE_DIR`, `BACKUP_DIR`, `BACKUP_KEEP_DAYS`, `BACKUP_KEEP_WEEKS` y:

- `PG_CONTAINER`: ejecuta `pg_dump`/`pg_restore`/`psql` dentro de ese contenedor (no hace falta tener
  el cliente de PostgreSQL 18 en el servidor). Sin él, se usa el del sistema.
- `STORAGE_CONTAINER`: lee/escribe los ficheros dentro de ese contenedor (el volumen de Docker). Sin él,
  `STORAGE_DIR` es un directorio del servidor.

Con `compose.prod.yml`, una copia diaria a las 3:00 desde el cron del servidor:

```cron
0 3 * * * cd /srv/docunex && DATABASE_URL=postgres://docunex:CONTRASEÑA@db:5432/docunex \
  PG_CONTAINER=docunex-prod-db-1 STORAGE_CONTAINER=docunex-prod-api-1 STORAGE_DIR=/data/storage \
  BACKUP_DIR=/srv/copias/docunex scripts/backup.sh >>/var/log/docunex-backup.log 2>&1
```

(`db` se resuelve dentro del contenedor de PostgreSQL gracias a la red de compose.) Copia además
`BACKUP_DIR` fuera del servidor (otro disco u otra máquina); **la clave de cifrado va por otro camino**.

En desarrollo, con la base de datos de `docker compose` del repositorio:
`PG_CONTAINER=docunex-db-1 pnpm backup`.

### Restaurar

```bash
docker compose -f compose.prod.yml --env-file .env.prod stop api worker
DATABASE_URL=… PG_CONTAINER=docunex-prod-db-1 STORAGE_CONTAINER=… STORAGE_DIR=/data/storage \
  scripts/restore.sh /srv/copias/docunex/docunex-20261024T030000Z
docker compose -f compose.prod.yml --env-file .env.prod start api worker
```

Para `STORAGE_CONTAINER` el contenedor tiene que estar en marcha: con los servicios parados, usa uno
temporal con el volumen montado
(`docker run -d --name docunex-restaurar -v docunex-prod_storage:/data/storage docunex:latest sleep infinity`,
y bórralo después).

`restore.sh` comprueba las sumas, pide confirmación (o `--yes`), vacía y carga la base de datos en una
sola transacción (si falla, queda como estaba) y restaura los ficheros apartando los actuales a
`STORAGE_DIR/.antes-de-restaurar-<fecha>`. **Borra ese directorio en cuanto compruebes que todo
funciona**: guarda los ficheros que había antes de restaurar, incluidos los de cuentas que se borraron
después de la copia, y no lo quita nadie más (las copias lo excluyen). La aplicación
necesita la clave con la que se cifraron los ficheros de la copia (como actual o en
`STORAGE_ENCRYPTION_KEY_PREVIOUS`).

Prueba la restauración de vez en cuando en una máquina aparte: una copia que no se ha restaurado nunca
no es una copia.

## Escalar

- **Más workers** cuando haya cola (p. ej. los días antes de un plazo):
  `docker compose -f compose.prod.yml --env-file .env.prod up -d --scale worker=3`. Los trabajos se
  reparten solos (pg-boss); el progreso llega a la API por LISTEN/NOTIFY esté donde esté el worker.
- **Concurrencia por worker**: `GENERATION_CONCURRENCY` (1 por defecto: la generación es intensiva en
  CPU y memoria y es mejor añadir workers que subirla) y `DOCUMENT_CONCURRENCY` (2). Ajusta el límite
  de memoria del servicio `worker` en consecuencia.
- **La API** apenas consume (salvo las subidas con `combine=true`). Se pueden poner varias réplicas
  detrás del proxy: las sesiones son JWT sin estado y el SSE funciona en cualquier réplica.
- **Trabajos interrumpidos**: al pararse, cada worker espera hasta `JOBS_STOP_TIMEOUT_SECONDS` a que
  terminen sus trabajos. Si un worker muere a mitad (falta de memoria, `kill -9`…), pg-boss da su
  trabajo por caducado a los 15 minutos y los workers, al arrancar y cada 10 minutos, pasan el
  expediente a «fallido» o el documento a «error» con el mensaje «Se interrumpió el proceso; vuelve a
  intentarlo», para que el usuario lo genere o reprocese de nuevo.
- **Conexiones a PostgreSQL**: cada proceso abre un pool de hasta 10 conexiones más las de pg-boss y una
  de LISTEN; con muchas réplicas, revisa `max_connections`.

## Actualizar

```bash
git pull
pnpm backup   # o el comando de copia de producción
docker compose -f compose.prod.yml --env-file .env.prod up -d --build --wait
```

La API aplica las migraciones pendientes al arrancar y el worker espera a que la API esté sana. Al
pararse, el worker termina los trabajos en curso (`stop_grace_period: 2m`). Los expedientes ya
generados no cambian: cada uno guarda su propia copia de los datos.

## Desarrollo con procesos separados

Para reproducir la separación en local (con `pnpm --filter @docunex/api build` hecho):

```bash
cd apps/api
PROCESS_ROLE=worker PORT=3001 node dist/main.js &
PROCESS_ROLE=api PORT=3000 node dist/main.js
```
