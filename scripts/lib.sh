# Funciones comunes de backup.sh y restore.sh (no se ejecuta directamente).

log() {
  echo "[$(date +%H:%M:%S)] $*" >&2
}

die() {
  log "Error: $*"
  exit 1
}

# Lee una variable del fichero .env si no está ya en el entorno (sin ejecutar el fichero).
env_from_file() {
  local name="$1" file="$2" line
  [[ -n "${!name:-}" || ! -f "$file" ]] && return 0
  line=$(grep -E "^[[:space:]]*${name}=" "$file" | tail -n 1) || return 0
  line="${line#*=}"
  line="${line%\"}"
  line="${line#\"}"
  line="${line%\'}"
  line="${line#\'}"
  printf -v "$name" '%s' "$line"
  export "${name?}"
}

load_config() {
  ENV_FILE="${ENV_FILE:-$ROOT/apps/api/.env}"
  for name in DATABASE_URL STORAGE_DIR BACKUP_DIR BACKUP_KEEP_DAYS BACKUP_KEEP_WEEKS PG_CONTAINER STORAGE_CONTAINER; do
    env_from_file "$name" "$ENV_FILE"
  done
  [[ -n "${DATABASE_URL:-}" ]] || die "falta DATABASE_URL (en el entorno o en $ENV_FILE)"
  STORAGE_DIR="${STORAGE_DIR:-./data/storage}"
  # Como la API: una ruta relativa lo es respecto a apps/api (salvo dentro de un contenedor).
  if [[ -z "${STORAGE_CONTAINER:-}" && "$STORAGE_DIR" != /* ]]; then
    STORAGE_DIR="$ROOT/apps/api/${STORAGE_DIR#./}"
  fi
}

# Ejecuta una herramienta de PostgreSQL (pg_dump, pg_restore, psql) en PG_CONTAINER o en esta máquina.
run_pg() {
  if [[ -n "${PG_CONTAINER:-}" ]]; then
    docker exec -i "$PG_CONTAINER" "$@"
  elif command -v "$1" >/dev/null; then
    "$@"
  else
    die "no se encuentra $1: instala el cliente de PostgreSQL 18 o indica PG_CONTAINER"
  fi
}
