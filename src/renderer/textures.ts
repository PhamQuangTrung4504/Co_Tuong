import * as THREE from 'three';
import type { Color, PieceType } from '../rules/types';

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
  const size = 128;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;

  ctx.clearRect(0, 0, size, size);
  const grad = ctx.createRadialGradient(c, c, size * 0.0, c, c, size * 0.49);
  grad.addColorStop(0, 'rgba(22, 12, 4, 0.30)');
  grad.addColorStop(0.66, 'rgba(22, 12, 4, 0.28)');
  grad.addColorStop(0.84, 'rgba(22, 12, 4, 0.10)');
  grad.addColorStop(1, 'rgba(22, 12, 4, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * High-resolution 2048x2304 matte light-oak Xiangqi board texture with single-pass
 * razor-sharp espresso-brown grid lines, clean maple river wash, and crisp calligraphy.
 */
export function createBoardSurfaceTexture(maxAnisotropy = 8): THREE.CanvasTexture {
  const w = 2048;
  const h = 2304;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(w * 0.5, h * 0.48, 180, w * 0.5, h * 0.5, h * 0.78);
  grad.addColorStop(0, '#f1dca3');
  grad.addColorStop(0.65, '#ebd294');
  grad.addColorStop(1, '#e6c985');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  let seed = 4201;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 200; i++) {
    const x = rand() * w;
    ctx.strokeStyle = i % 2 === 0 ? '#9c6e32' : '#fcf0d0';
    ctx.globalAlpha = 0.014 + rand() * 0.008;
    ctx.lineWidth = 1.0 + rand() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + (rand() - 0.5) * 14, h * 0.35, x + (rand() - 0.5) * 14, h * 0.7, x, h);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Subtle recessed inner edge where oak panel meets raised wooden frame
  const edgeShade = 18;
  const topEdge = ctx.createLinearGradient(0, 0, 0, edgeShade);
  topEdge.addColorStop(0, 'rgba(48, 28, 12, 0.12)');
  topEdge.addColorStop(1, 'rgba(48, 28, 12, 0)');
  ctx.fillStyle = topEdge;
  ctx.fillRect(0, 0, w, edgeShade);

  const botEdge = ctx.createLinearGradient(0, h - edgeShade, 0, h);
  botEdge.addColorStop(0, 'rgba(48, 28, 12, 0)');
  botEdge.addColorStop(1, 'rgba(48, 28, 12, 0.1)');
  ctx.fillStyle = botEdge;
  ctx.fillRect(0, h - edgeShade, w, edgeShade);

  // Match 9.6 x 10.6 world plane (0.8 world margin) so squareToWorld aligns 1:1 with intersections
  const padX = (w * 0.8) / 9.6;
  const padY = (h * 0.8) / 10.6;
  const cellX = (w - 2 * padX) / 8;
  const cellY = (h - 2 * padY) / 9;

  const gx = (file: number) => padX + file * cellX;
  const gy = (rankFromTop: number) => padY + rankFromTop * cellY;

  // Subtle continuous oak river band (avoids harsh bright stripe)
  const riverGrad = ctx.createLinearGradient(0, gy(4), 0, gy(5));
  riverGrad.addColorStop(0, 'rgba(255, 250, 236, 0.14)');
  riverGrad.addColorStop(0.5, 'rgba(255, 250, 236, 0.20)');
  riverGrad.addColorStop(1, 'rgba(255, 250, 236, 0.14)');
  ctx.fillStyle = riverGrad;
  ctx.fillRect(gx(0), gy(4), cellX * 8, cellY);

  ctx.strokeStyle = '#241307';
  ctx.lineCap = 'square';

  // Outer decorative frame
  ctx.lineWidth = 12.5;
  ctx.strokeRect(gx(0) - 24, gy(0) - 24, cellX * 8 + 48, cellY * 9 + 48);

  // Main grid border
  ctx.lineWidth = 7.8;
  ctx.strokeRect(gx(0), gy(0), cellX * 8, cellY * 9);

  // 10 horizontal rank lines
  for (let r = 0; r <= 9; r++) {
    ctx.beginPath();
    ctx.moveTo(gx(0), gy(r));
    ctx.lineTo(gx(8), gy(r));
    ctx.stroke();
  }

  // Inner vertical file lines (split at river)
  for (let f = 1; f < 8; f++) {
    ctx.beginPath();
    ctx.moveTo(gx(f), gy(0));
    ctx.lineTo(gx(f), gy(4));
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(gx(f), gy(5));
    ctx.lineTo(gx(f), gy(9));
    ctx.stroke();
  }

  // Palace X-diagonals
  ctx.lineWidth = 6.6;
  const drawDiag = (f1: number, r1: number, f2: number, r2: number) => {
    ctx.beginPath();
    ctx.moveTo(gx(f1), gy(r1));
    ctx.lineTo(gx(f2), gy(r2));
    ctx.stroke();
  };
  drawDiag(3, 0, 5, 2);
  drawDiag(5, 0, 3, 2);
  drawDiag(3, 7, 5, 9);
  drawDiag(5, 7, 3, 9);

  // Cannon & Soldier placement ticks
  const drawStarTick = (file: number, rank: number) => {
    const cx = gx(file);
    const cy = gy(rank);
    const gap = 16;
    const arm = 26;
    const drawCorner = (sx: number, sy: number) => {
      ctx.beginPath();
      ctx.moveTo(cx + sx * (gap + arm), cy + sy * gap);
      ctx.lineTo(cx + sx * gap, cy + sy * gap);
      ctx.lineTo(cx + sx * gap, cy + sy * (gap + arm));
      ctx.stroke();
    };
    if (file > 0) {
      drawCorner(-1, -1);
      drawCorner(-1, 1);
    }
    if (file < 8) {
      drawCorner(1, -1);
      drawCorner(1, 1);
    }
  };

  ctx.lineWidth = 5.8;
  drawStarTick(1, 2);
  drawStarTick(7, 2);
  drawStarTick(1, 7);
  drawStarTick(7, 7);
  for (const f of [0, 2, 4, 6, 8]) {
    drawStarTick(f, 3);
    drawStarTick(f, 6);
  }

  // River calligraphy: crisp single-pass 楚 河   漢 界
  ctx.save();
  ctx.font = `700 92px ${HANZI_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const riverY = (gy(4) + gy(5)) * 0.5 + 2;
  ctx.fillStyle = 'rgba(42, 22, 8, 0.90)';
  ctx.fillText('楚 河', gx(2), riverY);
  ctx.fillText('漢 界', gx(6), riverY);
  ctx.restore();

  return configureCrispTexture(new THREE.CanvasTexture(canvas), maxAnisotropy);
}

/**
 * Draws a centered, TextMetrics-calibrated Hanzi glyph scaled uniformly to ~64%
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
  const probeSize = 420;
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

  // Clean bright warm ivory / matte cream-porcelain face (no dark dish-AO smudge)
  const bg = ctx.createRadialGradient(cx, cy, 40, cx, cy, size * 0.52);
  bg.addColorStop(0, '#fefcf7');
  bg.addColorStop(0.75, '#faf4e6');
  bg.addColorStop(1, '#f5ecd4');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Extremely faint organic texture so face stays crisp and uncluttered
  let seed = color === 'w' ? 911 : 1777;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 18; i++) {
    const y = rand() * size;
    ctx.strokeStyle = '#9a7846';
    ctx.globalAlpha = 0.012;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + (rand() - 0.5) * 10);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const ink = color === 'w' ? '#b31d15' : '#141e1b';
  const ringColor = color === 'w' ? '#b31d15' : '#15201c';

  // Single crisp, confident outer ring with clean breathing room around the Hanzi glyph
  ctx.strokeStyle = ringColor;
  ctx.lineWidth = 16;
  ctx.beginPath();
  ctx.arc(cx, cy, 328, 0, Math.PI * 2);
  ctx.stroke();

  const glyph = color === 'w' ? RED_HANZI[type] : BLACK_HANZI[type];
  drawCalibratedHanzi(ctx, glyph, cx, cy, 476, ink);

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
    grad.addColorStop(0, '#9e3528');
    grad.addColorStop(0.78, '#81271e');
    grad.addColorStop(1, '#681d16');
  } else {
    grad.addColorStop(0, '#25614e');
    grad.addColorStop(0.78, '#1b4e3f');
    grad.addColorStop(1, '#143c30');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const trim = color === 'w' ? '#f5e4c0' : '#e6e0cc';
  ctx.strokeStyle = trim;
  ctx.lineWidth = 15;
  ctx.beginPath();
  ctx.arc(cx, cy, 328, 0, Math.PI * 2);
  ctx.stroke();

  drawCalibratedHanzi(ctx, '隱', cx, cy, 340, trim);

  return configureCrispTexture(new THREE.CanvasTexture(canvas), maxAnisotropy);
}
