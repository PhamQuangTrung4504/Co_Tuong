import * as THREE from 'three';

export const BOARD_SURFACE_W = 9.24;
export const BOARD_SURFACE_D = 10.24;
export const BOARD_GRID_Y = 0.0055;

export interface BoardGridThicknesses {
  outerCssPx: number;
  mainCssPx: number;
  palaceCssPx: number;
  tickCssPx: number;
}

export function computeGridCssThicknesses(pxPerWorldUnit: number): BoardGridThicknesses {
  const compact = pxPerWorldUnit < 42;
  return {
    outerCssPx: compact ? 2.25 : 2.5,
    mainCssPx: compact ? 1.65 : 1.85,
    palaceCssPx: compact ? 1.45 : 1.6,
    tickCssPx: compact ? 1.25 : 1.35,
  };
}

function addStrip(
  positions: number[],
  indices: number[],
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  width: number,
  extendEnds: boolean,
): void {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  if (len < 1e-6) return;

  const ux = dx / len;
  const uz = dz / len;
  const nx = -uz;
  const nz = ux;
  const hw = width * 0.5;
  const ext = extendEnds ? hw : 0;

  const ax = x1 - ux * ext;
  const az = z1 - uz * ext;
  const bx = x2 + ux * ext;
  const bz = z2 + uz * ext;

  const base = positions.length / 3;
  positions.push(
    ax + nx * hw,
    0,
    az + nz * hw,
    ax - nx * hw,
    0,
    az - nz * hw,
    bx - nx * hw,
    0,
    bz - nz * hw,
    bx + nx * hw,
    0,
    bz + nz * hw,
  );
  indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
}

/**
 * Single merged BufferGeometry of thin XZ-plane strips representing the exact
 * Xiangqi board grid in world coordinates (x in [-4, 4], z in [-4.5, 4.5]).
 * Avoids unreliable LineBasicMaterial.linewidth and raster texture aliasing.
 */
export function buildBoardGridGeometry(pxPerWorldUnit: number): THREE.BufferGeometry {
  const safeScale = Math.max(12, pxPerWorldUnit);
  const t = computeGridCssThicknesses(safeScale);
  const outerW = t.outerCssPx / safeScale;
  const mainW = t.mainCssPx / safeScale;
  const palaceW = t.palaceCssPx / safeScale;
  const tickW = t.tickCssPx / safeScale;

  const positions: number[] = [];
  const indices: number[] = [];

  // Outer decorative frame border
  const fx = 4.1;
  const fz = 4.6;
  addStrip(positions, indices, -fx, -fz, fx, -fz, outerW, true);
  addStrip(positions, indices, -fx, fz, fx, fz, outerW, true);
  addStrip(positions, indices, -fx, -fz, -fx, fz, outerW, true);
  addStrip(positions, indices, fx, -fz, fx, fz, outerW, true);

  // 10 horizontal rank lines
  for (let r = 0; r <= 9; r++) {
    const z = -4.5 + r;
    addStrip(positions, indices, -4, z, 4, z, mainW, true);
  }

  // 2 outer vertical file lines (full length across river)
  addStrip(positions, indices, -4, -4.5, -4, 4.5, mainW, true);
  addStrip(positions, indices, 4, -4.5, 4, 4.5, mainW, true);

  // 7 inner vertical file lines (split cleanly at river)
  for (let f = 1; f <= 7; f++) {
    const x = f - 4;
    addStrip(positions, indices, x, -4.5, x, -0.5, mainW, false);
    addStrip(positions, indices, x, 0.5, x, 4.5, mainW, false);
  }

  // 4 palace X-diagonals
  addStrip(positions, indices, -1, -4.5, 1, -2.5, palaceW, false);
  addStrip(positions, indices, 1, -4.5, -1, -2.5, palaceW, false);
  addStrip(positions, indices, -1, 2.5, 1, 4.5, palaceW, false);
  addStrip(positions, indices, 1, 2.5, -1, 4.5, palaceW, false);

  // Cannon & Soldier placement star ticks
  const gap = 0.08;
  const arm = 0.14;
  const addStarTick = (file: number, rankFromTop: number) => {
    const cx = file - 4;
    const cz = -4.5 + rankFromTop;
    const addCorner = (sx: number, sz: number) => {
      const gx = cx + sx * gap;
      const gz = cz + sz * gap;
      addStrip(positions, indices, gx, gz, gx + sx * arm, gz, tickW, true);
      addStrip(positions, indices, gx, gz, gx, gz + sz * arm, tickW, true);
    };
    if (file > 0) {
      addCorner(-1, -1);
      addCorner(-1, 1);
    }
    if (file < 8) {
      addCorner(1, -1);
      addCorner(1, 1);
    }
  };

  addStarTick(1, 2);
  addStarTick(7, 2);
  addStarTick(1, 7);
  addStarTick(7, 7);
  for (const f of [0, 2, 4, 6, 8]) {
    addStarTick(f, 3);
    addStarTick(f, 6);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return geo;
}

export function createBoardGridMaterial(): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: 0x281306,
    toneMapped: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
