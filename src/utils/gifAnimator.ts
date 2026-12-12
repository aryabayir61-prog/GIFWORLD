export interface DecodedGifFrames {
  frames: HTMLCanvasElement[];
  isAnimated: boolean;
}

function drawCoverCropped(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number
): void {
  if (srcW <= 0 || srcH <= 0) return;
  const srcRatio = srcW / srcH;
  const dstRatio = dstW / dstH;

  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;

  if (srcRatio > dstRatio) {
    sw = srcH * dstRatio;
    sx = (srcW - sw) * 0.5;
  } else if (srcRatio < dstRatio) {
    sh = srcW / dstRatio;
    sy = (srcH - sh) * 0.5;
  }

  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, dstW, dstH);
}

function loadStaticFallback(
  url: string,
  targetW: number,
  targetH: number,
  signal?: AbortSignal
): Promise<DecodedGifFrames | null> {
  return new Promise((resolve) => {
    if (signal?.aborted || typeof document === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';

    const onAbort = () => resolve(null);
    signal?.addEventListener('abort', onAbort, { once: true });

    img.onload = () => {
      signal?.removeEventListener('abort', onAbort);
      if (signal?.aborted || img.naturalWidth === 0) {
        resolve(null);
        return;
      }
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }
      try {
        drawCoverCropped(
          ctx,
          img,
          img.naturalWidth,
          img.naturalHeight,
          targetW,
          targetH
        );
        resolve({ frames: [canvas], isAnimated: false });
      } catch {
        resolve(null);
      }
    };

    img.onerror = () => {
      signal?.removeEventListener('abort', onAbort);
      resolve(null);
    };

    img.src = url;
  });
}

/**
 * Decodes real multi-frame animated GIF/WebP files using browser-native WebCodecs ImageDecoder
 * into lightweight offscreen canvases (releasing VideoFrame handles immediately), falling back
 * to single-frame CORS Image loading where ImageDecoder is unsupported.
 */
export async function decodeAnimatedGifFrames(
  url: string,
  targetW: number,
  targetH: number,
  maxFrames = 10,
  signal?: AbortSignal
): Promise<DecodedGifFrames | null> {
  if (!url || signal?.aborted || typeof window === 'undefined') return null;

  const hasDecoder = typeof window.ImageDecoder === 'function';
  if (!hasDecoder) {
    return loadStaticFallback(url, targetW, targetH, signal);
  }

  let decoder: ImageDecoder | null = null;
  try {
    const res = await fetch(url, { mode: 'cors', signal });
    if (!res.ok) {
      return loadStaticFallback(url, targetW, targetH, signal);
    }

    const rawType = (res.headers.get('content-type') || '').toLowerCase();
    const mimeType = rawType.includes('webp')
      ? 'image/webp'
      : rawType.includes('png')
        ? 'image/png'
        : 'image/gif';

    const supported = await window.ImageDecoder.isTypeSupported(mimeType).catch(
      () => false
    );
    if (!supported) {
      return loadStaticFallback(url, targetW, targetH, signal);
    }

    const buffer = await res.arrayBuffer();
    if (signal?.aborted || buffer.byteLength === 0) return null;

    decoder = new window.ImageDecoder({
      data: buffer,
      type: mimeType,
    });
    await decoder.tracks.ready;

    const totalFrames = Math.max(
      1,
      decoder.tracks.selectedTrack?.frameCount ?? 1
    );
    const sampleCount = Math.min(maxFrames, totalFrames);
    const frames: HTMLCanvasElement[] = [];

    for (let i = 0; i < sampleCount; i++) {
      if (signal?.aborted) break;
      const frameIdx =
        sampleCount === 1
          ? 0
          : Math.min(
              totalFrames - 1,
              Math.floor((i * totalFrames) / sampleCount)
            );
      const decoded = await decoder.decode({ frameIndex: frameIdx });
      const videoFrame = decoded.image;
      try {
        const frameCanvas = document.createElement('canvas');
        frameCanvas.width = targetW;
        frameCanvas.height = targetH;
        const ctx = frameCanvas.getContext('2d');
        if (ctx) {
          drawCoverCropped(
            ctx,
            videoFrame,
            videoFrame.displayWidth,
            videoFrame.displayHeight,
            targetW,
            targetH
          );
          frames.push(frameCanvas);
        }
      } finally {
        videoFrame.close();
      }
    }

    if (frames.length > 0) {
      return {
        frames,
        isAnimated: frames.length > 1,
      };
    }
    return loadStaticFallback(url, targetW, targetH, signal);
  } catch {
    if (signal?.aborted) return null;
    return loadStaticFallback(url, targetW, targetH, signal);
  } finally {
    try {
      decoder?.close();
    } catch {
      // Ignore decoder close cleanup errors
    }
  }
}
