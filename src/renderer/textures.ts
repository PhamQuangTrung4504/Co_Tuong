import * as THREE from 'three';
import type { Color, PieceType } from '../rules/types';
import { BOARD_SURFACE_D, BOARD_SURFACE_W } from './boardGrid';

const HANZI_FONT = '"Noto Serif SC Xiangqi", "Noto Serif SC", "KaiTi", "STKaiti", serif';

const RED_HANZI: Record<PieceType, string> = {
  k: '帥',
  a: '仕',
  b: '相',
  n: '傌',
  r: '俥',
  c: '炮',
  p: '兵',
};

const BLACK_HANZI: Record<PieceType, string> = {
  k: '將',
  a: '士',
  b: '象',
  n: '馬',
  r: '車',
  c: '砲',
  p: '卒',
};

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function configureCrispTexture(
  texture: THREE.CanvasTexture,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = Math.max(1, maxAnisotropy);
  texture.needsUpdate = true;
  return texture;
}

export function createWoodGrainTexture(
  baseHex: string,
  grainHex: string,
  size = 512,
  maxAnisotropy = 8,
): THREE.CanvasTexture {
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 150; i++) {
    const y = rand() * size;
    const h = 1 + rand() * 2.2;
    ctx.fillStyle = grainHex;
    ctx.globalAlpha = 0.024 + rand() * 0.036;
    ctx.beginPath();
    ctx.moveTo(0, y);
    const wave = (rand() - 0.5) * 8;
    ctx.bezierCurveTo(size * 0.33, y + wave, size * 0.66, y - wave, size, y);
    ctx.lineTo(size, y + h);
    ctx.lineTo(0, y + h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const texture = configureCrispTexture(new THREE.CanvasTexture(canvas), maxAnisotropy);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

export function createBoardShadowTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.33,
    size / 2,
    size / 2,
    size * 0.5,
  );
  grad.addColorStop(0, 'rgba(7, 18, 15, 0.36)');
  grad.addColorStop(0.55, 'rgba(7, 18, 15, 0.16)');
  grad.addColorStop(1, 'rgba(7, 18, 15, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createPieceContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;

  ctx.clearRect(0, 0, size, size);
  const grad = ctx.createRadialGradient(c, c, 0, c, c, size * 0.49);
  grad.addColorStop(0, 'rgba(20, 11, 4, 0.14)');
  grad.addColorStop(0.82, 'rgba(20, 11, 4, 0.14)');
  grad.addColorStop(0.92, 'rgba(20, 11, 4, 0.06)');
  grad.addColorStop(1, 'rgba(20, 11, 4, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Wood-only 2048x2304 matte light-oak surface with subtle maple river wash and
 * calligraphy. Grid lines are rendered separately via vector strip geometry in boardGrid.ts.
 */
export function createBoardSurfaceTexture(maxAnisotropy = 8): THREE.CanvasTexture {
  const w = 2048;
  const h = 2304;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 220, w * 0.5, h * 0.5, h * 0.78);
  grad.addColorStop(0, '#efe0ae');
  grad.addColorStop(1, '#e7cd8c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  let seed = 4201;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 160; i++) {
    const x = rand() * w;
    ctx.strokeStyle = i % 2 === 0 ? '#9c6e32' : '#fcf0d0';
    ctx.globalAlpha = 0.011 + rand() * 0.005;
    ctx.lineWidth = 0.9 + rand() * 1.1;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + (rand() - 0.5) * 12, h * 0.35, x + (rand() - 0.5) * 12, h * 0.7, x, h);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Subtle recessed inner edge where oak panel meets raised wooden frame
  const edgeShade = 14;
  const topEdge = ctx.createLinearGradient(0, 0, 0, edgeShade);
  topEdge.addColorStop(0, 'rgba(48, 28, 12, 0.09)');
  topEdge.addColorStop(1, 'rgba(48, 28, 12, 0)');
  ctx.fillStyle = topEdge;
  ctx.fillRect(0, 0, w, edgeShade);

  const botEdge = ctx.createLinearGradient(0, h - edgeShade, 0, h);
  botEdge.addColorStop(0, 'rgba(48, 28, 12, 0)');
  botEdge.addColorStop(1, 'rgba(48, 28, 12, 0.09)');
  ctx.fillStyle = botEdge;
  ctx.fillRect(0, h - edgeShade, w, edgeShade);

  // Align river & calligraphy 1:1 with BOARD_SURFACE_W / BOARD_SURFACE_D world plane
  const padX = (w * (BOARD_SURFACE_W - 8) * 0.5) / BOARD_SURFACE_W;
  const padY = (h * (BOARD_SURFACE_D - 9) * 0.5) / BOARD_SURFACE_D;
  const cellX = (w - 2 * padX) / 8;
  const cellY = (h - 2 * padY) / 9;

  const gx = (file: number) => padX + file * cellX;
  const gy = (rankFromTop: number) => padY + rankFromTop * cellY;

  const riverGrad = ctx.createLinearGradient(0, gy(4), 0, gy(5));
  riverGrad.addColorStop(0, 'rgba(255, 250, 236, 0.16)');
  riverGrad.addColorStop(0.5, 'rgba(255, 250, 236, 0.22)');
  riverGrad.addColorStop(1, 'rgba(255, 250, 236, 0.16)');
  ctx.fillStyle = riverGrad;
  ctx.fillRect(gx(0), gy(4), cellX * 8, cellY);

  ctx.save();
  ctx.font = `700 94px ${HANZI_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const riverY = (gy(4) + gy(5)) * 0.5 + 2;
  ctx.fillStyle = '#261408';
  ctx.fillText('楚 河', gx(2), riverY);
  ctx.fillText('漢 界', gx(6), riverY);
  ctx.restore();

  return configureCrispTexture(new THREE.CanvasTexture(canvas), maxAnisotropy);
}

/**
 * Draws a centered, TextMetrics-calibrated Hanzi glyph scaled uniformly to ~69%
 * of the 768px piece face diameter with razor-sharp 2D ink.
 */
function drawCalibratedHanzi(
  ctx: CanvasRenderingContext2D,
  glyph: string,
  cx: number,
  cy: number,
  targetExtentPx: number,
  inkHex: string,
): void {
  const probeSize = 440;
  ctx.font = `700 ${probeSize}px ${HANZI_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  const probe = ctx.measureText(glyph);
  const w = Math.max(1, probe.actualBoundingBoxLeft + probe.actualBoundingBoxRight);
  const h = Math.max(1, probe.actualBoundingBoxAscent + probe.actualBoundingBoxDescent);
  const finalSize = Math.round(probeSize * (targetExtentPx / Math.max(w, h)));

  ctx.font = `700 ${finalSize}px ${HANZI_FONT}`;
  const m = ctx.measureText(glyph);
  const drawX = cx + (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2;
  const drawY = cy + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;

  ctx.fillStyle = inkHex;
  ctx.fillText(glyph, drawX, drawY);
}

export function createPieceFaceTexture(
  color: Color,
  type: PieceType,
  maxAnisotropy = 8,
): THREE.CanvasTexture {
  const size = 768;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  // Warm matte porcelain-ivory calibrated for unlit MeshBasicMaterial (no glare)
  const bg = ctx.createRadialGradient(cx, cy, 40, cx, cy, size * 0.52);
  bg.addColorStop(0, '#faf4e4');
  bg.addColorStop(0.78, '#f5ebd2');
  bg.addColorStop(1, '#ede0be');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  const ink = color === 'w' ? '#b51a13' : '#111917';
  const hairline =
    color === 'w' ? 'rgba(176, 30, 22, 0.44)' : 'rgba(24, 38, 33, 0.38)';

  // Single delicate hairline engraved accent so piece face stays clean and non-coin-like
  ctx.strokeStyle = hairline;
  ctx.lineWidth = 5.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 354, 0, Math.PI * 2);
  ctx.stroke();

  const glyph = color === 'w' ? RED_HANZI[type] : BLACK_HANZI[type];
  drawCalibratedHanzi(ctx, glyph, cx, cy, 528, ink);

  return configureCrispTexture(new THREE.CanvasTexture(canvas), maxAnisotropy);
}

export function createBanqiBackTexture(color: Color, maxAnisotropy = 8): THREE.CanvasTexture {
  const size = 768;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  const grad = ctx.createRadialGradient(cx, cy, 30, cx, cy, size * 0.54);
  if (color === 'w') {
    grad.addColorStop(0, '#922e22');
    grad.addColorStop(1, '#742118');
  } else {
    grad.addColorStop(0, '#225947');
    grad.addColorStop(1, '#174235');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const trim = color === 'w' ? '#f5e4c0' : '#e6e0cc';
  ctx.strokeStyle = trim;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, 350, 0, Math.PI * 2);
  ctx.stroke();

  drawCalibratedHanzi(ctx, '隱', cx, cy, 376, trim);

  return configureCrispTexture(new THREE.CanvasTexture(canvas), maxAnisotropy);
}
