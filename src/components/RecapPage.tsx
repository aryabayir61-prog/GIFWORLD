import { Lock, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RECAP_PRESET_GIFS } from '../data/recapPresetGifs';
import type { RecapTrackId } from '../server/musicApi';
import type { GifItem } from '../types/gif';
import {
  type AutoplayStatus,
  RecapAudioController,
  type RecapAudioTrack,
} from '../utils/recapAudio';
import {
  getCountdownState,
  GLOBE_MOSAIC_COLS,
  GLOBE_MOSAIC_ROWS,
  RECAP_CHAPTERS,
  RECAP_RELEASE_MS,
  type SpatialRegionMix,
} from '../utils/recapEngine';
import { RecapGlobeCanvas } from './RecapGlobeCanvas';

interface MusicManifestResponse {
  tracks?: RecapAudioTrack[];
}

const TOTAL_GLOBE_TILES_LABEL = (GLOBE_MOSAIC_COLS * GLOBE_MOSAIC_ROWS).toLocaleString(
  'tr-TR'
);

export default function RecapPage() {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const countdown = useMemo(
    () => getCountdownState(nowMs, RECAP_RELEASE_MS),
    [nowMs]
  );

  const [frontRegionId, setFrontRegionId] = useState<RecapTrackId>('school');
  const [autoplayStatus, setAutoplayStatus] = useState<AutoplayStatus>('idle');
  const [inspectedGif, setInspectedGif] = useState<GifItem | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);

  const [musicTracks, setMusicTracks] = useState<Record<RecapTrackId, RecapAudioTrack>>(
    () => {
      const initial = {} as Record<RecapTrackId, RecapAudioTrack>;
      for (const ch of RECAP_CHAPTERS) {
        initial[ch.id] = {
          id: ch.id,
          title: ch.defaultTrackTitle,
          artist: ch.defaultTrackArtist,
          artworkUrl: null,
          streamUrl: `/api/music?stream=${encodeURIComponent(ch.trackId)}`,
          bpm: ch.bpm,
          available: true,
        };
      }
      return initial;
    }
  );

  const audioRef = useRef<RecapAudioController | null>(null);
  if (!audioRef.current && typeof window !== 'undefined') {
    audioRef.current = new RecapAudioController();
  }

  const frontChapter =
    RECAP_CHAPTERS.find((c) => c.id === frontRegionId) || RECAP_CHAPTERS[1];
  const frontTrack = musicTracks[frontChapter.trackId];
  const frontBpmRef = useRef(frontTrack.bpm);
  frontBpmRef.current = frontTrack.bpm;

  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'GIFWORLD · 2026 Recap';
    return () => {
      document.title = prevTitle;
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (countdown.isUnlocked) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(id);
  }, [countdown.isUnlocked]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const unsub = audio.onStatusChange(setAutoplayStatus);
    return () => {
      unsub();
      audio.dispose();
    };
  }, []);

  // Load official audio manifest and attempt immediate automatic spatial playback on unlock
  useEffect(() => {
    if (!countdown.isUnlocked) return;
    const controller = new AbortController();

    const initialList = Object.values(musicTracks);
    audioRef.current?.unlockAndAutoStart(initialList).catch(() => {});

    fetch('/api/music', { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<MusicManifestResponse>) : null))
      .then((data) => {
        if (!data?.tracks?.length) return;
        setMusicTracks((prev) => {
          const next = { ...prev };
          for (const t of data.tracks!) {
            next[t.id] = t;
          }
          return next;
        });
        audioRef.current?.syncTracks(data.tracks);
        audioRef.current?.unlockAndAutoStart(data.tracks).catch(() => {});
      })
      .catch(() => {});

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countdown.isUnlocked]);

  useEffect(() => {
    if (!inspectedGif) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInspectedGif(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inspectedGif]);

  const handleSpatialUpdate = useCallback(
    (mixes: SpatialRegionMix[], nextFrontId: RecapTrackId) => {
      setFrontRegionId((prev) => (prev === nextFrontId ? prev : nextFrontId));
      audioRef.current?.applySpatialMix(mixes, frontBpmRef.current);
    },
    []
  );

  const handleInspectGif = useCallback((gif: GifItem, panX: number) => {
    audioRef.current?.unlockAndAutoStart().catch(() => {});
    audioRef.current?.playSpatialSpark(panX);
    setInspectedGif(gif);
  }, []);

  const getBeatEnergy = useCallback((t: number) => {
    return audioRef.current ? audioRef.current.getBeatEnergy(t) : 0;
  }, []);

  return (
    <div
      data-testid="recap-page"
      data-locked={countdown.isUnlocked ? 'false' : 'true'}
      data-stage={countdown.isUnlocked ? frontRegionId : 'locked'}
      className="relative w-screen h-[100dvh] overflow-hidden bg-[#070709] text-[#F5F5F7] select-none"
    >
      {/* Full-Bleed Unobstructed 3D Geographic Animated GIF Globe */}
      <div className="absolute inset-0 z-0">
        <RecapGlobeCanvas
          chapters={RECAP_CHAPTERS}
          globeGifs={RECAP_PRESET_GIFS}
          lockedMode={!countdown.isUnlocked}
          reducedMotion={reducedMotion}
          getBeatEnergy={getBeatEnergy}
          onSpatialUpdate={countdown.isUnlocked ? handleSpatialUpdate : undefined}
          onInspectGif={countdown.isUnlocked ? handleInspectGif : undefined}
        />
      </div>

      {/* Locked State Before 14:10 TSİ */}
      {!countdown.isUnlocked && (
        <>
          <header className="relative z-20 flex items-center justify-between px-6 sm:px-9 py-5">
            <a
              href="/"
              className="font-display text-base font-bold tracking-tight text-white hover:opacity-80 transition-opacity"
            >
              GIFWORLD
            </a>
          </header>

          <main className="relative z-10 flex items-center justify-center h-[calc(100dvh-76px)] px-4">
            <section
              data-testid="recap-countdown-card"
              className="w-full max-w-lg rounded-3xl bg-[#0b0b0f]/90 border border-white/15 p-7 sm:p-10 text-center shadow-[0_30px_90px_rgba(0,0,0,0.85)]"
            >
              <div className="inline-flex items-center gap-2 text-xs font-medium tracking-wide text-white/60 mb-4">
                <Lock className="w-3.5 h-3.5 text-white/80" />
                <span>GIFWORLD · 2026 RECAP</span>
              </div>

              <h1 className="font-display text-2xl sm:text-4xl font-semibold tracking-tight text-white text-balance mb-3">
                Saat 14:10’da Yayında
              </h1>

              <div
                data-testid="recap-countdown-clock"
                className="font-mono-tabular text-4xl sm:text-6xl font-semibold tracking-tight text-white py-5 px-6 rounded-2xl bg-[#131319] border border-white/12 mb-4"
              >
                {countdown.formattedClock}
              </div>

              <p className="text-xs text-white/50 font-mono-tabular">
                7 Aralık 2026 · 14:10 TSİ
              </p>
            </section>
          </main>
        </>
      )}

      {/* Unlocked Ultra-Minimal Overlay: Pure Typography Whispers, Zero Panels & Zero Controls */}
      {countdown.isUnlocked && (
        <>
          <header className="pointer-events-none fixed inset-x-0 top-0 z-10 flex items-center justify-between px-6 sm:px-9 py-5 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
            <a
              href="/"
              className="pointer-events-auto font-display text-base font-bold tracking-tight text-white/95 hover:text-white transition-opacity"
            >
              GIFWORLD
            </a>

            <div className="text-right text-xs text-white/85 font-medium tracking-tight">
              <span>{frontTrack.artist}</span>
              <span className="text-white/50 mx-1.5" aria-hidden="true">
                ·
              </span>
              <span className="text-white/70">{frontTrack.title}</span>
            </div>
          </header>

          <div className="pointer-events-none fixed inset-x-0 bottom-0 z-10 flex items-end justify-between px-6 sm:px-9 py-5 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
            <div className="text-[11px] sm:text-xs text-white/75 font-mono-tabular whitespace-nowrap">
              <span>{frontChapter.regionTag}</span>
              <span className="mx-1.5 sm:mx-2 text-white/40" aria-hidden="true">
                ·
              </span>
              <span>
                {RECAP_PRESET_GIFS.length} Trend · {TOTAL_GLOBE_TILES_LABEL} GIF
              </span>
            </div>

            {autoplayStatus === 'needs-gesture' && (
              <div className="text-[11px] text-white/75 tracking-wide">
                Ses için küreye dokun
              </div>
            )}
          </div>
        </>
      )}

      {/* Minimal Close-Up Viewer Only When Clicking Any Animated GIF Tile on the Globe */}
      {inspectedGif && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={inspectedGif.title}
          onClick={() => setInspectedGif(null)}
          className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md rounded-2xl overflow-hidden bg-[#0c0c10] border border-white/15 shadow-[0_32px_90px_rgba(0,0,0,0.9)]"
          >
            <button
              type="button"
              onClick={() => setInspectedGif(null)}
              aria-label="Kapat"
              className="absolute right-3 top-3 z-10 inline-flex items-center justify-center w-8 h-8 rounded-full bg-black/70 text-white/85 hover:text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>

            <img
              src={inspectedGif.url}
              alt={inspectedGif.title}
              referrerPolicy="no-referrer"
              className="w-full max-h-[65dvh] object-contain bg-[#09090d]"
            />

            <div className="px-4 py-3 flex items-center justify-between gap-3 border-t border-white/10">
              <div className="min-w-0">
                <div className="text-sm font-medium text-white truncate">
                  {inspectedGif.title}
                </div>
                <div className="text-xs text-white/55 truncate">
                  {inspectedGif.creatorHandle} · {inspectedGif.source ?? 'GIFWORLD'}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
