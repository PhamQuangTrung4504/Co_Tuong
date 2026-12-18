import * as THREE from 'three';
import type { Color, PieceType } from '../rules/types';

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

  for (let i = 0; i < 200; i++) {
    const y = rand() * size;
    const h = 1 + rand() * 3;
    ctx.fillStyle = grainHex;
    ctx.globalAlpha = 0.035 + rand() * 0.055;
    ctx.beginPath();
    ctx.moveTo(0, y);
    const wave = (rand() - 0.5) * 14;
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

/**
 * Generates a bright natural maple Xiangqi board surface texture with crisp dark grid lines,
 * clear river zone, palace diagonals, star markers, and 楚河 / 漢界 calligraphy.
 */
export function createBoardSurfaceTexture(): THREE.CanvasTexture {
  const w = 1536;
  const h = 1792;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, 90, w * 0.5, h * 0.5, h * 0.72);
  grad.addColorStop(0, '#f5e1b8');
  grad.addColorStop(0.6, '#ecd09b');
  grad.addColorStop(1, '#dfc084');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle light maple woodgrain
  let seed = 4201;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 280; i++) {
    const x = rand() * w;
    ctx.strokeStyle = i % 2 === 0 ? '#b7894b' : '#fff5df';
    ctx.globalAlpha = 0.035 + rand() * 0.035;
    ctx.lineWidth = 1 + rand() * 1.8;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + (rand() - 0.5) * 18, h * 0.35, x + (rand() - 0.5) * 18, h * 0.7, x, h);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const padX = (w * 0.8) / 9.6;
  const padY = (h * 0.8) / 10.6;
  const cellX = (w - 2 * padX) / 8;
  const cellY = (h - 2 * padY) / 9;

  const gx = (file: number) => padX + file * cellX;
  const gy = (rankFromTop: number) => padY + rankFromTop * cellY;

  // Soft lighter river highlight so the two halves separate effortlessly
  ctx.fillStyle = 'rgba(255, 250, 238, 0.42)';
  ctx.fillRect(gx(0), gy(4), cellX * 8, cellY);

  const inkColor = '#26180d';
  ctx.strokeStyle = inkColor;

  // Crisp outer double frame
  ctx.lineWidth = 7;
  ctx.strokeRect(gx(0) - 18, gy(0) - 18, cellX * 8 + 36, cellY * 9 + 36);
  ctx.lineWidth = 4;
  ctx.strokeRect(gx(0), gy(0), cellX * 8, cellY * 9);

  // Horizontal rank lines (0..9)
  ctx.lineWidth = 3.4;
  for (let r = 0; r <= 9; r++) {
    ctx.beginPath();
    ctx.moveTo(gx(0), gy(r));
    ctx.lineTo(gx(8), gy(r));
    ctx.stroke();
  }

  // Vertical file lines (outer edges continuous, inner files split at river)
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

  // Palace diagonals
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

  // Star ticks at Cannon & Soldier positions
  const drawStarTick = (file: number, rank: number) => {
    const cx = gx(file);
    const cy = gy(rank);
    const gap = 10;
    const arm = 17;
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

  ctx.lineWidth = 3;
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
  ctx.fillStyle = 'rgba(38, 24, 13, 0.84)';
  ctx.font = 'bold 72px "KaiTi", "STKaiti", "DFKai-SB", "Noto Serif SC", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const riverY = (gy(4) + gy(5)) * 0.5 + 3;
  ctx.fillText('楚 河', gx(2), riverY);
  ctx.fillText('漢 界', gx(6), riverY);
  ctx.restore();

  // Clear file numbers along edges
  ctx.save();
  ctx.fillStyle = 'rgba(38, 24, 13, 0.65)';
  ctx.font = '600 24px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let f = 0; f < 9; f++) {
    ctx.fillText(String(f + 1), gx(f), gy(0) - 42);
    ctx.fillText(String(9 - f), gx(f), gy(9) + 42);
  }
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

  // Clean bright ivory wood face for crisp 2D legibility
  const bg = ctx.createRadialGradient(cx - 35, cy - 35, 24, cx, cy, size * 0.52);
  if (color === 'w') {
    bg.addColorStop(0, '#fffdf7');
    bg.addColorStop(0.75, '#f7ebd5');
    bg.addColorStop(1, '#e8d4b2');
  } else {
    bg.addColorStop(0, '#faf8f2');
    bg.addColorStop(0.75, '#ede5d5');
    bg.addColorStop(1, '#dcd0b8');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  const ink = color === 'w' ? '#b7241c' : '#162c38';
  const ringAccent = color === 'w' ? 'rgba(183, 36, 28, 0.88)' : 'rgba(22, 44, 56, 0.9)';

  ctx.strokeStyle = ringAccent;
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.arc(cx, cy, 212, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 194, 0, Math.PI * 2);
  ctx.stroke();

  const glyph = color === 'w' ? RED_HANZI[type] : BLACK_HANZI[type];
  ctx.font = 'bold 256px "KaiTi", "STKaiti", "DFKai-SB", "Noto Serif SC", "SimSun", serif';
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

  const grad = ctx.createRadialGradient(cx - 28, cy - 28, 20, cx, cy, size * 0.54);
  if (color === 'w') {
    grad.addColorStop(0, '#a3352a');
    grad.addColorStop(0.75, '#7e241c');
    grad.addColorStop(1, '#581611');
  } else {
    grad.addColorStop(0, '#2a5f5a');
    grad.addColorStop(0.75, '#1d4642');
    grad.addColorStop(1, '#122e2b');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const trim = color === 'w' ? '#f5dcb0' : '#cbe6dd';
  ctx.strokeStyle = trim;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, cy, 206, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 186, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 5;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    const x = cx + Math.cos(a) * 124;
    const y = cy + Math.sin(a) * 124;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();

  ctx.fillStyle = trim;
  ctx.font = 'bold 124px "KaiTi", "STKaiti", "Noto Serif SC", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('隱', cx, cy + 6);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
