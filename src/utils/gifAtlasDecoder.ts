export const ATLAS_MAX_GIFS = 384;
export const ATLAS_FRAMES_PER_GIF = 8;
export const ATLAS_GIFS_PER_ROW = 8;
export const ATLAS_COLS_TOTAL = ATLAS_GIFS_PER_ROW * ATLAS_FRAMES_PER_GIF; // 64
export const ATLAS_ROWS_TOTAL = ATLAS_MAX_GIFS / ATLAS_GIFS_PER_ROW; // 48
export const ATLAS_SLOT_SIZE = 64;
export const SPRITE_ATLAS_WIDTH = ATLAS_COLS_TOTAL * ATLAS_SLOT_SIZE; // 4096
export const SPRITE_ATLAS_HEIGHT = ATLAS_ROWS_TOTAL * ATLAS_SLOT_SIZE; // 3072

type NativeImageDecoderCtor = new (init: {
  data: BufferSource;
  type: string;
}) => {
  tracks: {
    ready: Promise<void>;
    selectedTrack: { frameCount: number } | null;
  };
  decode: (opts: { frameIndex: number }) => Promise<{
    image: CanvasImageSource & {
      close?: () => void;
      displayWidth?: number;
      displayHeight?: number;
      codedWidth?: number;
      codedHeight?: number;
    };
  }>;
  close: () => void;
};

/**
 * Draws a frame centered with object-cover scaling into a target slot on the sprite atlas.
 */
function drawCoverIntoSlot(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  dx: number,
  dy: number,
  size: number
): void {
  if (srcW <= 0 || srcH <= 0) return;
  const scale = Math.max(size / srcW, size / srcH);
  const drawW = srcW * scale;
  const drawH = srcH * scale;
  const offsetX = dx + (size - drawW) * 0.5;
  const offsetY = dy + (size - drawH) * 0.5;

  ctx.save();
  ctx.beginPath();
  ctx.rect(dx, dy, size, size);
  ctx.clip();
  ctx.drawImage(source, offsetX, offsetY, drawW, drawH);
  ctx.restore();
}

function getSourceDims(source: unknown): [number, number] {
  const s = (source && typeof source === 'object' ? source : {}) as Record<
    string,
    unknown
  >;
  const pickNum = (val: unknown) =>
    typeof val === 'number' && val > 0 ? val : 0;
  const w =
    pickNum(s.displayWidth) ||
    pickNum(s.codedWidth) ||
    pickNum(s.naturalWidth) ||
    pickNum(s.width) ||
    128;
  const h =
    pickNum(s.displayHeight) ||
    pickNum(s.codedHeight) ||
    pickNum(s.naturalHeight) ||
    pickNum(s.height) ||
    128;
  return [w, h];
}

/**
 * Fetches an animated GIF URL and decodes up to ATLAS_FRAMES_PER_GIF evenly-spaced
 * animation frames directly into the 4096x3072 GPU sprite atlas using WebCodecs ImageDecoder
 * (with clean HTMLImageElement fallback when ImageDecoder is unavailable).
 */
export async function decodeGifIntoSpriteAtlas(
  url: string,
  gifIndex: number,
  atlasCtx: CanvasRenderingContext2D,
  signal?: AbortSignal
): Promise<{ decodedFrames: number; animated: boolean }> {
  if (gifIndex < 0 || gifIndex >= ATLAS_MAX_GIFS) {
    return { decodedFrames: 0, animated: false };
  }

  const slotRow = Math.floor(gifIndex / ATLAS_GIFS_PER_ROW);
  const slotColBase = (gifIndex % ATLAS_GIFS_PER_ROW) * ATLAS_FRAMES_PER_GIF;
  const dy = slotRow * ATLAS_SLOT_SIZE;

  const response = await fetch(url, {
    mode: 'cors',
    referrerPolicy: 'no-referrer',
    signal,
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const arrayBuffer = await response.arrayBuffer();
  if (signal?.aborted) {
    return { decodedFrames: 0, animated: false };
  }

  const ImageDecoderApi =
    typeof window !== 'undefined'
      ? (window as unknown as { ImageDecoder?: NativeImageDecoderCtor }).ImageDecoder
      : undefined;

  if (ImageDecoderApi) {
    let decoder: InstanceType<NativeImageDecoderCtor> | null = null;
    try {
      decoder = new ImageDecoderApi({
        data: arrayBuffer,
        type: 'image/gif',
      });
      await decoder.tracks.ready;

      const totalFrames = Math.max(
        1,
        decoder.tracks.selectedTrack?.frameCount || 1
      );
      let drawn = 0;

      for (let f = 0; f < ATLAS_FRAMES_PER_GIF; f++) {
        if (signal?.aborted) break;
        const targetIdx =
          totalFrames <= 1
            ? 0
            : Math.min(
                totalFrames - 1,
                Math.floor((f / ATLAS_FRAMES_PER_GIF) * totalFrames)
              );
        const decoded = await decoder.decode({ frameIndex: targetIdx });
        const frameImg = decoded.image;
        const [sw, sh] = getSourceDims(frameImg);
        const dx = (slotColBase + f) * ATLAS_SLOT_SIZE;
        drawCoverIntoSlot(
          atlasCtx,
          frameImg,
          sw,
          sh,
          dx,
          dy,
          ATLAS_SLOT_SIZE
        );
        frameImg.close?.();
        drawn++;
      }

      return {
        decodedFrames: drawn,
        animated: totalFrames > 1,
      };
    } catch {
      // Fall through cleanly to HTMLImageElement frame fallback
    } finally {
      try {
        decoder?.close();
      } catch {
        // Ignore close errors
      }
    }
  }

  // Fallback for browsers without WebCodecs ImageDecoder
  const blob = new Blob([arrayBuffer], { type: 'image/gif' });
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = objectUrl;
    });
    const [sw, sh] = getSourceDims(img);
    for (let f = 0; f < ATLAS_FRAMES_PER_GIF; f++) {
      const dx = (slotColBase + f) * ATLAS_SLOT_SIZE;
      drawCoverIntoSlot(atlasCtx, img, sw, sh, dx, dy, ATLAS_SLOT_SIZE);
    }
    return { decodedFrames: ATLAS_FRAMES_PER_GIF, animated: false };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
