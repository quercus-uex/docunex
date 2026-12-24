import express, { type RequestHandler, type Router } from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { isApiPath } from './security.js';

/** `apps/web/dist` respecto a `apps/api/dist/http` (y a `apps/api/src/http`). */
export const DEFAULT_WEB_DIST_DIR = path.resolve(import.meta.dirname, '../../../web/dist');

/** ¿Hay una aplicación web compilada en este directorio? */
export function hasWebApp(dir: string): boolean {
  return existsSync(path.join(dir, 'index.html'));
}

/**
 * Sirve la aplicación web compilada (Vite): los ficheros estáticos y, para cualquier otra ruta GET
 * fuera de `/api`, `index.html` (las rutas las resuelve react-router en el navegador). Así un único
 * proceso sirve la API y la web.
 */
export function serveWebApp(dir: string): Router {
  const router = express.Router();
  const index = path.join(dir, 'index.html');
  // La API ni siquiera busca en el disco.
  router.use((req, _res, next) => next(isApiPath(req.path) ? 'router' : undefined));
  router.use(
    express.static(dir, {
      index: false,
      setHeaders: (res, file) => {
        // Vite pone un hash en los nombres de `assets/`: no cambian nunca.
        const immutable = path.relative(dir, file).startsWith(`assets${path.sep}`);
        res.setHeader(
          'Cache-Control',
          immutable ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate',
        );
      },
    }),
  );
  const fallback: RequestHandler = (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    // Un fichero que no existe (p. ej. un asset antiguo) es un 404, no la aplicación.
    if (path.extname(req.path)) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(index);
  };
  router.use(fallback);
  return router;
}
