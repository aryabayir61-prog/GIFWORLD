import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.resolve(process.cwd(), 'public/gifs');
fs.mkdirSync(OUT_DIR, { recursive: true });

// Pure JS GIF89a LZW encoder (256-color Global Color Table, infinite loop)
function encodeGif(width, height, paletteRGB, framesIndices, delayCs = 5) {
  const chunks = [];
  const pushBytes = (...bytes) => chunks.push(Uint8Array.from(bytes));
  const pushU16 = (v) => chunks.push(Uint8Array.from([v & 0xff, (v >> 8) & 0xff]));

  // Header
  chunks.push(Buffer.from('GIF89a', 'ascii'));

  // Logical Screen Descriptor (256 colors -> packed = 0xF7)
  pushU16(width);
  pushU16(height);
  pushBytes(0xf7, 0x00, 0x00);

  // Global Color Table (256 * 3 bytes)
  const gct = new Uint8Array(256 * 3);
  for (let i = 0; i < Math.min(256, paletteRGB.length); i++) {
    gct[i * 3] = paletteRGB[i][0] & 0xff;
    gct[i * 3 + 1] = paletteRGB[i][1] & 0xff;
    gct[i * 3 + 2] = paletteRGB[i][2] & 0xff;
  }
  chunks.push(gct);

  // Netscape 2.0 Loop Extension (infinite loop)
  pushBytes(0x21, 0xff, 0x0b);
  chunks.push(Buffer.from('NETSCAPE2.0', 'ascii'));
  pushBytes(0x03, 0x01, 0x00, 0x00, 0x00);

  // Encode each frame
  for (const indices of framesIndices) {
    // Graphic Control Extension
    pushBytes(0x21, 0xf9, 0x04, 0x04);
    pushU16(delayCs);
    pushBytes(0x00, 0x00);

    // Image Descriptor
    pushBytes(0x2c);
    pushU16(0);
    pushU16(0);
    pushU16(width);
    pushU16(height);
    pushBytes(0x00);

    // LZW Image Data (min code size = 8)
    pushBytes(0x08);
    const lzwData = lzwEncode(indices, 8);
    // Split into 255-byte sub-blocks
    let offset = 0;
    while (offset < lzwData.length) {
      const len = Math.min(255, lzwData.length - offset);
      pushBytes(len);
      chunks.push(lzwData.subarray(offset, offset + len));
      offset += len;
    }
    pushBytes(0x00); // Block terminator
  }

  // Trailer
  pushBytes(0x3b);
  return Buffer.concat(chunks);
}

function lzwEncode(indices, minCodeSize) {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;

  // Use flat Int32Array trie for fast LZW lookup (max 4096 entries * 256 children is 1M, too big per frame;
  // instead use hash map or flat open-addressing table of size 16384!)
  const TABLE_SIZE = 16384;
  const keys = new Int32Array(TABLE_SIZE);
  const vals = new Int16Array(TABLE_SIZE);

  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;

  const out = [];
  let bitBuf = 0;
  let bitCount = 0;

  const emit = (code) => {
    bitBuf |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      out.push(bitBuf & 0xff);
      bitBuf >>>= 8;
      bitCount -= 8;
    }
  };

  const resetTable = () => {
    keys.fill(-1);
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
  };

  resetTable();
  emit(clearCode);

  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    let slot = ((key * 2654435761) >>> 18) & (TABLE_SIZE - 1);
    let found = -1;
    while (keys[slot] !== -1) {
      if (keys[slot] === key) {
        found = vals[slot];
        break;
      }
      slot = (slot + 1) & (TABLE_SIZE - 1);
    }

    if (found !== -1) {
      prefix = found;
    } else {
      emit(prefix);
      if (nextCode < 4096) {
        keys[slot] = key;
        vals[slot] = nextCode++;
        if (nextCode - 1 === (1 << codeSize) && codeSize < 12) {
          codeSize++;
        }
      } else {
        emit(clearCode);
        resetTable();
      }
      prefix = k;
    }
  }

  emit(prefix);
  emit(eoiCode);
  if (bitCount > 0) {
    out.push(bitBuf & 0xff);
  }
  return Uint8Array.from(out);
}

// Helper: build 256-color palette from color stops
function makeGradientPalette(stops) {
  const pal = [];
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    // find stops
    let s0 = stops[0];
    let s1 = stops[stops.length - 1];
    for (let j = 0; j < stops.length - 1; j++) {
      if (t >= stops[j].t && t <= stops[j + 1].t) {
        s0 = stops[j];
        s1 = stops[j + 1];
        break;
      }
    }
    const span = s1.t - s0.t || 1;
    const f = Math.max(0, Math.min(1, (t - s0.t) / span));
    pal.push([
      Math.round(s0.c[0] + (s1.c[0] - s0.c[0]) * f),
      Math.round(s0.c[1] + (s1.c[1] - s0.c[1]) * f),
      Math.round(s0.c[2] + (s1.c[2] - s0.c[2]) * f),
    ]);
  }
  return pal;
}

// Multi-hue 6x7x6 RGB palette (252 colors) + 4 grayscale
function makeRgbPalette() {
  const pal = [];
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 7; g++) {
      for (let b = 0; b < 6; b++) {
        pal.push([
          Math.round((r / 5) * 255),
          Math.round((g / 6) * 255),
          Math.round((b / 5) * 255),
        ]);
      }
    }
  }
  while (pal.length < 256) pal.push([255, 255, 255]);
  return pal;
}

const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

function rgbToIdx(r, g, b, x = 0, y = 0) {
  const dither = (BAYER4[y & 3][x & 3] / 16 - 0.5);
  const ri = Math.max(0, Math.min(5, Math.round((r / 255) * 5 + dither)));
  const gi = Math.max(0, Math.min(6, Math.round((g / 255) * 6 + dither)));
  const bi = Math.max(0, Math.min(5, Math.round((b / 255) * 5 + dither)));
  return ri * 42 + gi * 6 + bi;
}

function clamp255(v) {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function renderFrames(w, h, numFrames, fn) {
  const frames = [];
  for (let f = 0; f < numFrames; f++) {
    const phase = (f / numFrames) * Math.PI * 2;
    const buf = new Uint8Array(w * h);
    fn(buf, w, h, phase, f, numFrames);
    frames.push(buf);
  }
  return frames;
}

const specs = [
  {
    name: 'liquid-mercury',
    w: 240,
    h: 320,
    frames: 24,
    delay: 5,
    palette: makeGradientPalette([
      { t: 0, c: [8, 8, 10] },
      { t: 0.35, c: [38, 40, 46] },
      { t: 0.65, c: [155, 160, 170] },
      { t: 0.88, c: [235, 238, 245] },
      { t: 1, c: [255, 255, 255] },
    ]),
    draw: (buf, w, h, p) => {
      const blobs = [
        [0.5 + 0.25 * Math.cos(p), 0.35 + 0.18 * Math.sin(p), 0.22],
        [0.5 - 0.24 * Math.sin(p), 0.55 + 0.2 * Math.cos(p), 0.24],
        [0.5 + 0.2 * Math.sin(p * 2), 0.72 - 0.15 * Math.cos(p), 0.18],
        [0.5 + 0.15 * Math.cos(p + 2), 0.25 + 0.12 * Math.sin(p * 2), 0.16],
      ];
      for (let y = 0; y < h; y++) {
        const ny = y / h;
        for (let x = 0; x < w; x++) {
          const nx = x / w;
          let field = 0;
          for (const [bx, by, br] of blobs) {
            const dx = (nx - bx) * (w / h);
            const dy = ny - by;
            field += (br * br) / (dx * dx + dy * dy + 0.008);
          }
          const val = Math.min(1, Math.max(0, (field - 0.85) * 0.48));
          const highlight = val > 0.45 ? Math.pow(Math.sin(val * Math.PI * 1.4), 2) * 0.35 : 0;
          buf[y * w + x] = clamp255((val + highlight) * 255);
        }
      }
    },
  },
  {
    name: 'solar-eclipse',
    w: 280,
    h: 280,
    frames: 24,
    delay: 5,
    palette: makeGradientPalette([
      { t: 0, c: [5, 5, 8] },
      { t: 0.35, c: [80, 20, 8] },
      { t: 0.65, c: [230, 105, 20] },
      { t: 0.88, c: [255, 215, 110] },
      { t: 1, c: [255, 252, 240] },
    ]),
    draw: (buf, w, h, p) => {
      for (let y = 0; y < h; y++) {
        const dy = (y - h / 2) / (h / 2);
        for (let x = 0; x < w; x++) {
          const dx = (x - w / 2) / (w / 2);
          const r = Math.hypot(dx, dy);
          const a = Math.atan2(dy, dx);
          const flare =
            0.06 * Math.sin(a * 5 + p) +
            0.04 * Math.cos(a * 9 - p * 2) +
            0.03 * Math.sin(a * 13 + p * 3);
          const ring = Math.exp(-Math.pow((r - (0.44 + flare)) * 7.5, 2));
          const innerMask = r < 0.41 ? Math.max(0, (r - 0.36) * 8) : 1;
          const halo = Math.max(0, 0.38 - Math.abs(r - 0.45) * 0.6) * (r > 0.4 ? 1 : 0);
          const v = Math.min(1, (ring * 0.92 + halo) * innerMask);
          buf[y * w + x] = clamp255(v * 255);
        }
      }
    },
  },
  {
    name: 'op-art-vortex',
    w: 240,
    h: 340,
    frames: 20,
    delay: 4,
    palette: makeGradientPalette([
      { t: 0, c: [8, 8, 8] },
      { t: 0.5, c: [128, 128, 128] },
      { t: 1, c: [250, 250, 250] },
    ]),
    draw: (buf, w, h, p) => {
      for (let y = 0; y < h; y++) {
        const dy = (y - h / 2) / 110;
        for (let x = 0; x < w; x++) {
          const dx = (x - w / 2) / 110;
          const r = Math.hypot(dx, dy) + 0.001;
          const a = Math.atan2(dy, dx);
          const twist = Math.sin(r * 5.2 - p) * 0.7;
          const stripe1 = Math.sin((1.8 / (r + 0.14)) * Math.PI + p * 2);
          const stripe2 = Math.sin(a * 8 + twist * 3);
          const v = 0.5 + 0.5 * Math.tanh(stripe1 * stripe2 * 3.5);
          buf[y * w + x] = clamp255(v * 255);
        }
      }
    },
  },
  {
    name: 'synthwave-horizon',
    w: 320,
    h: 220,
    frames: 24,
    delay: 5,
    palette: makeRgbPalette(),
    draw: (buf, w, h, p, f, total) => {
      const horizon = Math.floor(h * 0.54);
      const scroll = f / total;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          let r = 10, g = 6, b = 26;
          if (y < horizon) {
            // Sky gradient + sun
            const sy = y / horizon;
            r = 16 + sy * 85;
            g = 8 + sy * 20;
            b = 42 + sy * 58;
            const dx = (x - w / 2) / 56;
            const dy = (y - (horizon - 22)) / 56;
            const dist = Math.hypot(dx, dy);
            if (dist < 1) {
              const band = Math.sin(y * 0.55 - p) > -0.45 || y < horizon - 46;
              if (band) {
                const sunT = 1 - Math.max(0, (horizon - y) / 80);
                r = 255;
                g = Math.round(70 + (1 - sunT) * 165);
                b = Math.round(130 - sunT * 60);
              }
            }
          } else {
            // Perspective grid
            const py = (y - horizon + 1) / (h - horizon);
            const z = 1 / (py + 0.06);
            const gx = ((x - w / 2) / w) * z * 4.5;
            const gz = z * 0.8 + scroll;
            const lineX = Math.abs((gx - Math.round(gx))) < 0.06 * (1 + py);
            const lineZ = Math.abs((gz - Math.round(gz))) < 0.08;
            if (lineX || lineZ) {
              const glow = 0.5 + 0.5 * py;
              r = Math.round(40 + 180 * glow);
              g = Math.round(210 * glow);
              b = 255;
            } else {
              r = 12;
              g = 6;
              b = Math.round(28 + py * 35);
            }
          }
          buf[y * w + x] = rgbToIdx(r, g, b, x, y);
        }
      }
    },
  },
  {
    name: 'aurora-curtain',
    w: 260,
    h: 320,
    frames: 24,
    delay: 5,
    palette: makeRgbPalette(),
    draw: (buf, w, h, p) => {
      for (let y = 0; y < h; y++) {
        const ny = y / h;
        for (let x = 0; x < w; x++) {
          const nx = x / w;
          const ridge = 0.78 + 0.08 * Math.sin(nx * 7 + 0.5) + 0.04 * Math.cos(nx * 15);
          if (ny > ridge) {
            buf[y * w + x] = rgbToIdx(6, 10, 14, x, y);
            continue;
          }
          const wave = Math.sin(nx * 6 + p + Math.sin(ny * 4 - p) * 1.1);
          const curtain = Math.exp(-Math.pow((ny - (0.36 + 0.14 * wave)) * 3.8, 2));
          const shimmer = 0.65 + 0.35 * Math.sin(nx * 24 - p * 2 + ny * 6);
          const intensity = curtain * shimmer;
          const r = 8 + intensity * 70;
          const g = 14 + intensity * 235;
          const b = 32 + intensity * 175 + (1 - ny) * 20;
          buf[y * w + x] = rgbToIdx(r, g, b, x, y);
        }
      }
    },
  },
  {
    name: 'ocean-biolum',
    w: 300,
    h: 225,
    frames: 24,
    delay: 5,
    palette: makeGradientPalette([
      { t: 0, c: [4, 10, 26] },
      { t: 0.4, c: [10, 42, 86] },
      { t: 0.72, c: [24, 165, 195] },
      { t: 0.92, c: [140, 248, 255] },
      { t: 1, c: [240, 255, 255] },
    ]),
    draw: (buf, w, h, p) => {
      for (let y = 0; y < h; y++) {
        const ny = y / h;
        for (let x = 0; x < w; x++) {
          const nx = x / w;
          const w1 = Math.sin(nx * 9 + p + ny * 3);
          const w2 = Math.cos(nx * 14 - p * 2 + ny * 5);
          const crest = Math.pow(Math.max(0, 0.5 + 0.28 * w1 + 0.22 * w2), 2.1);
          const depth = 0.12 + 0.35 * ny;
          buf[y * w + x] = clamp255(Math.min(1, crest * 0.85 + depth * 0.45) * 255);
        }
      }
    },
  },
  {
    name: 'cosmic-nebula',
    w: 260,
    h: 260,
    frames: 24,
    delay: 5,
    palette: makeRgbPalette(),
    draw: (buf, w, h, p) => {
      for (let y = 0; y < h; y++) {
        const dy = (y - h / 2) / (h / 2);
        for (let x = 0; x < w; x++) {
          const dx = (x - w / 2) / (w / 2);
          const r = Math.hypot(dx, dy);
          const a = Math.atan2(dy, dx) + r * 2.2 - p * 0.5;
          const swirl = 0.5 + 0.5 * Math.sin(a * 3 + Math.sin(r * 6 - p));
          const dust = Math.exp(-r * 1.35) * (0.45 + 0.55 * swirl);
          const core = Math.exp(-r * r * 14);
          const rCol = 10 + dust * 195 + core * 240;
          const gCol = 8 + dust * 75 + core * 220;
          const bCol = 24 + dust * 235 + core * 255;
          buf[y * w + x] = rgbToIdx(clamp255(rCol), clamp255(gCol), clamp255(bCol), x, y);
        }
      }
    },
  },
  {
    name: 'neon-pendulum',
    w: 280,
    h: 210,
    frames: 24,
    delay: 4,
    palette: makeRgbPalette(),
    draw: (buf, w, h, p) => {
      buf.fill(rgbToIdx(10, 10, 14));
      const count = 11;
      for (let i = 0; i < count; i++) {
        const cx = ((i + 1) / (count + 1)) * w;
        const cy = h * (0.5 + 0.34 * Math.sin(p + i * 0.55));
        const hueT = i / (count - 1);
        const cr = 80 + 175 * Math.sin(hueT * Math.PI);
        const cg = 140 + 115 * Math.cos(hueT * Math.PI);
        const cb = 255 - 120 * hueT;
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const d = Math.hypot(x - cx, y - cy);
            if (d < 16) {
              const g = Math.exp(-(d * d) / 36);
              if (g > 0.14) {
                buf[y * w + x] = rgbToIdx(
                  clamp255(10 + cr * g),
                  clamp255(10 + cg * g),
                  clamp255(14 + cb * g),
                  x,
                  y
                );
              }
            }
          }
        }
      }
    },
  },
  {
    name: 'vhs-glitch',
    w: 300,
    h: 200,
    frames: 20,
    delay: 4,
    palette: makeRgbPalette(),
    draw: (buf, w, h, p, f) => {
      const bandY = ((f * 13) % h);
      for (let y = 0; y < h; y++) {
        const scan = y % 3 === 0 ? 0.68 : 1.0;
        const tear = Math.abs(y - bandY) < 12 ? Math.sin(y * 0.9 + p * 3) * 18 : 0;
        for (let x = 0; x < w; x++) {
          const sx = x + tear;
          const wave = Math.sin(sx * 0.045 + p) * Math.cos(y * 0.05 - p);
          const rr = (128 + 125 * Math.sin(wave * 3 + 0.4 + tear * 0.1)) * scan;
          const gg = (128 + 125 * Math.sin(wave * 3)) * scan;
          const bb = (128 + 125 * Math.sin(wave * 3 - 0.5)) * scan;
          buf[y * w + x] = rgbToIdx(clamp255(rr), clamp255(gg), clamp255(bb), x, y);
        }
      }
    },
  },
  {
    name: 'lava-amber',
    w: 220,
    h: 340,
    frames: 24,
    delay: 5,
    palette: makeGradientPalette([
      { t: 0, c: [18, 6, 4] },
      { t: 0.35, c: [110, 22, 8] },
      { t: 0.68, c: [230, 95, 16] },
      { t: 0.9, c: [255, 195, 55] },
      { t: 1, c: [255, 240, 180] },
    ]),
    draw: (buf, w, h, p) => {
      const orbs = [
        [0.48 + 0.16 * Math.sin(p), (0.85 - ((p / (Math.PI * 2)) % 1) * 0.7), 0.18],
        [0.52 - 0.14 * Math.cos(p), 0.25 + 0.25 * Math.sin(p), 0.21],
        [0.45 + 0.18 * Math.cos(p + 1.5), 0.62 - 0.22 * Math.cos(p), 0.17],
      ];
      for (let y = 0; y < h; y++) {
        const ny = y / h;
        for (let x = 0; x < w; x++) {
          const nx = x / w;
          let s = 0;
          for (const [ox, oy, or] of orbs) {
            const dx = (nx - ox) * (w / h);
            const dy = ny - oy;
            s += (or * or) / (dx * dx + dy * dy + 0.012);
          }
          const v = Math.min(1, Math.max(0, (s - 0.65) * 0.55));
          buf[y * w + x] = clamp255(v * 255);
        }
      }
    },
  },
  {
    name: 'sakura-drift',
    w: 240,
    h: 300,
    frames: 24,
    delay: 5,
    palette: makeRgbPalette(),
    draw: (buf, w, h, p, f, total) => {
      for (let y = 0; y < h; y++) {
        const ny = y / h;
        for (let x = 0; x < w; x++) {
          const r = 38 + ny * 85;
          const g = 24 + ny * 48;
          const b = 58 + ny * 65;
          buf[y * w + x] = rgbToIdx(r, g, b, x, y);
        }
      }
      for (let i = 0; i < 28; i++) {
        const px = ((i * 53 + f * 7 + Math.sin(p + i) * 18) % w + w) % w;
        const py = ((i * 41 + f * (h / total) * (1 + (i % 3))) % h + h) % h;
        for (let dy = -4; dy <= 4; dy++) {
          for (let dx = -5; dx <= 5; dx++) {
            if (dx * dx * 0.7 + dy * dy * 1.4 <= 14) {
              const x = Math.floor(px + dx);
              const y = Math.floor(py + dy);
              if (x >= 0 && x < w && y >= 0 && y < h) {
                buf[y * w + x] = rgbToIdx(255, 185 + (i % 4) * 15, 212);
              }
            }
          }
        }
      }
    },
  },
  {
    name: 'matrix-cascade',
    w: 240,
    h: 320,
    frames: 20,
    delay: 4,
    palette: makeGradientPalette([
      { t: 0, c: [4, 10, 6] },
      { t: 0.4, c: [8, 65, 24] },
      { t: 0.8, c: [32, 210, 88] },
      { t: 1, c: [215, 255, 225] },
    ]),
    draw: (buf, w, h, p, f, total) => {
      const cols = 20;
      const colW = w / cols;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const c = Math.floor(x / colW);
          const lx = x % colW;
          const speed = 1 + (c % 3);
          const head = (((c * 37) + (f / total) * h * speed) % h);
          const dist = ((head - y) % h + h) % h;
          const inCell = lx > 2 && lx < colW - 2 && y % 12 < 9;
          const v = inCell ? Math.max(0, 1 - dist / 150) : 0;
          buf[y * w + x] = clamp255(v * v * 255);
        }
      }
    },
  },
  {
    name: 'prism-refraction',
    w: 280,
    h: 280,
    frames: 24,
    delay: 5,
    palette: makeRgbPalette(),
    draw: (buf, w, h, p) => {
      for (let y = 0; y < h; y++) {
        const dy = (y - h / 2) / (h / 2);
        for (let x = 0; x < w; x++) {
          const dx = (x - w / 2) / (w / 2);
          const r = Math.hypot(dx, dy);
          const a = Math.atan2(dy, dx);
          const tri = Math.cos(((a - p) % ((Math.PI * 2) / 3)) - Math.PI / 3);
          const edge = Math.exp(-Math.pow((r * tri - 0.32) * 14, 2));
          const beam = dx > 0.1 && Math.abs(dy - dx * 0.25 * Math.sin(p)) < 0.25 ? Math.exp(-Math.abs(dy - (dx - 0.1) * 0.4) * 8) : 0;
          const rr = 12 + edge * 235 + beam * 255 * Math.max(0, Math.sin(dy * 9 + p));
          const gg = 12 + edge * 235 + beam * 255 * Math.max(0, Math.sin(dy * 9 + p + 2.1));
          const bb = 14 + edge * 245 + beam * 255 * Math.max(0, Math.sin(dy * 9 + p + 4.2));
          buf[y * w + x] = rgbToIdx(clamp255(rr), clamp255(gg), clamp255(bb));
        }
      }
    },
  },
  {
    name: 'bauhaus-kinetic',
    w: 260,
    h: 260,
    frames: 24,
    delay: 5,
    palette: makeRgbPalette(),
    draw: (buf, w, h, p) => {
      for (let y = 0; y < h; y++) {
        const ny = y / h;
        for (let x = 0; x < w; x++) {
          const nx = x / w;
          let r = 242, g = 236, b = 224; // warm gallery paper
          // Rotating crimson disc
          const c1x = 0.5 + 0.18 * Math.cos(p);
          const c1y = 0.45 + 0.18 * Math.sin(p);
          if (Math.hypot(nx - c1x, ny - c1y) < 0.24) {
            r = 212; g = 46; b = 38;
          }
          // Cobalt rectangle sliding
          const rx = 0.2 + 0.22 * (0.5 + 0.5 * Math.sin(p));
          if (nx > rx && nx < rx + 0.36 && ny > 0.58 && ny < 0.78) {
            r = 28; g = 68; b = 168;
          }
          // Charcoal arc
          const d2 = Math.hypot(nx - 0.5, ny - 0.5);
          if (d2 > 0.33 && d2 < 0.39 && Math.sin(Math.atan2(ny - 0.5, nx - 0.5) + p) > 0) {
            r = 22; g = 22; b = 24;
          }
          buf[y * w + x] = rgbToIdx(r, g, b);
        }
      }
    },
  },
  {
    name: 'monochrome-torus',
    w: 260,
    h: 320,
    frames: 24,
    delay: 5,
    palette: makeGradientPalette([
      { t: 0, c: [6, 6, 8] },
      { t: 0.4, c: [54, 54, 60] },
      { t: 0.78, c: [185, 188, 195] },
      { t: 1, c: [252, 252, 255] },
    ]),
    draw: (buf, w, h, p) => {
      for (let y = 0; y < h; y++) {
        const dy = (y - h / 2) / 110;
        for (let x = 0; x < w; x++) {
          const dx = (x - w / 2) / 110;
          const r = Math.hypot(dx, dy);
          const a = Math.atan2(dy, dx);
          const ringR = 0.58 + 0.12 * Math.sin(a * 2 + p);
          const tube = Math.max(0, 1 - Math.abs(r - ringR) * 4.2);
          const shade = 0.5 + 0.5 * Math.cos(a * 3 - p * 2 + r * 6);
          const v = Math.pow(tube, 1.3) * (0.35 + 0.65 * shade);
          buf[y * w + x] = clamp255(v * 255);
        }
      }
    },
  },
  {
    name: 'plasma-silk',
    w: 280,
    h: 220,
    frames: 24,
    delay: 5,
    palette: makeRgbPalette(),
    draw: (buf, w, h, p) => {
      for (let y = 0; y < h; y++) {
        const ny = (y / h) * 4;
        for (let x = 0; x < w; x++) {
          const nx = (x / w) * 4;
          const v =
            Math.sin(nx + p) +
            Math.sin(ny - p) +
            Math.sin(nx + ny + p) +
            Math.sin(Math.hypot(nx - 2, ny - 2) * 2 - p * 2);
          const rr = 128 + 127 * Math.sin(v * 0.9);
          const gg = 128 + 127 * Math.sin(v * 0.9 + 2.1);
          const bb = 128 + 127 * Math.sin(v * 0.9 + 4.2);
          buf[y * w + x] = rgbToIdx(clamp255(rr), clamp255(gg), clamp255(bb));
        }
      }
    },
  },
  {
    name: 'pixel-campfire',
    w: 240,
    h: 240,
    frames: 20,
    delay: 5,
    palette: makeRgbPalette(),
    draw: (buf, w, h, p, f) => {
      const pixel = 6;
      for (let y = 0; y < h; y += pixel) {
        for (let x = 0; x < w; x += pixel) {
          const nx = (x - w / 2) / (w / 2);
          const ny = 1 - y / h;
          let r = 14, g = 12, b = 22;
          // Ground & logs
          if (ny < 0.18) {
            r = 24; g = 18; b = 16;
            if (Math.abs(nx) < 0.35 && ny > 0.1) {
              r = 85; g = 46; b = 24;
            }
          } else {
            const flicker = 0.08 * Math.sin(ny * 10 - p * 3 + x * 0.1);
            const flameW = Math.max(0.02, 0.32 * (1 - (ny - 0.16) * 1.45));
            const d = Math.abs(nx + flicker) / flameW;
            if (ny < 0.78 && d < 1) {
              if (d < 0.38 && ny < 0.45) {
                r = 255; g = 235; b = 120;
              } else if (d < 0.72) {
                r = 255; g = 135; b = 30;
              } else {
                r = 210; g = 45; b = 18;
              }
            }
            // Sparks
            const sparkY = ((0.35 + ((f * 0.05 + (x * 0.017)) % 0.6)));
            if (Math.abs(ny - sparkY) < 0.025 && Math.abs(nx - 0.18 * Math.sin(x + p)) < 0.025) {
              r = 255; g = 210; b = 90;
            }
          }
          const idx = rgbToIdx(r, g, b);
          for (let py = 0; py < pixel && y + py < h; py++) {
            for (let px = 0; px < pixel && x + px < w; px++) {
              buf[(y + py) * w + (x + px)] = idx;
            }
          }
        }
      }
    },
  },
  {
    name: 'moon-phases',
    w: 240,
    h: 300,
    frames: 24,
    delay: 5,
    palette: makeGradientPalette([
      { t: 0, c: [6, 6, 8] },
      { t: 0.45, c: [75, 78, 86] },
      { t: 0.85, c: [215, 218, 224] },
      { t: 1, c: [252, 252, 255] },
    ]),
    draw: (buf, w, h, p) => {
      const lx = Math.cos(p);
      const lz = Math.sin(p);
      for (let y = 0; y < h; y++) {
        const dy = (y - h / 2) / 76;
        for (let x = 0; x < w; x++) {
          const dx = (x - w / 2) / 76;
          const r2 = dx * dx + dy * dy;
          if (r2 > 1) {
            // Subtle stars
            const star = ((x * 73 + y * 137) % 997 === 0) ? 180 : 6;
            buf[y * w + x] = star;
            continue;
          }
          const dz = Math.sqrt(1 - r2);
          const crater = 0.86 + 0.14 * Math.sin(dx * 16 + dy * 11) * Math.cos(dx * 9 - dy * 14);
          const dot = Math.max(0.05, dx * lx + dz * lz);
          buf[y * w + x] = clamp255(Math.min(1, dot * crater) * 255);
        }
      }
    },
  },
  {
    name: 'rain-ripples',
    w: 300,
    h: 220,
    frames: 24,
    delay: 5,
    palette: makeGradientPalette([
      { t: 0, c: [8, 10, 14] },
      { t: 0.5, c: [58, 72, 92] },
      { t: 0.85, c: [175, 198, 224] },
      { t: 1, c: [245, 250, 255] },
    ]),
    draw: (buf, w, h, p) => {
      const drops = [
        [0.28, 0.36, 0],
        [0.68, 0.52, 2.1],
        [0.48, 0.72, 4.2],
        [0.78, 0.25, 1.1],
      ];
      for (let y = 0; y < h; y++) {
        const ny = y / h;
        for (let x = 0; x < w; x++) {
          const nx = x / w;
          let amp = 0;
          for (const [dx0, dy0, off] of drops) {
            const d = Math.hypot((nx - dx0) * (w / h), ny - dy0);
            const age = ((p + off) % (Math.PI * 2)) / (Math.PI * 2);
            const radius = age * 0.55;
            const ring = Math.exp(-Math.pow((d - radius) * 24, 2)) * (1 - age);
            amp += ring;
          }
          buf[y * w + x] = clamp255(Math.min(1, 0.08 + amp * 0.9) * 255);
        }
      }
    },
  },
  {
    name: 'arcade-starfield',
    w: 300,
    h: 200,
    frames: 20,
    delay: 4,
    palette: makeRgbPalette(),
    draw: (buf, w, h, p, f, total) => {
      buf.fill(rgbToIdx(6, 6, 14));
      for (let i = 0; i < 90; i++) {
        const ang = (i * 2.39996);
        const speed = 0.2 + (i % 5) * 0.18;
        const t = ((i * 0.13 + (f / total) * speed) % 1);
        const rad = t * t * (w * 0.65);
        const x = Math.floor(w / 2 + Math.cos(ang) * rad);
        const y = Math.floor(h / 2 + Math.sin(ang) * rad * 0.72);
        if (x >= 1 && x < w - 1 && y >= 1 && y < h - 1) {
          const bright = Math.round(80 + t * 175);
          const idx = rgbToIdx(bright, bright, 255);
          buf[y * w + x] = idx;
          if (t > 0.55) {
            buf[y * w + x + 1] = idx;
            buf[(y + 1) * w + x] = idx;
          }
        }
      }
    },
  },
  {
    name: 'kinetic-wave-grid',
    w: 240,
    h: 320,
    frames: 24,
    delay: 5,
    palette: makeGradientPalette([
      { t: 0, c: [8, 8, 8] },
      { t: 0.5, c: [110, 110, 118] },
      { t: 1, c: [250, 250, 252] },
    ]),
    draw: (buf, w, h, p) => {
      for (let y = 0; y < h; y++) {
        const ny = y / h;
        for (let x = 0; x < w; x++) {
          const nx = x / w;
          const waveY = ny + 0.06 * Math.sin(nx * 14 + p + ny * 6);
          const line = Math.pow(Math.abs(Math.sin(waveY * Math.PI * 16)), 10);
          buf[y * w + x] = clamp255(line * 255);
        }
      }
    },
  },
  {
    name: 'zen-koi-pond',
    w: 260,
    h: 260,
    frames: 24,
    delay: 5,
    palette: makeRgbPalette(),
    draw: (buf, w, h, p) => {
      for (let y = 0; y < h; y++) {
        const dy = (y - h / 2) / (h / 2);
        for (let x = 0; x < w; x++) {
          const dx = (x - w / 2) / (w / 2);
          const r = Math.hypot(dx, dy);
          let rr = 14, gg = 32, bb = 38;
          // Water rings
          const ripple = 0.5 + 0.5 * Math.sin(r * 18 - p * 2);
          rr += ripple * 12; gg += ripple * 22; bb += ripple * 26;
          // Two koi swimming in circle
          for (let k = 0; k < 2; k++) {
            const ka = p + k * Math.PI;
            for (let s = 0; s < 8; s++) {
              const sa = ka - s * 0.085;
              const sr = 0.44 + 0.03 * Math.sin(p * 2 + s * 0.5);
              const kx = Math.cos(sa) * sr;
              const ky = Math.sin(sa) * sr;
              const bodyR = 0.075 * (1 - s / 9.5);
              if (Math.hypot(dx - kx, dy - ky) < bodyR) {
                if (k === 0) {
                  rr = 235; gg = s % 3 === 0 ? 235 : 74; bb = s % 3 === 0 ? 230 : 42;
                } else {
                  rr = 242; gg = 240; bb = 232;
                }
              }
            }
          }
          buf[y * w + x] = rgbToIdx(clamp255(rr), clamp255(gg), clamp255(bb));
        }
      }
    },
  },
  {
    name: 'cyber-tunnel',
    w: 260,
    h: 320,
    frames: 20,
    delay: 4,
    palette: makeRgbPalette(),
    draw: (buf, w, h, p) => {
      for (let y = 0; y < h; y++) {
        const dy = (y - h / 2) / 110;
        for (let x = 0; x < w; x++) {
          const dx = (x - w / 2) / 110;
          const r = Math.hypot(dx, dy) + 0.05;
          const a = Math.atan2(dy, dx);
          const u = 1.6 / r + p * 1.5;
          const v = (a / Math.PI) * 6;
          const grid = (Math.abs(Math.sin(u * Math.PI)) > 0.92 || Math.abs(Math.sin(v * Math.PI)) > 0.92);
          const fade = Math.min(1, r * 1.4);
          if (grid) {
            buf[y * w + x] = rgbToIdx(
              clamp255(60 * fade),
              clamp255(225 * fade),
              clamp255(255 * fade)
            );
          } else {
            buf[y * w + x] = rgbToIdx(8, 10, 22);
          }
        }
      }
    },
  },
  {
    name: 'golden-sand-dunes',
    w: 320,
    h: 220,
    frames: 24,
    delay: 5,
    palette: makeGradientPalette([
      { t: 0, c: [26, 16, 10] },
      { t: 0.4, c: [118, 72, 34] },
      { t: 0.78, c: [216, 162, 88] },
      { t: 1, c: [252, 228, 178] },
    ]),
    draw: (buf, w, h, p) => {
      for (let y = 0; y < h; y++) {
        const ny = y / h;
        for (let x = 0; x < w; x++) {
          const nx = x / w;
          const ridge = 0.5 + 0.25 * Math.sin(nx * 5 + ny * 3 + p * 0.5) + 0.25 * Math.cos(nx * 11 - p + ny * 6);
          const light = Math.min(1, Math.max(0, ridge * (0.4 + 0.6 * ny)));
          buf[y * w + x] = clamp255(light * 255);
        }
      }
    },
  },
];

for (const spec of specs) {
  const frames = renderFrames(spec.w, spec.h, spec.frames, spec.draw);
  const bytes = encodeGif(spec.w, spec.h, spec.palette, frames, spec.delay);
  const outPath = path.join(OUT_DIR, `${spec.name}.gif`);
  fs.writeFileSync(outPath, bytes);
  console.log(`Generated ${spec.name}.gif (${bytes.length} bytes, ${spec.w}x${spec.h})`);
}
