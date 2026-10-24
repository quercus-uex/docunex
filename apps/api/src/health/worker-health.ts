import { createServer, type Server } from 'node:http';
import type { DataSource } from 'typeorm';

/**
 * Servidor HTTP mínimo de un proceso worker: solo responde `GET /api/health` (para el healthcheck del
 * contenedor), comprobando que llega a la base de datos, igual que el de la API.
 */
export function startWorkerHealthServer(dataSource: DataSource, port: number): Promise<Server> {
  const server = createServer((req, res) => {
    if (req.method !== 'GET' || req.url !== '/api/health') {
      res.writeHead(404).end();
      return;
    }
    dataSource.query('SELECT 1').then(
      () => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'ok', role: 'worker' }));
      },
      () => {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'error', role: 'worker' }));
      },
    );
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, () => resolve(server.unref()));
  });
}
