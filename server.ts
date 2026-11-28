import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const FLASK_PORT = Number(process.env.FLASK_PORT || 5001);
const FLASK_ORIGIN = `http://127.0.0.1:${FLASK_PORT}`;
const IS_PROD = process.env.NODE_ENV === 'production';

let flaskProcess: ChildProcess | null = null;

function startFlaskBackend(): void {
  const scriptPath = path.resolve(__dirname, 'backend', 'app.py');
  flaskProcess = spawn('python3', [scriptPath], {
    env: { ...process.env, FLASK_PORT: String(FLASK_PORT) },
    stdio: 'inherit',
  });

  flaskProcess.on('exit', (code, signal) => {
    if (code !== 0 && signal !== 'SIGTERM' && signal !== 'SIGINT') {
      console.error(`Flask backend exited unexpectedly (code=${code}, signal=${signal})`);
    }
  });
}

async function waitForFlask(timeoutMs = 10000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${FLASK_ORIGIN}/api/health`);
      if (res.ok) return;
    } catch {
      // Flask still starting
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error('Timed out waiting for Python Flask backend to start');
}

function shutdown(): void {
  if (flaskProcess && !flaskProcess.killed) {
    flaskProcess.kill('SIGTERM');
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

async function bootstrap(): Promise<void> {
  startFlaskBackend();
  await waitForFlask();

  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Forward all /api/* requests to Python Flask + SQLite backend
  app.use('/api', async (req, res) => {
    try {
      const targetUrl = new URL(req.originalUrl, FLASK_ORIGIN);
      const headers: Record<string, string> = {};
      if (req.headers['content-type']) {
        headers['content-type'] = String(req.headers['content-type']);
      }

      const hasBody = !['GET', 'HEAD'].includes(req.method.toUpperCase());
      const upstreamRes = await fetch(targetUrl.toString(), {
        method: req.method,
        headers,
        body: hasBody ? JSON.stringify(req.body ?? {}) : undefined,
      });

      const contentType = upstreamRes.headers.get('content-type') || 'application/json';
      const bodyText = await upstreamRes.text();
      res.status(upstreamRes.status).set('Content-Type', contentType).send(bodyText);
    } catch (err) {
      console.error('Error forwarding /api request to Flask:', err);
      res.status(502).json({ error: 'Unable to reach Python Flask backend.' });
    }
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FINORA server listening on http://0.0.0.0:${PORT} (Flask on ${FLASK_ORIGIN})`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start FINORA server:', err);
  shutdown();
});
