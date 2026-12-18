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
    const h = 1 + rand() * 2.8;
    ctx.fillStyle = grainHex;
    ctx.globalAlpha = 0.04 + rand() * 0.055;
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

export function createBoardShadowTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.24, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, 'rgba(6, 18, 18, 0.56)');
  grad.addColorStop(0.55, 'rgba(6, 18, 18, 0.3)');
  grad.addColorStop(1, 'rgba(6, 18, 18, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Generates a handcrafted honey-wood Xiangqi surface with crisp dark-cocoa 9x10 grid lines,
 * clear river channel, palace diagonals, star markers, and classic calligraphy.
 */
export function createBoardSurfaceTexture(): THREE.CanvasTexture {
  const w = 1536;
  const h = 1792;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d')!;

  // Rich warm honey wood with subtle central light pool
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.46, 100, w * 0.5, h * 0.5, h * 0.72);
  grad.addColorStop(0, '#eac47e');
  grad.addColorStop(0.58, '#d7a456');
  grad.addColorStop(1, '#bd853c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle woodgrain kept soft so dark grid lines dominate visually
  let seed = 4201;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 240; i++) {
    const x = rand() * w;
    ctx.strokeStyle = i % 2 === 0 ? '#9c6829' : '#f7dfb1';
    ctx.globalAlpha = 0.03 + rand() * 0.035;
    ctx.lineWidth = 1 + rand() * 1.6;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + (rand() - 0.5) * 18, h * 0.35, x + (rand() - 0.5) * 18, h * 0.7, x, h);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Match 9.6 x 10.6 plane with exact 0.8 padding so world coordinates align 1:1 with grid intersections
  const padX = (w * 0.8) / 9.6;
  const padY = (h * 0.8) / 10.6;
  const cellX = (w - 2 * padX) / 8;
  const cellY = (h - 2 * padY) / 9;

  const gx = (file: number) => padX + file * cellX;
  const gy = (rankFromTop: number) => padY + rankFromTop * cellY;

  // Distinct river channel between ranks 4 and 5
  const riverGrad = ctx.createLinearGradient(0, gy(4), 0, gy(5));
  riverGrad.addColorStop(0, 'rgba(252, 241, 214, 0.32)');
  riverGrad.addColorStop(0.5, 'rgba(255, 248, 230, 0.46)');
  riverGrad.addColorStop(1, 'rgba(252, 241, 214, 0.32)');
  ctx.fillStyle = riverGrad;
  ctx.fillRect(gx(0), gy(4), cellX * 8, cellY);

  const inkColor = '#3a210f';
  ctx.strokeStyle = inkColor;

  // Outer carved double border
  ctx.lineWidth = 8.5;
  ctx.strokeRect(gx(0) - 20, gy(0) - 20, cellX * 8 + 40, cellY * 9 + 40);
  ctx.lineWidth = 4.8;
  ctx.strokeRect(gx(0), gy(0), cellX * 8, cellY * 9);

  // 10 horizontal rank lines
  ctx.lineWidth = 4.2;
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

  // Palace diagonals
  ctx.lineWidth = 3.8;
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
    const gap = 11;
    const arm = 18;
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

  ctx.lineWidth = 3.4;
  drawStarTick(1, 2);
  drawStarTick(7, 2);
  drawStarTick(1, 7);
  drawStarTick(7, 7);
  for (const f of [0, 2, 4, 6, 8]) {
    drawStarTick(f, 3);
    drawStarTick(f, 6);
  }

  // Subtle decorative corner brackets outside the main frame
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(58, 33, 15, 0.45)';
  const outL = gx(0) - 32;
  const outR = gx(8) + 32;
  const outT = gy(0) - 32;
  const outB = gy(9) + 32;
  const bLen = 28;
  for (const [cx, cy, sx, sy] of [
    [outL, outT, 1, 1],
    [outR, outT, -1, 1],
    [outL, outB, 1, -1],
    [outR, outB, -1, -1],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(cx + sx * bLen, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + sy * bLen);
    ctx.stroke();
  }

  // River calligraphy: 楚 河   漢 界
  ctx.save();
  ctx.fillStyle = 'rgba(58, 33, 15, 0.88)';
  ctx.font = 'bold 74px "KaiTi", "STKaiti", "DFKai-SB", "Noto Serif SC", "SimSun", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const riverY = (gy(4) + gy(5)) * 0.5 + 3;
  ctx.fillText('楚 河', gx(2), riverY);
  ctx.fillText('漢 界', gx(6), riverY);
  ctx.restore();

  // File coordinates along outer edges
  ctx.save();
  ctx.fillStyle = 'rgba(58, 33, 15, 0.72)';
  ctx.font = '700 25px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let f = 0; f < 9; f++) {
    ctx.fillText(String(f + 1), gx(f), gy(0) - 48);
    ctx.fillText(String(9 - f), gx(f), gy(9) + 48);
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

  // Bright handcrafted porcelain-ivory face with warm perimeter shading
  const bg = ctx.createRadialGradient(cx - 42, cy - 42, 22, cx, cy, size * 0.52);
  if (color === 'w') {
    bg.addColorStop(0, '#fffef9');
    bg.addColorStop(0.72, '#f9eed5');
    bg.addColorStop(1, '#e4cb9d');
  } else {
    bg.addColorStop(0, '#fcfaf3');
    bg.addColorStop(0.72, '#f1e7cf');
    bg.addColorStop(1, '#d8c59e');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Subtle carved dish rim shading inside the outer edge
  ctx.strokeStyle = 'rgba(130, 92, 42, 0.22)';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(cx, cy, 232, 0, Math.PI * 2);
  ctx.stroke();

  const ink = color === 'w' ? '#c22920' : '#183633';
  const ringAccent = color === 'w' ? '#c22920' : '#1d403d';

  ctx.strokeStyle = ringAccent;
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.arc(cx, cy, 212, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 192, 0, Math.PI * 2);
  ctx.stroke();

  // Sharp 2D Hanzi with subtle engraved cream bevel underneath
  const glyph = color === 'w' ? RED_HANZI[type] : BLACK_HANZI[type];
  ctx.font = 'bold 262px "KaiTi", "STKaiti", "DFKai-SB", "Noto Serif SC", "SimSun", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.fillText(glyph, cx, cy + 12);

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

  const grad = ctx.createRadialGradient(cx - 32, cy - 32, 20, cx, cy, size * 0.54);
  if (color === 'w') {
    grad.addColorStop(0, '#ba3c2d');
    grad.addColorStop(0.74, '#8d241a');
    grad.addColorStop(1, '#5d140e');
  } else {
    grad.addColorStop(0, '#2c755e');
    grad.addColorStop(0.74, '#1b4f41');
    grad.addColorStop(1, '#103128');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const trim = color === 'w' ? '#f7dfa8' : '#e6d8aa';
  ctx.strokeStyle = trim;
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.arc(cx, cy, 208, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 4.5;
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
  ctx.font = 'bold 128px "KaiTi", "STKaiti", "Noto Serif SC", "SimSun", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('隱', cx, cy + 6);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
