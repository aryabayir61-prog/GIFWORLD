import type { IncomingMessage, ServerResponse } from 'node:http';

export type RecapTrackId =
  | 'christmas'
  | 'school'
  | 'memes'
  | 'gaming'
  | 'viral'
  | 'night'
  | 'finale';

export interface CuratedTrackSpec {
  id: RecapTrackId;
  searchTerm: string;
  preferredTitle: string;
  preferredArtist: string;
  bpm: number;
}

export interface MusicTrackPayload {
  id: RecapTrackId;
  title: string;
  artist: string;
  artworkUrl: string | null;
  streamUrl: string;
  bpm: number;
  available: boolean;
}

export const CURATED_RECAP_TRACKS: Record<RecapTrackId, CuratedTrackSpec> = {
  christmas: {
    id: 'christmas',
    searchTerm: 'Wham Last Christmas',
    preferredTitle: 'Last Christmas',
    preferredArtist: 'Wham!',
    bpm: 108,
  },
  school: {
    id: 'school',
    searchTerm: 'MGMT Kids',
    preferredTitle: 'Kids',
    preferredArtist: 'MGMT',
    bpm: 123,
  },
  memes: {
    id: 'memes',
    searchTerm: 'Gorillaz Feel Good Inc',
    preferredTitle: 'Feel Good Inc.',
    preferredArtist: 'Gorillaz',
    bpm: 139,
  },
  gaming: {
    id: 'gaming',
    searchTerm: 'The Weeknd Blinding Lights',
    preferredTitle: 'Blinding Lights',
    preferredArtist: 'The Weeknd',
    bpm: 171,
  },
  viral: {
    id: 'viral',
    searchTerm: 'Dua Lipa Levitating',
    preferredTitle: 'Levitating',
    preferredArtist: 'Dua Lipa',
    bpm: 103,
  },
  night: {
    id: 'night',
    searchTerm: 'Kavinsky Nightcall',
    preferredTitle: 'Nightcall',
    preferredArtist: 'Kavinsky',
    bpm: 91,
  },
  finale: {
    id: 'finale',
    searchTerm: 'Coldplay A Sky Full of Stars',
    preferredTitle: 'A Sky Full of Stars',
    preferredArtist: 'Coldplay',
    bpm: 125,
  },
};

interface CachedResolvedTrack {
  title: string;
  artist: string;
  artworkUrl: string | null;
  previewUrl: string | null;
  expiresAt: number;
}

interface ItunesSearchResult {
  trackName?: string;
  artistName?: string;
  previewUrl?: string;
  artworkUrl100?: string;
}

const CACHE_TTL_MS = 30 * 60 * 1000;
const trackCache = new Map<RecapTrackId, CachedResolvedTrack>();

export function normalizeTrackId(raw: unknown): RecapTrackId {
  if (typeof raw === 'string' && raw in CURATED_RECAP_TRACKS) {
    return raw as RecapTrackId;
  }
  return 'christmas';
}

export function isAllowedAudioPreviewUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host.endsWith('.itunes.apple.com') ||
      host.endsWith('.mzstatic.com')
    );
  } catch {
    return false;
  }
}

export function pickBestItunesTrack(
  results: ItunesSearchResult[],
  spec: CuratedTrackSpec
): ItunesSearchResult | null {
  const withPreview = results.filter(
    (item) => typeof item.previewUrl === 'string' && isAllowedAudioPreviewUrl(item.previewUrl)
  );
  if (withPreview.length === 0) return null;

  const targetArtist = spec.preferredArtist.toLowerCase().replace(/[^a-z0-9]/g, '');
  const targetTitle = spec.preferredTitle.toLowerCase().replace(/[^a-z0-9]/g, '');

  const exactNonRemix = withPreview.find((item) => {
    const artist = (item.artistName || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const title = (item.trackName || '').toLowerCase();
    const normTitle = title.replace(/[^a-z0-9]/g, '');
    const looksLikeRemix =
      title.includes('remix') || title.includes('karaoke') || title.includes('instrumental');
    return artist.includes(targetArtist) && normTitle.includes(targetTitle) && !looksLikeRemix;
  });

  if (exactNonRemix) return exactNonRemix;

  const artistMatch = withPreview.find((item) => {
    const artist = (item.artistName || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    return artist.includes(targetArtist);
  });

  return artistMatch || withPreview[0];
}

async function resolveTrack(trackId: RecapTrackId): Promise<CachedResolvedTrack> {
  const cached = trackCache.get(trackId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached;
  }

  const spec = CURATED_RECAP_TRACKS[trackId];
  const countries = ['US', 'TR'];

  for (const country of countries) {
    try {
      const url = `https://itunes.apple.com/search?media=music&entity=song&limit=10&country=${country}&term=${encodeURIComponent(
        spec.searchTerm
      )}`;
      const response = await fetch(url, {
        headers: {
          'user-agent': 'GIFWORLD/1.0',
        },
        signal: AbortSignal.timeout(6500),
      });
      if (!response.ok) continue;

      const json = (await response.json()) as { results?: ItunesSearchResult[] };
      const results = Array.isArray(json.results) ? json.results : [];
      const picked = pickBestItunesTrack(results, spec);

      if (picked && picked.previewUrl && isAllowedAudioPreviewUrl(picked.previewUrl)) {
        const entry: CachedResolvedTrack = {
          title: picked.trackName || spec.preferredTitle,
          artist: picked.artistName || spec.preferredArtist,
          artworkUrl:
            picked.artworkUrl100 && picked.artworkUrl100.startsWith('https://')
              ? picked.artworkUrl100
              : null,
          previewUrl: picked.previewUrl,
          expiresAt: Date.now() + CACHE_TTL_MS,
        };
        trackCache.set(trackId, entry);
        return entry;
      }
    } catch {
      // Try next storefront or gracefully degrade to synthesized beat
    }
  }

  const fallback: CachedResolvedTrack = {
    title: spec.preferredTitle,
    artist: spec.preferredArtist,
    artworkUrl: null,
    previewUrl: null,
    expiresAt: Date.now() + 2 * 60 * 1000,
  };
  trackCache.set(trackId, fallback);
  return fallback;
}

export async function getMusicManifestPayload(): Promise<{
  tracks: MusicTrackPayload[];
}> {
  const ids = Object.keys(CURATED_RECAP_TRACKS) as RecapTrackId[];
  const resolved = await Promise.all(
    ids.map(async (id) => {
      const spec = CURATED_RECAP_TRACKS[id];
      const entry = await resolveTrack(id);
      return {
        id,
        title: entry.title,
        artist: entry.artist,
        artworkUrl: entry.artworkUrl,
        streamUrl: `/api/music?stream=${encodeURIComponent(id)}`,
        bpm: spec.bpm,
        available: Boolean(entry.previewUrl),
      };
    })
  );

  return { tracks: resolved };
}

export async function proxyMusicStream(
  rawTrackId: unknown,
  _req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const trackId = normalizeTrackId(rawTrackId);
  const entry = await resolveTrack(trackId);

  if (!entry.previewUrl || !isAllowedAudioPreviewUrl(entry.previewUrl)) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: true, message: 'Audio preview unavailable' }));
    return;
  }

  try {
    const upstream = await fetch(entry.previewUrl, {
      signal: AbortSignal.timeout(10000),
    });

    if (!upstream.ok) {
      res.statusCode = 502;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: true, message: 'Upstream audio failed' }));
      return;
    }

    const arrayBuffer = await upstream.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    res.statusCode = 200;
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'audio/mp4');
    res.setHeader('Content-Length', String(buffer.byteLength));
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=1800, s-maxage=1800');
    res.end(buffer);
  } catch {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: true, message: 'Audio stream error' }));
  }
}
