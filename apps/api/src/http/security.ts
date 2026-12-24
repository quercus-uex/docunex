import type { RequestHandler } from 'express';
import helmet from 'helmet';

/** ¿La petición es de la API (y no de la aplicación web)? */
export function isApiPath(path: string): boolean {
  return path === '/api' || path.startsWith('/api/');
}

/**
 * Política de seguridad de contenidos de la aplicación web. Lo que necesita:
 * - Mantine inserta estilos en línea (`style-src 'unsafe-inline'`).
 * - react-pdf compila el WebAssembly de yoga (`'wasm-unsafe-eval'`) y genera las vistas previas como
 *   blob:, que se muestran en un iframe con el visor de PDF del navegador (`frame-src`/`object-src`).
 * - Imágenes y fuentes de las plantillas pueden ir en data: o blob:.
 */
export const contentSecurityPolicy = (secure: boolean) =>
  helmet.contentSecurityPolicy({
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'blob:'],
      fontSrc: ["'self'", 'data:'],
      connectSrc: ["'self'", 'data:', 'blob:'],
      workerSrc: ["'self'", 'blob:'],
      frameSrc: ["'self'", 'blob:'],
      objectSrc: ["'self'", 'blob:'],
      frameAncestors: ["'self'"],
      formAction: ["'self'"],
      ...(secure ? { upgradeInsecureRequests: [] } : {}),
    },
  });

/**
 * Cabeceras de seguridad. La CSP se aplica a la aplicación web; las respuestas de la API (JSON y
 * ficheros que el navegador abre con su visor de PDF) llevan el resto de cabeceras. HSTS solo si se
 * sirve por HTTPS.
 */
export function securityHeaders({ secure }: { secure: boolean }): RequestHandler[] {
  const csp = contentSecurityPolicy(secure);
  return [
    helmet({
      contentSecurityPolicy: false,
      // El visor de PDF de los documentos y los blob: de las vistas previas no lo necesitan.
      crossOriginEmbedderPolicy: false,
      strictTransportSecurity: secure ? { maxAge: 31_536_000 } : false,
      xFrameOptions: { action: 'sameorigin' },
      referrerPolicy: { policy: 'same-origin' },
    }),
    (req, res, next) => (isApiPath(req.path) ? next() : csp(req, res, next)),
  ];
}
