#!/usr/bin/env bash
# Copia de seguridad de DocUNEx: la base de datos (pg_dump, formato custom) y los ficheros guardados
# (tar de STORAGE_DIR), en un directorio con fecha dentro de BACKUP_DIR. Después borra las copias
# antiguas: conserva todas las de los últimos BACKUP_KEEP_DAYS días y, de las anteriores, la última de
# cada semana durante BACKUP_KEEP_WEEKS semanas.
#
# Los ficheros están cifrados en disco: la copia NO incluye la clave (STORAGE_ENCRYPTION_KEY), que
# debe guardarse aparte. Sin ella, los ficheros de la copia no se pueden leer.
#
# Configuración (variables de entorno; si no están, se leen de ENV_FILE, por defecto apps/api/.env):
#   DATABASE_URL        conexión a PostgreSQL (obligatoria)
#   STORAGE_DIR         directorio de los ficheros (por defecto ./data/storage, relativo a apps/api)
#   BACKUP_DIR          destino de las copias (por defecto ./backups)
#   BACKUP_KEEP_DAYS    días con todas las copias (por defecto 7)
#   BACKUP_KEEP_WEEKS   semanas con una copia semanal (por defecto 4)
#   PG_CONTAINER        contenedor de PostgreSQL en el que ejecutar pg_dump (p. ej. docunex-db-1);
#                       sin él se usa el pg_dump del sistema, que debe ser de la versión 18 o posterior
#   STORAGE_CONTAINER   contenedor que monta STORAGE_DIR (p. ej. el de la API en producción); sin él,
#                       STORAGE_DIR es un directorio de esta máquina
#
# Uso: scripts/backup.sh   (o pnpm backup)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=scripts/lib.sh
source "$ROOT/scripts/lib.sh"
load_config

BACKUP_DIR="${BACKUP_DIR:-$ROOT/backups}"
BACKUP_KEEP_DAYS="${BACKUP_KEEP_DAYS:-7}"
BACKUP_KEEP_WEEKS="${BACKUP_KEEP_WEEKS:-4}"

name="docunex-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$BACKUP_DIR"
# Se escribe en un directorio temporal y se renombra al terminar: una copia a medias nunca parece buena.
partial="$BACKUP_DIR/.$name.partial"
trap 'rm -rf "$partial"' EXIT
mkdir -m 700 "$partial"

log "Copiando la base de datos…"
run_pg pg_dump --format=custom --no-owner --dbname="$DATABASE_URL" >"$partial/db.dump"

log "Copiando los ficheros de $STORAGE_DIR…"
if [[ -n "${STORAGE_CONTAINER:-}" ]]; then
  docker exec "$STORAGE_CONTAINER" tar -C "$STORAGE_DIR" --exclude='./.antes-de-restaurar-*' \
    --exclude='*.tmp' -cf - . >"$partial/storage.tar"
elif [[ -d "$STORAGE_DIR" ]]; then
  tar -C "$STORAGE_DIR" --exclude='./.antes-de-restaurar-*' --exclude='*.tmp' \
    -cf "$partial/storage.tar" .
else
  log "Aviso: $STORAGE_DIR no existe; la copia no incluye ficheros."
  tar -cf "$partial/storage.tar" -T /dev/null
fi

{
  echo "fecha=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "commit=$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo desconocido)"
} >"$partial/manifest.txt"
(cd "$partial" && sha256sum db.dump storage.tar manifest.txt >SHA256SUMS)

mv "$partial" "$BACKUP_DIR/$name"
trap - EXIT
log "Copia creada: $BACKUP_DIR/$name ($(du -sh "$BACKUP_DIR/$name" | cut -f1))"

# Rotación.
now=$(date -u +%s)
declare -A weeks_seen=()
# De la más reciente a la más antigua: la primera de cada semana es la última que se hizo en ella.
while IFS= read -r dir; do
  stamp="${dir#docunex-}"
  taken=$(date -u -d "${stamp:0:4}-${stamp:4:2}-${stamp:6:2} ${stamp:9:2}:${stamp:11:2}:${stamp:13:2}" +%s 2>/dev/null) || continue
  age_days=$(((now - taken) / 86400))
  week=$(date -u -d "@$taken" +%G-%V)
  keep=false
  if ((age_days < BACKUP_KEEP_DAYS)); then
    keep=true
  elif ((age_days < BACKUP_KEEP_WEEKS * 7)) && [[ -z "${weeks_seen[$week]:-}" ]]; then
    keep=true
  fi
  weeks_seen[$week]=1
  if [[ $keep == false ]]; then
    log "Borrando la copia antigua $dir"
    rm -rf "${BACKUP_DIR:?}/$dir"
  fi
done < <(find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name 'docunex-*' -printf '%f\n' | sort -r)
