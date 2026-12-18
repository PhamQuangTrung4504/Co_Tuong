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

  for (let i = 0; i < 160; i++) {
    const y = rand() * size;
    const h = 1 + rand() * 2.2;
    ctx.fillStyle = grainHex;
    ctx.globalAlpha = 0.025 + rand() * 0.04;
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
  grad.addColorStop(0, 'rgba(7, 18, 15, 0.44)');
  grad.addColorStop(0.58, 'rgba(7, 18, 15, 0.2)');
  grad.addColorStop(1, 'rgba(7, 18, 15, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Natural light-oak Xiangqi board texture with bold espresso grid lines for maximum
 * clarity across desktop, tablet, and smartphone screens.
 */
export function createBoardSurfaceTexture(): THREE.CanvasTexture {
  const w = 1536;
  const h = 1792;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d')!;

  // Matte light oak surface with subtle natural illumination gradient
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.46, 120, w * 0.5, h * 0.5, h * 0.74);
  grad.addColorStop(0, '#edd49d');
  grad.addColorStop(0.6, '#e2c182');
  grad.addColorStop(1, '#d3ad67');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Restrained wood fiber lines (low alpha so grid contrast stays razor sharp)
  let seed = 4201;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 200; i++) {
    const x = rand() * w;
    ctx.strokeStyle = i % 2 === 0 ? '#a47739' : '#f7e5bc';
    ctx.globalAlpha = 0.022 + rand() * 0.026;
    ctx.lineWidth = 1 + rand() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + (rand() - 0.5) * 14, h * 0.35, x + (rand() - 0.5) * 14, h * 0.7, x, h);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Match 9.6 x 10.6 world plane (0.8 world margin) so squareToWorld maps 1:1 to grid crossings
  const padX = (w * 0.8) / 9.6;
  const padY = (h * 0.8) / 10.6;
  const cellX = (w - 2 * padX) / 8;
  const cellY = (h - 2 * padY) / 9;

  const gx = (file: number) => padX + file * cellX;
  const gy = (rankFromTop: number) => padY + rankFromTop * cellY;

  // Subtle lighter river wash for clear separation of territories
  const riverGrad = ctx.createLinearGradient(0, gy(4), 0, gy(5));
  riverGrad.addColorStop(0, 'rgba(251, 243, 224, 0.28)');
  riverGrad.addColorStop(0.5, 'rgba(253, 247, 232, 0.42)');
  riverGrad.addColorStop(1, 'rgba(251, 243, 224, 0.28)');
  ctx.fillStyle = riverGrad;
  ctx.fillRect(gx(0), gy(4), cellX * 8, cellY);

  const inkColor = '#2c1709';
  ctx.strokeStyle = inkColor;

  // Outer frame + main border
  ctx.lineWidth = 9.5;
  ctx.strokeRect(gx(0) - 20, gy(0) - 20, cellX * 8 + 40, cellY * 9 + 40);
  ctx.lineWidth = 5.4;
  ctx.strokeRect(gx(0), gy(0), cellX * 8, cellY * 9);

  // Horizontal rank lines (0..9)
  ctx.lineWidth = 5.0;
  for (let r = 0; r <= 9; r++) {
    ctx.beginPath();
    ctx.moveTo(gx(0), gy(r));
    ctx.lineTo(gx(8), gy(r));
    ctx.stroke();
  }

  // Vertical file lines (split across river)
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
  ctx.lineWidth = 4.4;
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

  // Cannon & Soldier intersection star ticks
  const drawStarTick = (file: number, rank: number) => {
    const cx = gx(file);
    const cy = gy(rank);
    const gap = 11;
    const arm = 19;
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

  ctx.lineWidth = 3.8;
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
  ctx.fillStyle = 'rgba(44, 23, 9, 0.85)';
  ctx.font = `700 72px ${HANZI_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const riverY = (gy(4) + gy(5)) * 0.5 + 3;
  ctx.fillText('楚 河', gx(2), riverY);
  ctx.fillText('漢 界', gx(6), riverY);
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export function createPieceFaceTexture(color: Color, type: PieceType): THREE.CanvasTexture {
  const size = 512;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  // Natural matte boxwood / ivory surface (clean & bright without plastic gloss)
  const bg = ctx.createRadialGradient(cx - 28, cy - 28, 18, cx, cy, size * 0.52);
  if (color === 'w') {
    bg.addColorStop(0, '#fcf8ee');
    bg.addColorStop(0.75, '#f3e7ce');
    bg.addColorStop(1, '#e3cfa9');
  } else {
    bg.addColorStop(0, '#faf6ec');
    bg.addColorStop(0.75, '#efe4cc');
    bg.addColorStop(1, '#dcc8a4');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Subtle carved rim edge inside cap
  ctx.strokeStyle = 'rgba(112, 76, 36, 0.14)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, cy, 238, 0, Math.PI * 2);
  ctx.stroke();

  // Single crisp clean concentric border ring
  const ink = color === 'w' ? '#b8251c' : '#1b2b26';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.arc(cx, cy, 214, 0, Math.PI * 2);
  ctx.stroke();

  // Large high-contrast Noto Serif SC glyph centered cleanly
  const glyph = color === 'w' ? RED_HANZI[type] : BLACK_HANZI[type];
  ctx.font = `700 282px ${HANZI_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = ink;
  ctx.fillText(glyph, cx, cy + 8);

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

  const grad = ctx.createRadialGradient(cx - 26, cy - 26, 20, cx, cy, size * 0.54);
  if (color === 'w') {
    grad.addColorStop(0, '#a33529');
    grad.addColorStop(0.75, '#7e241b');
    grad.addColorStop(1, '#5d1811');
  } else {
    grad.addColorStop(0, '#246652');
    grad.addColorStop(0.75, '#1a4c3d');
    grad.addColorStop(1, '#113429');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const trim = color === 'w' ? '#f3dfb6' : '#e0dac5';
  ctx.strokeStyle = trim;
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.arc(cx, cy, 210, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 188, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = trim;
  ctx.font = `700 176px ${HANZI_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('隱', cx, cy + 6);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
