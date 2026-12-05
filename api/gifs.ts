import type { IncomingMessage, ServerResponse } from 'node:http';
import { getGifApiPayload } from '../src/server/gifApi.ts';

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
    const parsedUrl = new URL(req.url || '/api/gifs', 'http://localhost');
    const payload = await getGifApiPayload({
      category: parsedUrl.searchParams.get('category'),
      q: parsedUrl.searchParams.get('q'),
      offset: parsedUrl.searchParams.get('offset'),
    });

    res.statusCode = payload.error ? 502 : 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=180, stale-while-revalidate=300');
    res.end(JSON.stringify(payload));
  } catch {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        items: [],
        hasMore: false,
        nextOffset: 0,
        missingKey: false,
        provider: 'GIPHY+Tenor',
        cached: false,
        error: true,
      })
    );
  }
}
