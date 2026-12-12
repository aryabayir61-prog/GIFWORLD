import type { IncomingMessage, ServerResponse } from 'node:http';
import { getRecapThemeChunkPayload } from '../src/server/recapPoolApi.ts';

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
    const parsedUrl = new URL(req.url || '/api/recap-pool', 'http://localhost');
    const part = parsedUrl.searchParams.get('part');
    const payload = await getRecapThemeChunkPayload(part);

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=1200');
    res.end(JSON.stringify(payload));
  } catch {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ part: 0, totalParts: 4, items: [], error: true }));
  }
}
