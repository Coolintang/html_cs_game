// SKYPORT08 — Unified HTTP, Static/Vite & Multi-Mode WebSocket Entrypoint
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import { attachSaltlineServer } from './src/server/saltlineServer.ts';
import { attachStarlightServer } from './src/server/starlightServer.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.DEFAULT_APP_PORT
  ? Number(process.env.DEFAULT_APP_PORT)
  : process.env.NGINX_PORT && process.env.PORT === process.env.NGINX_PORT
    ? 3000
    : Number(process.env.PORT) || 3000;
const DIST_DIR = path.resolve(__dirname, 'dist');
const IS_PROD =
  process.env.NODE_ENV === 'production' && fs.existsSync(path.join(DIST_DIR, 'index.html'));

async function startServer() {
  const app = express();
  app.use(express.json());

  const saltlineServer = attachSaltlineServer(app);
  const starlightServer = attachStarlightServer(app);

  const server = http.createServer(app);

  // Serve compressed blueprint artwork directly with immutable caching so dev/prod viewers never stall or flash white.
  app.use(
    '/assets/blueprints',
    express.static(path.resolve(__dirname, 'public/assets/blueprints'), {
      maxAge: '7d',
      immutable: true,
    }),
  );

  if (IS_PROD) {
    app.use(express.static(DIST_DIR));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : true,
        ws: { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url || '/', 'http://localhost').pathname;
    const protocol = request.headers['sec-websocket-protocol'];
    if (pathname === '/ws') {
      saltlineServer.wss.handleUpgrade(request, socket, head, (ws) => {
        saltlineServer.wss.emit('connection', ws, request);
      });
    } else if (pathname === '/ws-starlight') {
      starlightServer.wss.handleUpgrade(request, socket, head, (ws) => {
        starlightServer.wss.emit('connection', ws, request);
      });
    } else if (IS_PROD || (protocol !== 'vite-hmr' && protocol !== 'vite-ping')) {
      socket.destroy();
    }
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`CS:WEB 4K server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CS:WEB 4K server:', err);
  process.exit(1);
});
