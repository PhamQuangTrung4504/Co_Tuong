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

  // Deterministic warm wood grain streaks
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 240; i++) {
    const y = rand() * size;
    const h = 1 + rand() * 3.5;
    ctx.fillStyle = grainHex;
    ctx.globalAlpha = 0.04 + rand() * 0.08;
    ctx.beginPath();
    ctx.moveTo(0, y);
    const wave = (rand() - 0.5) * 18;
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
 * Generates a crisp 2048x2048 Xiangqi board surface texture with warm rosewood finish,
 * double border, 9x10 grid, palace diagonals, star markers, and 楚河 / 漢界 river.
 * Board UV maps U across files (0..8) and V across ranks (0..9).
 */
export function createBoardSurfaceTexture(): THREE.CanvasTexture {
  const w = 1536;
  const h = 1792;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d')!;

  // Warm honey-rosewood gradient base
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, 80, w * 0.5, h * 0.5, h * 0.72);
  grad.addColorStop(0, '#deb37a');
  grad.addColorStop(0.55, '#c99357');
  grad.addColorStop(1, '#a9723c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle wood grain
  let seed = 4201;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 360; i++) {
    const x = rand() * w;
    ctx.strokeStyle = i % 3 === 0 ? '#6e3f18' : '#f2ce9c';
    ctx.globalAlpha = 0.045 + rand() * 0.045;
    ctx.lineWidth = 1 + rand() * 2.2;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + (rand() - 0.5) * 26, h * 0.35, x + (rand() - 0.5) * 26, h * 0.7, x, h);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Board plane is 9.6 x 10.6 world units; grid spans 8.0 x 9.0 centered
  const padX = (w * 0.8) / 9.6;
  const padY = (h * 0.8) / 10.6;
  const cellX = (w - 2 * padX) / 8;
  const cellY = (h - 2 * padY) / 9;

  const gx = (file: number) => padX + file * cellX;
  const gy = (rankFromTop: number) => padY + rankFromTop * cellY;

  const inkColor = '#2c180c';
  ctx.strokeStyle = inkColor;

  // Outer double frame
  ctx.lineWidth = 6;
  ctx.strokeRect(gx(0) - 18, gy(0) - 18, cellX * 8 + 36, cellY * 9 + 36);
  ctx.lineWidth = 3.2;
  ctx.strokeRect(gx(0), gy(0), cellX * 8, cellY * 9);

  // Horizontal rank lines (0..9)
  ctx.lineWidth = 2.6;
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
    const arm = 16;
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

  ctx.lineWidth = 2.4;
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
  ctx.fillStyle = 'rgba(44, 24, 12, 0.78)';
  ctx.font = 'bold 74px "KaiTi", "STKaiti", "DFKai-SB", "Noto Serif SC", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const riverY = (gy(4) + gy(5)) * 0.5 + 3;
  ctx.fillText('楚 河', gx(2), riverY);
  ctx.fillText('漢 界', gx(6), riverY);
  ctx.restore();

  // Subtle brass-toned file numbers along edges
  ctx.save();
  ctx.fillStyle = 'rgba(44, 24, 12, 0.55)';
  ctx.font = '600 22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let f = 0; f < 9; f++) {
    ctx.fillText(String(f + 1), gx(f), gy(0) - 40);
    ctx.fillText(String(9 - f), gx(f), gy(9) + 40);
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

  // Warm maple/ivory wood face
  const bg = ctx.createRadialGradient(cx - 40, cy - 40, 20, cx, cy, size * 0.52);
  if (color === 'w') {
    bg.addColorStop(0, '#fbf0dc');
    bg.addColorStop(0.7, '#edd4ae');
    bg.addColorStop(1, '#d5af7d');
  } else {
    bg.addColorStop(0, '#f4e6cf');
    bg.addColorStop(0.7, '#dfc298');
    bg.addColorStop(1, '#c39c68');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Subtle wood ring lines
  ctx.strokeStyle = 'rgba(120, 74, 34, 0.08)';
  ctx.lineWidth = 2;
  for (let r = 40; r < 245; r += 26) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  const ink = color === 'w' ? '#a61c1c' : '#122c28';
  const ringAccent = color === 'w' ? 'rgba(166, 28, 28, 0.85)' : 'rgba(18, 44, 40, 0.88)';

  // Outer & inner carved rings
  ctx.strokeStyle = ringAccent;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, cy, 208, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 192, 0, Math.PI * 2);
  ctx.stroke();

  // Carved character with subtle inner highlight
  const glyph = color === 'w' ? RED_HANZI[type] : BLACK_HANZI[type];
  ctx.font = 'bold 236px "KaiTi", "STKaiti", "DFKai-SB", "Noto Serif SC", "SimSun", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.fillText(glyph, cx + 2, cy + 12);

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

  const grad = ctx.createRadialGradient(cx - 30, cy - 30, 18, cx, cy, size * 0.54);
  if (color === 'w') {
    grad.addColorStop(0, '#6a231c');
    grad.addColorStop(0.75, '#471511');
    grad.addColorStop(1, '#2b0b09');
  } else {
    grad.addColorStop(0, '#223635');
    grad.addColorStop(0.75, '#152423');
    grad.addColorStop(1, '#0b1414');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const brass = color === 'w' ? '#d4a65a' : '#8cb3a6';
  ctx.strokeStyle = brass;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, cy, 206, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 186, 0, Math.PI * 2);
  ctx.stroke();

  // Traditional octagonal seal motif on hidden Banqi face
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

  ctx.fillStyle = brass;
  ctx.font = 'bold 124px "KaiTi", "STKaiti", "Noto Serif SC", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('隱', cx, cy + 6);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
