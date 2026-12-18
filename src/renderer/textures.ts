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

export function createWoodGrainTexture(
  baseHex: string,
  grainHex: string,
  size = 512,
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

  for (let i = 0; i < 180; i++) {
    const y = rand() * size;
    const h = 1 + rand() * 2.4;
    ctx.fillStyle = grainHex;
    ctx.globalAlpha = 0.03 + rand() * 0.045;
    ctx.beginPath();
    ctx.moveTo(0, y);
    const wave = (rand() - 0.5) * 10;
    ctx.bezierCurveTo(size * 0.33, y + wave, size * 0.66, y - wave, size, y);
    ctx.lineTo(size, y + h);
    ctx.lineTo(0, y + h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

export function createBoardShadowTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.28, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, 'rgba(7, 18, 15, 0.46)');
  grad.addColorStop(0.58, 'rgba(7, 18, 15, 0.22)');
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
  const grad = ctx.createRadialGradient(c, c, size * 0.14, c, c, size * 0.49);
  grad.addColorStop(0, 'rgba(24, 13, 5, 0.46)');
  grad.addColorStop(0.55, 'rgba(24, 13, 5, 0.24)');
  grad.addColorStop(0.84, 'rgba(24, 13, 5, 0.06)');
  grad.addColorStop(1, 'rgba(24, 13, 5, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function strokeEngravedPath(
  ctx: CanvasRenderingContext2D,
  lineWidth: number,
  drawPath: (offset: number) => void,
): void {
  // Subtle light bevel edge simulates lines carved into the oak surface
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 246, 224, 0.26)';
  ctx.lineWidth = lineWidth;
  drawPath(1.6);
  ctx.restore();

  ctx.lineWidth = lineWidth;
  drawPath(0);
}

/**
 * High-resolution 2048x2304 matte light-oak Xiangqi board texture with engraved
 * espresso-brown grid lines, recessed river wash, and crisp calligraphy.
 */
export function createBoardSurfaceTexture(): THREE.CanvasTexture {
  const w = 2048;
  const h = 2304;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(w * 0.5, h * 0.46, 160, w * 0.5, h * 0.5, h * 0.74);
  grad.addColorStop(0, '#eed6a0');
  grad.addColorStop(0.6, '#e0be7d');
  grad.addColorStop(1, '#cea55e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  let seed = 4201;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 260; i++) {
    const x = rand() * w;
    ctx.strokeStyle = i % 2 === 0 ? '#9c6e32' : '#f9e9c4';
    ctx.globalAlpha = 0.022 + rand() * 0.024;
    ctx.lineWidth = 1.2 + rand() * 1.6;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + (rand() - 0.5) * 16, h * 0.35, x + (rand() - 0.5) * 16, h * 0.7, x, h);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Subtle recessed inner shadow along perimeter where oak panel meets raised wooden frame
  const edgeShade = 32;
  const topEdge = ctx.createLinearGradient(0, 0, 0, edgeShade);
  topEdge.addColorStop(0, 'rgba(54, 30, 12, 0.22)');
  topEdge.addColorStop(1, 'rgba(54, 30, 12, 0)');
  ctx.fillStyle = topEdge;
  ctx.fillRect(0, 0, w, edgeShade);

  const botEdge = ctx.createLinearGradient(0, h - edgeShade, 0, h);
  botEdge.addColorStop(0, 'rgba(54, 30, 12, 0)');
  botEdge.addColorStop(1, 'rgba(54, 30, 12, 0.16)');
  ctx.fillStyle = botEdge;
  ctx.fillRect(0, h - edgeShade, w, edgeShade);

  // Match 9.6 x 10.6 world plane (0.8 world margin) so squareToWorld aligns 1:1 with intersections
  const padX = (w * 0.8) / 9.6;
  const padY = (h * 0.8) / 10.6;
  const cellX = (w - 2 * padX) / 8;
  const cellY = (h - 2 * padY) / 9;

  const gx = (file: number) => padX + file * cellX;
  const gy = (rankFromTop: number) => padY + rankFromTop * cellY;

  // Distinct river channel wash
  const riverGrad = ctx.createLinearGradient(0, gy(4), 0, gy(5));
  riverGrad.addColorStop(0, 'rgba(252, 244, 224, 0.3)');
  riverGrad.addColorStop(0.5, 'rgba(254, 248, 234, 0.48)');
  riverGrad.addColorStop(1, 'rgba(252, 244, 224, 0.3)');
  ctx.fillStyle = riverGrad;
  ctx.fillRect(gx(0), gy(4), cellX * 8, cellY);

  ctx.strokeStyle = '#251307';
  ctx.lineCap = 'square';

  // Outer carved frame & grid boundary
  ctx.lineWidth = 12.5;
  ctx.strokeRect(gx(0) - 26, gy(0) - 26, cellX * 8 + 52, cellY * 9 + 52);

  strokeEngravedPath(ctx, 7.2, (off) => {
    ctx.strokeRect(gx(0), gy(0) + off, cellX * 8, cellY * 9);
  });

  // 10 horizontal rank lines
  strokeEngravedPath(ctx, 6.8, (off) => {
    for (let r = 0; r <= 9; r++) {
      ctx.beginPath();
      ctx.moveTo(gx(0), gy(r) + off);
      ctx.lineTo(gx(8), gy(r) + off);
      ctx.stroke();
    }
  });

  // Inner vertical file lines (split at river)
  strokeEngravedPath(ctx, 6.8, (off) => {
    for (let f = 1; f < 8; f++) {
      ctx.beginPath();
      ctx.moveTo(gx(f) + off, gy(0));
      ctx.lineTo(gx(f) + off, gy(4));
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(gx(f) + off, gy(5));
      ctx.lineTo(gx(f) + off, gy(9));
      ctx.stroke();
    }
  });

  // Palace X-diagonals
  strokeEngravedPath(ctx, 6.0, (off) => {
    const drawDiag = (f1: number, r1: number, f2: number, r2: number) => {
      ctx.beginPath();
      ctx.moveTo(gx(f1), gy(r1) + off);
      ctx.lineTo(gx(f2), gy(r2) + off);
      ctx.stroke();
    };
    drawDiag(3, 0, 5, 2);
    drawDiag(5, 0, 3, 2);
    drawDiag(3, 7, 5, 9);
    drawDiag(5, 7, 3, 9);
  });

  // Cannon & Soldier placement ticks
  const drawStarTick = (file: number, rank: number) => {
    const cx = gx(file);
    const cy = gy(rank);
    const gap = 15;
    const arm = 25;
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

  ctx.lineWidth = 5.0;
  drawStarTick(1, 2);
  drawStarTick(7, 2);
  drawStarTick(1, 7);
  drawStarTick(7, 7);
  for (const f of [0, 2, 4, 6, 8]) {
    drawStarTick(f, 3);
    drawStarTick(f, 6);
  }

  // River calligraphy: 楚 河   漢 界
  ctx.save();
  ctx.font = `700 94px ${HANZI_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const riverY = (gy(4) + gy(5)) * 0.5 + 3;
  ctx.fillStyle = 'rgba(255, 248, 232, 0.4)';
  ctx.fillText('楚 河', gx(2), riverY + 2);
  ctx.fillText('漢 界', gx(6), riverY + 2);
  ctx.fillStyle = 'rgba(37, 19, 7, 0.88)';
  ctx.fillText('楚 河', gx(2), riverY);
  ctx.fillText('漢 界', gx(6), riverY);
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/**
 * Draws a centered, TextMetrics-calibrated Hanzi glyph scaled consistently to ~63%
 * of the piece face diameter with an engraved light edge highlight beneath sharp 2D ink.
 */
function drawCalibratedHanzi(
  ctx: CanvasRenderingContext2D,
  glyph: string,
  cx: number,
  cy: number,
  targetExtentPx: number,
  inkHex: string,
  highlightHex: string,
): void {
  const probeSize = 300;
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

  ctx.fillStyle = highlightHex;
  ctx.fillText(glyph, drawX, drawY + 2.2);

  ctx.fillStyle = inkHex;
  ctx.fillText(glyph, drawX, drawY);
}

export function createPieceFaceTexture(color: Color, type: PieceType): THREE.CanvasTexture {
  const size = 512;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  // Crafted matte ivory-boxwood dish surface
  const bg = ctx.createRadialGradient(cx - 26, cy - 26, 20, cx, cy, size * 0.52);
  if (color === 'w') {
    bg.addColorStop(0, '#fdf9ee');
    bg.addColorStop(0.72, '#f3e6c9');
    bg.addColorStop(1, '#dfd0ab');
  } else {
    bg.addColorStop(0, '#fbf7ea');
    bg.addColorStop(0.72, '#efe3c6');
    bg.addColorStop(1, '#dac8a1');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Subtle fine woodgrain on the face dish
  let seed = color === 'w' ? 911 : 1777;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 42; i++) {
    const y = rand() * size;
    ctx.strokeStyle = '#9a7846';
    ctx.globalAlpha = 0.025 + rand() * 0.02;
    ctx.lineWidth = 1 + rand() * 1.4;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + (rand() - 0.5) * 14);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Soft perimeter AO shading inside the turned wooden rim
  const dishAo = ctx.createRadialGradient(cx, cy, 198, cx, cy, 256);
  dishAo.addColorStop(0, 'rgba(62, 38, 16, 0)');
  dishAo.addColorStop(1, 'rgba(62, 38, 16, 0.24)');
  ctx.fillStyle = dishAo;
  ctx.fillRect(0, 0, size, size);

  const ink = color === 'w' ? '#b01e16' : '#15221e';

  // Single crisp engraved border ring + delicate inner accent line
  ctx.strokeStyle = ink;
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.arc(cx, cy, 214, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = color === 'w' ? 'rgba(176, 30, 22, 0.34)' : 'rgba(21, 34, 30, 0.34)';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(cx, cy, 195, 0, Math.PI * 2);
  ctx.stroke();

  const glyph = color === 'w' ? RED_HANZI[type] : BLACK_HANZI[type];
  drawCalibratedHanzi(ctx, glyph, cx, cy, 286, ink, 'rgba(255, 251, 240, 0.58)');

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export function createBanqiBackTexture(color: Color): THREE.CanvasTexture {
  const size = 512;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  const grad = ctx.createRadialGradient(cx - 24, cy - 24, 18, cx, cy, size * 0.54);
  if (color === 'w') {
    grad.addColorStop(0, '#9e3528');
    grad.addColorStop(0.75, '#7c241b');
    grad.addColorStop(1, '#581610');
  } else {
    grad.addColorStop(0, '#25614e');
    grad.addColorStop(0.75, '#19493b');
    grad.addColorStop(1, '#103127');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const trim = color === 'w' ? '#f3dfb6' : '#e0dac5';
  ctx.strokeStyle = trim;
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.arc(cx, cy, 212, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 192, 0, Math.PI * 2);
  ctx.stroke();

  drawCalibratedHanzi(ctx, '隱', cx, cy, 216, trim, 'rgba(0, 0, 0, 0.25)');

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
