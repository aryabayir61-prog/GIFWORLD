import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { getGifApiPayload } from './src/server/gifApi.ts';
import {
  getMusicManifestPayload,
  proxyMusicStream,
} from './src/server/musicApi.ts';
import { getRecapThemeChunkPayload } from './src/server/recapPoolApi.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();

  app.get('/api/gifs', async (req, res) => {
    try {
      const payload = await getGifApiPayload({
        category: req.query.category,
        q: req.query.q,
        offset: req.query.offset,
      });
      res.status(payload.error ? 502 : 200).json(payload);
    } catch {
      res.status(502).json({
        items: [],
        hasMore: false,
        nextOffset: 0,
        missingKey: false,
        provider: 'GIPHY+Tenor',
        cached: false,
        error: true,
      });
    }
  });

  app.get('/api/recap-pool', async (req, res) => {
    try {
      const payload = await getRecapThemeChunkPayload(req.query.part);
      res.json(payload);
    } catch {
      res.status(502).json({ part: 0, totalParts: 4, items: [], error: true });
    }
  });

  app.get('/api/music', async (req, res) => {
    try {
      if (typeof req.query.stream === 'string' && req.query.stream.length > 0) {
        await proxyMusicStream(req.query.stream, req, res);
        return;
      }
      const payload = await getMusicManifestPayload();
      res.json(payload);
    } catch {
      res.status(502).json({ tracks: [], error: true });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Not Found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GIFWORLD server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
