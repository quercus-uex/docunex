#!/usr/bin/env bash
# Restaura una copia de seguridad hecha con backup.sh: sustituye la base de datos y los ficheros.
# Detén antes la API y los workers (p. ej. `docker compose -f compose.prod.yml stop api worker`).
# Los ficheros actuales no se borran: se apartan a STORAGE_DIR/.antes-de-restaurar-<fecha>.
#
# Los ficheros de la copia están cifrados: la aplicación necesitará la misma STORAGE_ENCRYPTION_KEY
# (o tenerla en STORAGE_ENCRYPTION_KEY_PREVIOUS) con la que se cifraron.
#
# Configuración: la misma que backup.sh (DATABASE_URL, STORAGE_DIR, PG_CONTAINER, STORAGE_CONTAINER…).
# Uso: scripts/restore.sh <directorio de la copia> [--yes]   (o pnpm restore <directorio> [--yes])
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=scripts/lib.sh
source "$ROOT/scripts/lib.sh"

backup="${1:-}"
[[ -n "$backup" ]] || die "indica el directorio de la copia (p. ej. backups/docunex-20261024T030000Z)"
[[ -d "$backup" ]] || die "no existe $backup"
backup="$(cd "$backup" && pwd)"
load_config

log "Comprobando la integridad de la copia…"
(cd "$backup" && sha256sum --quiet -c SHA256SUMS) || die "la copia está dañada"

if [[ "${2:-}" != "--yes" ]]; then
  cat "$backup/manifest.txt" >&2
  echo "Se sustituirán la base de datos (${DATABASE_URL%%\?*}) y los ficheros de $STORAGE_DIR." >&2
  read -r -p "¿Continuar? Escribe «restaurar»: " answer
  [[ "$answer" == "restaurar" ]] || die "cancelado"
fi

log "Restaurando la base de datos…"
# Se vacía (esquemas public y pgboss) y se carga en una sola transacción: si algo falla, la base de
# datos queda como estaba. (pg_restore --clean no sirve con las tablas particionadas de pg-boss.)
{
  echo 'SET client_min_messages = warning; DROP SCHEMA IF EXISTS pgboss CASCADE; DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;'
  run_pg pg_restore --no-owner --no-acl --file=- <"$backup/db.dump"
} | run_pg psql --quiet -v ON_ERROR_STOP=1 --single-transaction --dbname="$DATABASE_URL" >/dev/null

log "Restaurando los ficheros en $STORAGE_DIR…"
# Lo actual se aparta dentro del propio directorio (puede ser un volumen o un punto de montaje).
aside=".antes-de-restaurar-$(date -u +%Y%m%dT%H%M%SZ)"
set_aside='mkdir -p "$1" && cd "$1" && mkdir "$2" &&
  find . -mindepth 1 -maxdepth 1 ! -name "$2" ! -name ".antes-de-restaurar-*" -exec mv {} "$2"/ \;'
if [[ -n "${STORAGE_CONTAINER:-}" ]]; then
  docker exec "$STORAGE_CONTAINER" sh -c "$set_aside" sh "$STORAGE_DIR" "$aside"
  docker exec -i "$STORAGE_CONTAINER" tar -C "$STORAGE_DIR" -xf - <"$backup/storage.tar"
else
  sh -c "$set_aside" sh "$STORAGE_DIR" "$aside"
  tar -C "$STORAGE_DIR" -xf "$backup/storage.tar"
fi

log "Restauración terminada. Los ficheros anteriores están en $STORAGE_DIR/$aside: bórralos cuando compruebes que todo funciona."
