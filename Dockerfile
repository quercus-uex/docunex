# syntax=docker/dockerfile:1
# Imagen única de DocUNEx: la API sirve también la aplicación web compilada. El mismo contenedor hace
# de API (PROCESS_ROLE=api) o de worker (PROCESS_ROLE=worker); ver compose.prod.yml y docs/despliegue.md.

ARG NODE_VERSION=24-bookworm-slim

# Debian (glibc): sharp y argon2 usan sus binarios precompilados; mupdf y Tesseract son WebAssembly.
FROM node:${NODE_VERSION} AS base
ENV PNPM_HOME=/pnpm \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0
ENV PATH=$PNPM_HOME:$PATH
WORKDIR /app
COPY package.json ./
RUN corepack enable && corepack install

# --- Compilación: paquetes compartidos, API y web ---
FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
COPY packages/templates/package.json packages/templates/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
COPY tsconfig.base.json ./
COPY packages packages
COPY apps apps
RUN pnpm build

# --- Dependencias de producción de la API (y de los paquetes del monorepo que usa) ---
FROM base AS prod-deps
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
COPY packages/templates/package.json packages/templates/
# Con todo elevado a /app/node_modules: @docunex/templates encuentra así `react`, que declara como
# dependencia "peer" (en desarrollo la tiene como devDependency).
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --prod --filter "@docunex/api..." --config.shamefully-hoist=true

# --- Imagen final ---
FROM node:${NODE_VERSION} AS runtime
ENV NODE_ENV=production \
    PORT=3000 \
    STORAGE_DIR=/data/storage
WORKDIR /app
COPY --from=prod-deps --chown=node:node /app ./
COPY --from=build --chown=node:node /app/packages/shared/dist packages/shared/dist
COPY --from=build --chown=node:node /app/packages/templates/dist packages/templates/dist
COPY --from=build --chown=node:node /app/packages/templates/fonts packages/templates/fonts
COPY --from=build --chown=node:node /app/packages/templates/assets packages/templates/assets
COPY --from=build --chown=node:node /app/apps/api/dist apps/api/dist
COPY --from=build --chown=node:node /app/apps/web/dist apps/web/dist
# El volumen de ficheros hereda este propietario la primera vez que se monta.
RUN mkdir -p /data/storage && chown -R node:node /data
USER node
WORKDIR /app/apps/api
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/api/health`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "dist/main.js"]
