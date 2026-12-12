import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  getMusicManifestPayload,
  proxyMusicStream,
} from '../src/server/musicApi.ts';

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: true, message: 'Method not allowed' }));
    return;
  }

  try {
    const parsedUrl = new URL(req.url || '/api/music', 'http://localhost');
    const streamId = parsedUrl.searchParams.get('stream');

    if (streamId) {
      await proxyMusicStream(streamId, req, res);
      return;
    }

    const payload = await getMusicManifestPayload();
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=1800');
    res.end(JSON.stringify(payload));
  } catch {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ tracks: [], error: true }));
  }
}
