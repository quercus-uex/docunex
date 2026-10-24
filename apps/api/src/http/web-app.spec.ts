import express from 'express';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseTrustProxy } from '../app.setup.js';
import { securityHeaders } from './security.js';
import { hasWebApp, serveWebApp } from './web-app.js';

describe('aplicación web y cabeceras de seguridad', () => {
  let dir: string;
  let app: express.Express;

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'docunex-web-'));
    await mkdir(path.join(dir, 'assets'));
    await writeFile(path.join(dir, 'index.html'), '<!doctype html><title>DocUNEx</title>');
    await writeFile(path.join(dir, 'assets/index-abc123.js'), 'console.log(1)');
    await writeFile(path.join(dir, 'favicon.svg'), '<svg/>');

    app = express();
    app.use(...securityHeaders({ secure: true }));
    app.use(serveWebApp(dir));
    app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
    app.use((_req, res) => res.status(404).json({ statusCode: 404 }));
  });

  afterAll(() => rm(dir, { recursive: true, force: true }));

  it('detecta si hay una aplicación compilada', () => {
    expect(hasWebApp(dir)).toBe(true);
    expect(hasWebApp(path.join(dir, 'assets'))).toBe(false);
  });

  it('sirve index.html en cualquier ruta de la aplicación, sin caché', async () => {
    for (const route of ['/', '/tramites/123', '/documentos?tipo=dni']) {
      const response = await request(app).get(route).expect(200);
      expect(response.text).toContain('<title>DocUNEx</title>');
      expect(response.headers['cache-control']).toBe('no-cache');
    }
  });

  it('sirve los assets con caché permanente y el resto revalidando', async () => {
    const asset = await request(app).get('/assets/index-abc123.js').expect(200);
    expect(asset.headers['cache-control']).toContain('immutable');
    const icon = await request(app).get('/favicon.svg').expect(200);
    expect(icon.headers['cache-control']).toContain('must-revalidate');
    // Un asset que no existe es un 404, no la aplicación.
    await request(app).get('/assets/antiguo-000.js').expect(404);
  });

  it('no interfiere con la API', async () => {
    await request(app).get('/api/health').expect(200, { status: 'ok' });
    const missing = await request(app).get('/api/no-existe').expect(404);
    expect(missing.body).toEqual({ statusCode: 404 });
    await request(app).post('/tramites').expect(404);
  });

  it('aplica la CSP a la web y el resto de cabeceras a todo', async () => {
    const page = await request(app).get('/');
    const csp = page.headers['content-security-policy'] as string;
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(csp).toContain("frame-src 'self' blob:");
    expect(csp).toContain('upgrade-insecure-requests');
    expect(page.headers['strict-transport-security']).toContain('max-age=31536000');

    const api = await request(app).get('/api/health');
    expect(api.headers['content-security-policy']).toBeUndefined();
    expect(api.headers['x-content-type-options']).toBe('nosniff');
    expect(api.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(api.headers['x-powered-by']).toBeUndefined();
  });

  it('sin HTTPS no envía HSTS ni fuerza https', async () => {
    const plain = express();
    plain.use(...securityHeaders({ secure: false }));
    plain.get('/', (_req, res) => res.send('ok'));
    const response = await request(plain).get('/');
    expect(response.headers['strict-transport-security']).toBeUndefined();
    expect(response.headers['content-security-policy']).not.toContain('upgrade-insecure-requests');
  });

  it.each([
    ['true', true],
    ['false', false],
    ['1', 1],
    ['loopback, 10.0.0.0/8', 'loopback, 10.0.0.0/8'],
  ])('TRUST_PROXY=%s', (value, expected) => {
    expect(parseTrustProxy(value)).toBe(expected);
  });
});
