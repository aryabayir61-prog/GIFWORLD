import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { RecapTrackId } from '../server/musicApi.ts';
import type { GifItem } from '../types/gif.ts';
import {
  ATLAS_FRAMES_PER_GIF,
  ATLAS_GIFS_PER_ROW,
  ATLAS_MAX_GIFS,
  ATLAS_SLOT_SIZE,
  decodeGifIntoSpriteAtlas,
  SPRITE_ATLAS_HEIGHT,
  SPRITE_ATLAS_WIDTH,
} from '../utils/gifAtlasDecoder.ts';
import {
  computeSpatialRegionMix,
  getGlobeCellGifIndex,
  GLOBE_MOSAIC_COLS,
  GLOBE_MOSAIC_ROWS,
  latLonToVector3,
  type RecapChapter,
  type SpatialRegionInput,
  type SpatialRegionMix,
} from '../utils/recapEngine.ts';
import {
  GLOBAL_TREND_HUBS,
  projectLonLatToCanvas,
  WORLD_LAND_POLYGONS,
} from '../utils/worldGeography.ts';

interface RecapGlobeCanvasProps {
  chapters: RecapChapter[];
  globeGifs: GifItem[];
  lockedMode?: boolean;
  reducedMotion?: boolean;
  getBeatEnergy: (nowMs: number) => number;
  onSpatialUpdate?: (
    mixes: SpatialRegionMix[],
    frontRegionId: RecapTrackId
  ) => void;
  onInspectGif?: (gif: GifItem, panX: number) => void;
}

const GLOBE_RADIUS = 1.48;
const GEO_OVERLAY_WIDTH = 2048;
const GEO_OVERLAY_HEIGHT = 1024;

// Pre-allocated scratch math objects for zero-GC render loop
const _rayMouse = new THREE.Vector2();
const _surfaceNormal = new THREE.Vector3();
const _worldPos = new THREE.Vector3();
const _viewPos = new THREE.Vector3();
const _worldNormal = new THREE.Vector3();
const _toCamera = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);
const _plateForward = new THREE.Vector3(0, 0, 1);
const _plateMat4 = new THREE.Matrix4();
const _plateQuat = new THREE.Quaternion();
const _plateScale = new THREE.Vector3(1, 1, 1);
const _platePos = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/**
 * Builds the transparent geographic overlay texture (ocean contrast + subtle grid + white coastlines)
 * composited directly inside the GPU sphere shader over the 2,592 moving GIF tiles.
 */
function createGeographicOverlayTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = GEO_OVERLAY_WIDTH;
  canvas.height = GEO_OVERLAY_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, GEO_OVERLAY_WIDTH, GEO_OVERLAY_HEIGHT);

    // Subtle deep-indigo ocean tint strictly outside land polygons
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, GEO_OVERLAY_WIDTH, GEO_OVERLAY_HEIGHT);
    for (const poly of WORLD_LAND_POLYGONS) {
      for (let i = 0; i < poly.length; i++) {
        const [lon, lat] = poly[i];
        const [px, py] = projectLonLatToCanvas(
          lon,
          lat,
          GEO_OVERLAY_WIDTH,
          GEO_OVERLAY_HEIGHT
        );
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    }
    ctx.fillStyle = 'rgba(5, 7, 16, 0.42)';
    ctx.fill('evenodd');
    ctx.restore();

    // Subtle 15° geographic graticule
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    for (let lon = -180; lon <= 180; lon += 15) {
      const [x] = projectLonLatToCanvas(lon, 0, GEO_OVERLAY_WIDTH, GEO_OVERLAY_HEIGHT);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, GEO_OVERLAY_HEIGHT);
      ctx.stroke();
    }
    for (let lat = -75; lat <= 75; lat += 15) {
      const [, y] = projectLonLatToCanvas(0, lat, GEO_OVERLAY_WIDTH, GEO_OVERLAY_HEIGHT);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(GEO_OVERLAY_WIDTH, y);
      ctx.stroke();
    }

    // Fine 72x36 tile hairlines
    const cellW = GEO_OVERLAY_WIDTH / GLOBE_MOSAIC_COLS;
    const cellH = GEO_OVERLAY_HEIGHT / GLOBE_MOSAIC_ROWS;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.lineWidth = 0.75;
    for (let c = 0; c <= GLOBE_MOSAIC_COLS; c++) {
      ctx.beginPath();
      ctx.moveTo(c * cellW, 0);
      ctx.lineTo(c * cellW, GEO_OVERLAY_HEIGHT);
      ctx.stroke();
    }
    for (let r = 0; r <= GLOBE_MOSAIC_ROWS; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * cellH);
      ctx.lineTo(GEO_OVERLAY_WIDTH, r * cellH);
      ctx.stroke();
    }

    // Crisp luminous white coastlines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.lineWidth = 2.0;
    ctx.lineJoin = 'round';
    for (const poly of WORLD_LAND_POLYGONS) {
      ctx.beginPath();
      for (let i = 0; i < poly.length; i++) {
        const [lon, lat] = poly[i];
        const [px, py] = projectLonLatToCanvas(
          lon,
          lat,
          GEO_OVERLAY_WIDTH,
          GEO_OVERLAY_HEIGHT
        );
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function seedPlaceholderAtlas(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = '#0e0e15';
  ctx.fillRect(0, 0, SPRITE_ATLAS_WIDTH, SPRITE_ATLAS_HEIGHT);
  // Subtle geometric pulse frames prior to async GIF frame decode
  for (let g = 0; g < ATLAS_MAX_GIFS; g++) {
    const row = Math.floor(g / ATLAS_GIFS_PER_ROW);
    const colBase = (g % ATLAS_GIFS_PER_ROW) * ATLAS_FRAMES_PER_GIF;
    const hue = (g * 23) % 360;
    for (let f = 0; f < ATLAS_FRAMES_PER_GIF; f++) {
      const dx = (colBase + f) * ATLAS_SLOT_SIZE;
      const dy = row * ATLAS_SLOT_SIZE;
      ctx.fillStyle = `hsl(${hue}, 26%, ${12 + f * 2}%)`;
      ctx.fillRect(dx, dy, ATLAS_SLOT_SIZE, ATLAS_SLOT_SIZE);
    }
  }
}

function buildPlateCoordinates(): Array<{ latDeg: number; lonDeg: number }> {
  const coords: Array<{ latDeg: number; lonDeg: number }> = GLOBAL_TREND_HUBS.map(
    (h) => ({ latDeg: h.latDeg, lonDeg: h.lonDeg })
  );

  const extraCount = 72;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < extraCount; i++) {
    const y = 1 - ((i + 0.5) / extraCount) * 2;
    const latDeg = (Math.asin(Math.max(-0.88, Math.min(0.88, y))) * 180) / Math.PI;
    const lonRad = ((i * goldenAngle) % (Math.PI * 2)) - Math.PI;
    const lonDeg = (lonRad * 180) / Math.PI;
    coords.push({ latDeg, lonDeg });
  }
  return coords;
}

export function RecapGlobeCanvas({
  chapters,
  globeGifs,
  lockedMode = false,
  reducedMotion = false,
  getBeatEnergy,
  onSpatialUpdate,
  onInspectGif,
}: RecapGlobeCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const lockedModeRef = useRef(lockedMode);
  lockedModeRef.current = lockedMode;

  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;

  const getBeatEnergyRef = useRef(getBeatEnergy);
  getBeatEnergyRef.current = getBeatEnergy;

  const onSpatialUpdateRef = useRef(onSpatialUpdate);
  onSpatialUpdateRef.current = onSpatialUpdate;

  const onInspectGifRef = useRef(onInspectGif);
  onInspectGifRef.current = onInspectGif;

  const chaptersRef = useRef(chapters);
  chaptersRef.current = chapters;

  const globeGifsRef = useRef(globeGifs);
  globeGifsRef.current = globeGifs;

  // Shared sprite-atlas state initialized inside WebGL mount
  const spriteAtlasCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const spriteAtlasTexRef = useRef<THREE.CanvasTexture | null>(null);
  const atlasDirtyRef = useRef(false);
  const readyGifCountRef = useRef(1);
  const decodedSlotUrlsRef = useRef<Map<number, string>>(new Map());

  // Progressively decode all curated animated GIF frames (8 frames each) into the single GPU Sprite Atlas
  useEffect(() => {
    const gifs = globeGifs.slice(0, ATLAS_MAX_GIFS);
    if (gifs.length === 0) return;

    const controller = new AbortController();
    let cancelled = false;

    const recomputeContiguousReady = () => {
      let contiguous = 0;
      while (
        contiguous < gifs.length &&
        decodedSlotUrlsRef.current.has(contiguous)
      ) {
        contiguous++;
      }
      if (contiguous > 0) {
        readyGifCountRef.current = contiguous;
      } else {
        readyGifCountRef.current = Math.max(
          readyGifCountRef.current,
          decodedSlotUrlsRef.current.size
        );
      }
      if (mountRef.current) {
        mountRef.current.dataset.readyGifs = String(readyGifCountRef.current);
      }
    };

    const copyFallbackSlot = (
      ctx: CanvasRenderingContext2D,
      canvas: HTMLCanvasElement,
      targetIdx: number
    ): boolean => {
      const firstReadyEntry = decodedSlotUrlsRef.current.entries().next();
      if (firstReadyEntry.done) return false;
      const sourceIdx = firstReadyEntry.value[0];
      if (sourceIdx === targetIdx) return false;

      const srcRow = Math.floor(sourceIdx / ATLAS_GIFS_PER_ROW);
      const srcCol = (sourceIdx % ATLAS_GIFS_PER_ROW) * ATLAS_FRAMES_PER_GIF;
      const dstRow = Math.floor(targetIdx / ATLAS_GIFS_PER_ROW);
      const dstCol = (targetIdx % ATLAS_GIFS_PER_ROW) * ATLAS_FRAMES_PER_GIF;
      const bandWidth = ATLAS_FRAMES_PER_GIF * ATLAS_SLOT_SIZE;

      ctx.drawImage(
        canvas,
        srcCol * ATLAS_SLOT_SIZE,
        srcRow * ATLAS_SLOT_SIZE,
        bandWidth,
        ATLAS_SLOT_SIZE,
        dstCol * ATLAS_SLOT_SIZE,
        dstRow * ATLAS_SLOT_SIZE,
        bandWidth,
        ATLAS_SLOT_SIZE
      );
      return true;
    };

    const runDecode = async () => {
      // Wait briefly if WebGL mount hasn't initialized canvas yet
      let attempts = 0;
      while (!spriteAtlasCanvasRef.current && attempts < 20 && !cancelled) {
        await new Promise((r) => window.setTimeout(r, 25));
        attempts++;
      }
      const canvas = spriteAtlasCanvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx || cancelled) return;

      const maxConcurrent = 10;
      let cursor = 0;
      let active = 0;

      await new Promise<void>((resolve) => {
        const pump = () => {
          if (cancelled || (cursor >= gifs.length && active === 0)) {
            resolve();
            return;
          }
          while (active < maxConcurrent && cursor < gifs.length) {
            const idx = cursor++;
            const item = gifs[idx];
            const srcUrl = item.previewUrl || item.url;
            if (decodedSlotUrlsRef.current.get(idx) === srcUrl) continue;

            active++;

            decodeGifIntoSpriteAtlas(srcUrl, idx, ctx, controller.signal)
              .then((res) => {
                if (cancelled) return;
                if (res.decodedFrames > 0) {
                  decodedSlotUrlsRef.current.set(idx, srcUrl);
                  recomputeContiguousReady();
                  atlasDirtyRef.current = true;
                } else if (copyFallbackSlot(ctx, canvas, idx)) {
                  decodedSlotUrlsRef.current.set(idx, srcUrl);
                  recomputeContiguousReady();
                  atlasDirtyRef.current = true;
                }
              })
              .catch(() => {
                if (!cancelled && copyFallbackSlot(ctx, canvas, idx)) {
                  decodedSlotUrlsRef.current.set(idx, srcUrl);
                  recomputeContiguousReady();
                  atlasDirtyRef.current = true;
                }
              })
              .finally(() => {
                active--;
                if (!cancelled) pump();
              });
          }
          if (cursor >= gifs.length && active === 0) {
            resolve();
          }
        };
        pump();
      });
    };

    runDecode().catch(() => {});

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [globeGifs]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = false;
    renderer.setClearColor(0x070709, 1);

    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    const handleContextRestored = () => {
      setWebglFailed(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070709);
    scene.fog = new THREE.FogExp2(0x070709, 0.028);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.08, 100);
    const startChapter = chaptersRef.current[1] || chaptersRef.current[0];
    const [ix, iy, iz] = latLonToVector3(
      startChapter.globeLatDeg,
      startChapter.globeLonDeg,
      4.55
    );
    camera.position.set(ix, iy, iz);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.enableZoom = true;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.055;
    controls.minDistance = 2.08;
    controls.maxDistance = 6.2;
    controls.rotateSpeed = 0.54;
    controls.zoomSpeed = 0.55;
    controls.autoRotate = !isSoftwareGl && !reducedMotionRef.current && !lockedModeRef.current;
    controls.autoRotateSpeed = 0.38;

    let userInteracting = false;
    controls.addEventListener('start', () => {
      userInteracting = true;
    });
    controls.addEventListener('end', () => {
      userInteracting = false;
    });

    const hemiLight = new THREE.HemisphereLight(0xe4ebff, 0x09090d, 1.18);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffaf2, 1.85);
    keyLight.position.set(5, 6, 4);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xeef2ff, 1.35);
    rimLight.position.set(-5, -3, -5);
    scene.add(rimLight);

    const globeGroup = new THREE.Group();
    scene.add(globeGroup);

    // 1. GPU Sprite-Atlas (4096x3072 = 384 GIFs x 8 frames) + Geographic Overlay
    const spriteCanvas = document.createElement('canvas');
    spriteCanvas.width = SPRITE_ATLAS_WIDTH;
    spriteCanvas.height = SPRITE_ATLAS_HEIGHT;
    const spriteCtx = spriteCanvas.getContext('2d');
    if (spriteCtx) {
      seedPlaceholderAtlas(spriteCtx);
    }
    spriteAtlasCanvasRef.current = spriteCanvas;

    const spriteAtlasTex = new THREE.CanvasTexture(spriteCanvas);
    spriteAtlasTex.colorSpace = THREE.SRGBColorSpace;
    spriteAtlasTex.minFilter = THREE.LinearFilter;
    spriteAtlasTex.magFilter = THREE.LinearFilter;
    spriteAtlasTex.generateMipmaps = false;
    spriteAtlasTexRef.current = spriteAtlasTex;

    const geoOverlayTex = createGeographicOverlayTexture();
    geoOverlayTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

    // Sphere PBR Material extended via onBeforeCompile to animate all 2,592 GIF tiles directly on the GPU
    const sphereShaderUniforms = {
      uSpriteAtlas: { value: spriteAtlasTex },
      uTime: { value: 0 },
      uBeat: { value: 0 },
      uGifCount: { value: 1 },
    };

    const coreGeo = new THREE.SphereGeometry(GLOBE_RADIUS, 64, 48);
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: geoOverlayTex,
      roughness: 0.72,
      metalness: 0.14,
      envMapIntensity: 0.35,
    });

    coreMat.onBeforeCompile = (shader) => {
      shader.uniforms.uSpriteAtlas = sphereShaderUniforms.uSpriteAtlas;
      shader.uniforms.uTime = sphereShaderUniforms.uTime;
      shader.uniforms.uBeat = sphereShaderUniforms.uBeat;
      shader.uniforms.uGifCount = sphereShaderUniforms.uGifCount;

      shader.fragmentShader =
        `
        uniform sampler2D uSpriteAtlas;
        uniform float uTime;
        uniform float uBeat;
        uniform float uGifCount;
        ` +
        shader.fragmentShader.replace(
          '#include <map_fragment>',
          `
          #ifdef USE_MAP
            vec4 geoOverlay = texture2D( map, vMapUv );

            float gridCols = ${GLOBE_MOSAIC_COLS}.0;
            float gridRows = ${GLOBE_MOSAIC_ROWS}.0;
            float tileCol = min(gridCols - 1.0, floor(vMapUv.x * gridCols));
            float tileRow = min(gridRows - 1.0, floor((1.0 - vMapUv.y) * gridRows));
            vec2 cellLocal = vec2(fract(vMapUv.x * gridCols), 1.0 - fract((1.0 - vMapUv.y) * gridRows));

            float cellIdx = tileRow * gridCols + tileCol;
            float safeCount = max(1.0, uGifCount);
            float gifIdx = floor(mod(cellIdx * 29.0 + tileRow * 17.0, safeCount));

            float phase = fract((cellIdx * 13.0 + tileCol * 7.0) / 64.0) * ${ATLAS_FRAMES_PER_GIF}.0;
            float frameIdx = floor(mod(uTime * (9.5 + uBeat * 2.5) + phase, ${ATLAS_FRAMES_PER_GIF}.0));

            float atlasCol = mod(gifIdx, ${ATLAS_GIFS_PER_ROW}.0) * ${ATLAS_FRAMES_PER_GIF}.0 + frameIdx;
            float atlasRow = floor(gifIdx / ${ATLAS_GIFS_PER_ROW}.0);

            vec2 paddedLocal = mix(vec2(0.025), vec2(0.975), cellLocal);
            vec2 atlasUv = vec2(
              (atlasCol + paddedLocal.x) / ${ATLAS_GIFS_PER_ROW * ATLAS_FRAMES_PER_GIF}.0,
              1.0 - (atlasRow + 1.0 - paddedLocal.y) / ${ATLAS_MAX_GIFS / ATLAS_GIFS_PER_ROW}.0
            );

            vec4 gifSample = texture2D( uSpriteAtlas, atlasUv );
            gifSample.rgb *= (0.94 + uBeat * 0.14);
            vec3 blendedTile = mix(gifSample.rgb, geoOverlay.rgb, geoOverlay.a);
            diffuseColor *= vec4( blendedTile, 1.0 );
          #endif
          `
        );
    };

    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.layers.enable(1);
    globeGroup.add(coreMesh);

    // 2. Subtle Dual Orbital Rings
    const outerRingGeo = new THREE.TorusGeometry(GLOBE_RADIUS * 1.28, 0.008, 10, 96);
    const outerRingMat = new THREE.MeshPhysicalMaterial({
      color: 0xe6e6ec,
      roughness: 0.24,
      metalness: 0.88,
      transparent: true,
      opacity: 0.42,
    });
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRing.rotation.x = Math.PI * 0.37;
    outerRing.rotation.y = Math.PI * 0.14;
    globeGroup.add(outerRing);

    const innerRingGeo = new THREE.TorusGeometry(GLOBE_RADIUS * 1.16, 0.006, 8, 84);
    const innerRingMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.28,
      metalness: 0.84,
      transparent: true,
      opacity: 0.26,
    });
    const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
    innerRing.rotation.x = -Math.PI * 0.26;
    innerRing.rotation.z = Math.PI * 0.2;
    globeGroup.add(innerRing);

    // 3. 96 Floating 3D Tangent Animated GIF Plates in ONE InstancedMesh Draw Call
    const plateCoords = buildPlateCoordinates();
    const plateCount = plateCoords.length;
    const plateGeo = new THREE.PlaneGeometry(0.14, 0.105);

    const plateGifIndices = new Float32Array(plateCount);
    const platePhases = new Float32Array(plateCount);
    for (let i = 0; i < plateCount; i++) {
      plateGifIndices[i] = (i * 7 + 3) % ATLAS_MAX_GIFS;
      platePhases[i] = (i * 1.37) % ATLAS_FRAMES_PER_GIF;
    }
    plateGeo.setAttribute(
      'aGifIndex',
      new THREE.InstancedBufferAttribute(plateGifIndices, 1)
    );
    plateGeo.setAttribute(
      'aPhase',
      new THREE.InstancedBufferAttribute(platePhases, 1)
    );

    const platesMat = new THREE.ShaderMaterial({
      uniforms: {
        uSpriteAtlas: { value: spriteAtlasTex },
        uTime: { value: 0 },
        uBeat: { value: 0 },
        uGifCount: { value: 1 },
      },
      side: THREE.DoubleSide,
      vertexShader: `
        attribute float aGifIndex;
        attribute float aPhase;
        varying vec2 vUv;
        varying float vGifIndex;
        varying float vPhase;

        void main() {
          vUv = uv;
          vGifIndex = aGifIndex;
          vPhase = aPhase;
          vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform sampler2D uSpriteAtlas;
        uniform float uTime;
        uniform float uBeat;
        uniform float uGifCount;
        varying vec2 vUv;
        varying float vGifIndex;
        varying float vPhase;

        void main() {
          float safeCount = max(1.0, uGifCount);
          float gifIdx = floor(mod(vGifIndex, safeCount));
          float frameIdx = floor(mod(uTime * (10.0 + uBeat * 3.0) + vPhase, ${ATLAS_FRAMES_PER_GIF}.0));

          float atlasCol = mod(gifIdx, ${ATLAS_GIFS_PER_ROW}.0) * ${ATLAS_FRAMES_PER_GIF}.0 + frameIdx;
          float atlasRow = floor(gifIdx / ${ATLAS_GIFS_PER_ROW}.0);

          vec2 padded = mix(vec2(0.025), vec2(0.975), vUv);
          vec2 atlasUv = vec2(
            (atlasCol + padded.x) / ${ATLAS_GIFS_PER_ROW * ATLAS_FRAMES_PER_GIF}.0,
            1.0 - (atlasRow + 1.0 - padded.y) / ${ATLAS_MAX_GIFS / ATLAS_GIFS_PER_ROW}.0
          );

          vec4 texel = texture2D(uSpriteAtlas, atlasUv);
          float edge = max(abs(vUv.x - 0.5), abs(vUv.y - 0.5));
          vec3 framed = mix(texel.rgb, vec3(0.96, 0.96, 0.98), smoothstep(0.455, 0.495, edge) * 0.72);
          gl_FragColor = vec4(framed, 1.0);
        }
      `,
    });

    const platesMesh = new THREE.InstancedMesh(plateGeo, platesMat, plateCount);
    platesMesh.layers.set(2);
    for (let i = 0; i < plateCount; i++) {
      const coord = plateCoords[i];
      const [hx, hy, hz] = latLonToVector3(
        coord.latDeg,
        coord.lonDeg,
        GLOBE_RADIUS * (1.024 + (i % 3) * 0.008)
      );
      _platePos.set(hx, hy, hz);
      _surfaceNormal.copy(_platePos).normalize();
      _plateQuat.setFromUnitVectors(_plateForward, _surfaceNormal);
      _plateMat4.compose(_platePos, _plateQuat, _plateScale);
      platesMesh.setMatrixAt(i, _plateMat4);
    }
    platesMesh.instanceMatrix.needsUpdate = true;
    platesMesh.computeBoundingSphere();
    globeGroup.add(platesMesh);

    // 4. 7 Geographic Spatial Audio Anchors
    const beaconEntries: Array<{
      id: RecapTrackId;
      group: THREE.Group;
      orbMat: THREE.MeshStandardMaterial;
      haloMat: THREE.MeshBasicMaterial;
    }> = [];

    const spireGeo = new THREE.CylinderGeometry(0.006, 0.012, 0.11, 8);
    const orbGeo = new THREE.SphereGeometry(0.028, 12, 12);
    const haloGeo = new THREE.RingGeometry(0.044, 0.056, 20);

    for (const ch of chaptersRef.current) {
      const [bx, by, bz] = latLonToVector3(
        ch.globeLatDeg,
        ch.globeLonDeg,
        GLOBE_RADIUS
      );
      const nodePos = new THREE.Vector3(bx, by, bz);
      _surfaceNormal.copy(nodePos).normalize();

      const beaconGroup = new THREE.Group();
      beaconGroup.position.copy(nodePos);
      beaconGroup.quaternion.setFromUnitVectors(_upVec, _surfaceNormal);

      const orbMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffffff,
        emissiveIntensity: 0.35,
        roughness: 0.2,
        metalness: 0.4,
      });

      const spire = new THREE.Mesh(spireGeo, orbMat);
      spire.position.y = 0.055;
      beaconGroup.add(spire);

      const orb = new THREE.Mesh(orbGeo, orbMat);
      orb.position.y = 0.125;
      beaconGroup.add(orb);

      const haloMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.35,
      });
      const halo = new THREE.Mesh(haloGeo, haloMat);
      halo.rotation.x = Math.PI / 2;
      halo.position.y = 0.015;
      beaconGroup.add(halo);

      globeGroup.add(beaconGroup);
      beaconEntries.push({
        id: ch.id,
        group: beaconGroup,
        orbMat,
        haloMat,
      });
    }

    // 5. Starfield Dust Particles
    const starCount = 340;
    const starPositions = new Float32Array(starCount * 3);
    let starSeed = 9182;
    const starRand = () => {
      starSeed = (starSeed * 1664525 + 1013904223) >>> 0;
      return starSeed / 4294967296;
    };
    for (let i = 0; i < starCount; i++) {
      const r = 6 + starRand() * 14;
      const theta = starRand() * Math.PI * 2;
      const phi = Math.acos(2 * starRand() - 1);
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      starPositions[i * 3 + 2] = r * Math.cos(phi);
    }
    const starsGeo = new THREE.BufferGeometry();
    starsGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starsMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.04,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.42,
    });
    const starField = new THREE.Points(starsGeo, starsMat);
    scene.add(starField);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const raycaster = new THREE.Raycaster();
    let pointerDownPos = { x: 0, y: 0 };

    const handlePointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (lockedModeRef.current || !onInspectGifRef.current) return;
      const moved = Math.hypot(
        e.clientX - pointerDownPos.x,
        e.clientY - pointerDownPos.y
      );
      if (moved > 7) return;

      const rect = renderer.domElement.getBoundingClientRect();
      _rayMouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _rayMouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      const gifs = globeGifsRef.current;
      if (!gifs || gifs.length === 0) return;
      const safeCount = Math.max(1, readyGifCountRef.current);

      // 1. Check floating 3D GIF plates (layer 2)
      raycaster.layers.set(2);
      raycaster.setFromCamera(_rayMouse, camera);
      const plateHits = raycaster.intersectObject(platesMesh, false);
      if (plateHits.length > 0 && plateHits[0].instanceId !== undefined) {
        const instId = plateHits[0].instanceId;
        const gifIdx = Math.floor(plateGifIndices[instId] % safeCount);
        const picked = gifs[gifIdx % gifs.length];
        if (picked) {
          onInspectGifRef.current(picked, _rayMouse.x);
          return;
        }
      }

      // 2. Fallback: raycast directly against any of the 2,592 moving GIF tiles on the sphere (layer 1)
      raycaster.layers.set(1);
      raycaster.setFromCamera(_rayMouse, camera);
      const sphereHits = raycaster.intersectObject(coreMesh, false);
      if (sphereHits.length > 0 && sphereHits[0].uv) {
        const uv = sphereHits[0].uv;
        const col = Math.min(
          GLOBE_MOSAIC_COLS - 1,
          Math.max(0, Math.floor(uv.x * GLOBE_MOSAIC_COLS))
        );
        const row = Math.min(
          GLOBE_MOSAIC_ROWS - 1,
          Math.max(0, Math.floor((1 - uv.y) * GLOBE_MOSAIC_ROWS))
        );
        const gifIdx = getGlobeCellGifIndex(col, row, safeCount);
        const picked = gifs[gifIdx % gifs.length];
        if (picked) {
          onInspectGifRef.current(picked, _rayMouse.x);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(container.clientWidth, 320);
      const h = Math.max(container.clientHeight, 320);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    let lastTimeMs = performance.now();
    const startTimeMs = lastTimeMs;
    let lastAtlasUploadMs = 0;
    let lastSpatialUpdateMs = 0;
    let activeFrontId: RecapTrackId = 'school';
    let frameId = 0;
    let disposed = false;

    function updateSpatialAudio(nowMs: number) {
      if (nowMs - lastSpatialUpdateMs < 50 || !onSpatialUpdateRef.current) return;
      lastSpatialUpdateMs = nowMs;

      camera.updateMatrixWorld();
      globeGroup.updateMatrixWorld();

      const inputs: SpatialRegionInput[] = [];
      for (const b of beaconEntries) {
        b.group.getWorldPosition(_worldPos);
        _worldNormal.copy(_worldPos).normalize();
        _toCamera.copy(camera.position).sub(_worldPos).normalize();
        const facingDot = _worldNormal.dot(_toCamera);

        _viewPos.copy(_worldPos).applyMatrix4(camera.matrixWorldInverse);
        inputs.push({
          id: b.id,
          viewX: _viewPos.x,
          viewY: _viewPos.y,
          facingDot,
        });
      }

      const { mixes, frontRegionId } = computeSpatialRegionMix(inputs, GLOBE_RADIUS);
      activeFrontId = frontRegionId;
      onSpatialUpdateRef.current(mixes, frontRegionId);
    }

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    function tick() {
      if (disposed) return;
      const nowMs = performance.now();
      const delta = Math.min((nowMs - lastTimeMs) / 1000, 0.1);
      lastTimeMs = nowMs;
      const elapsed = (nowMs - startTimeMs) / 1000;
      const beat = reducedMotionRef.current ? 0 : getBeatEnergyRef.current(nowMs);

      // Flush newly decoded animated GIF slots onto the GPU once cleanly (throttled during decode)
      if (atlasDirtyRef.current && nowMs - lastAtlasUploadMs > 280) {
        atlasDirtyRef.current = false;
        lastAtlasUploadMs = nowMs;
        spriteAtlasTex.needsUpdate = true;
      }

      const animTime = reducedMotionRef.current ? 0 : elapsed;
      const readyCount = Math.max(1, readyGifCountRef.current);

      sphereShaderUniforms.uTime.value = animTime;
      sphereShaderUniforms.uBeat.value = beat;
      sphereShaderUniforms.uGifCount.value = readyCount;

      platesMat.uniforms.uTime.value = animTime;
      platesMat.uniforms.uBeat.value = beat;
      platesMat.uniforms.uGifCount.value = readyCount;

      const camDist = camera.position.length();
      const zoomNorm = Math.max(0, Math.min(1, (camDist - 2.08) / 2.5));
      controls.rotateSpeed = 0.16 + zoomNorm * 0.42;
      controls.autoRotate =
        !isSoftwareGl &&
        !reducedMotionRef.current &&
        !userInteracting &&
        (lockedModeRef.current || camDist > 2.45);

      const pulseScale = 1 + beat * 0.036;
      outerRing.scale.setScalar(pulseScale);
      outerRingMat.opacity = 0.34 + beat * 0.36;
      innerRing.scale.setScalar(1 + beat * 0.025);

      if (!reducedMotionRef.current) {
        outerRing.rotation.z += delta * (0.1 + beat * 0.18);
        innerRing.rotation.y -= delta * (0.14 + beat * 0.16);
        starField.rotation.y += delta * 0.014;
      }

      if (lockedModeRef.current && !reducedMotionRef.current) {
        globeGroup.rotation.y += delta * 0.14;
      }

      for (const b of beaconEntries) {
        const isFront = !lockedModeRef.current && b.id === activeFrontId;
        const targetScale = isFront ? 1.35 + beat * 0.25 : 0.78;
        b.group.scale.setScalar(
          THREE.MathUtils.lerp(b.group.scale.x, targetScale, Math.min(1, delta * 7))
        );
        b.orbMat.emissiveIntensity = isFront ? 1.15 + beat * 0.85 : 0.2;
        b.orbMat.color.setHex(isFront ? 0xffffff : 0x7a7a88);
        b.haloMat.opacity = isFront ? 0.55 + Math.sin(elapsed * 4.5) * 0.18 : 0.14;
      }

      controls.update();
      updateSpatialAudio(nowMs);

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      controls.dispose();
      coreGeo.dispose();
      coreMat.dispose();
      spriteAtlasTex.dispose();
      geoOverlayTex.dispose();
      outerRingGeo.dispose();
      outerRingMat.dispose();
      innerRingGeo.dispose();
      innerRingMat.dispose();
      plateGeo.dispose();
      platesMat.dispose();
      spireGeo.dispose();
      orbGeo.dispose();
      haloGeo.dispose();
      for (const b of beaconEntries) {
        b.orbMat.dispose();
        b.haloMat.dispose();
      }
      starsGeo.dispose();
      starsMat.dispose();
      renderer.dispose();
    };
  }, []);

  if (webglFailed) {
    return (
      <div
        data-testid="recap-globe-fallback"
        className="w-full h-full flex items-center justify-center bg-[#070709]"
      >
        <div className="relative w-64 h-64 rounded-full border border-white/20 flex items-center justify-center">
          <div className="w-44 h-44 rounded-full border border-white/15 flex items-center justify-center">
            <span className="font-mono-tabular text-xs tracking-widest text-white/70">
              2026 KÜRE
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      data-testid="recap-globe-canvas"
      className="w-full h-full cursor-grab active:cursor-grabbing"
    />
  );
}
