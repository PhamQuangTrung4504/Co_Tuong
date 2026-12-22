import type { Color, PieceType } from '../../rules/types';

function normalizeBase(base: string | undefined): string {
  if (!base || base === './') return './';
  return base.endsWith('/') ? base : `${base}/`;
}

function assetUrl(relativePath: string): string {
  const base = normalizeBase(
    typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.BASE_URL : '/',
  );
  return `${base}${relativePath.replace(/^\/+/, '')}`;
}

const SIDE_DIR: Record<Color, 'red' | 'black'> = {
  w: 'red',
  b: 'black',
};

export const PIECE_TYPES: ReadonlyArray<PieceType> = ['k', 'a', 'b', 'n', 'r', 'c', 'p'];

export const PIECE_MATERIAL_MAPS = {
  bodyAlbedo: {
    w: assetUrl('assets/game/pieces/body-red-albedo.webp'),
    b: assetUrl('assets/game/pieces/body-black-albedo.webp'),
  },
  bodyNormal: assetUrl('assets/game/pieces/body-normal.png'),
  bodyRoughness: assetUrl('assets/game/pieces/body-roughness.png'),
  faceNormal: assetUrl('assets/game/pieces/face-normal.png'),
  faceRoughness: assetUrl('assets/game/pieces/face-roughness.png'),
} as const;

/**
 * Dedicated artwork channel for the two master General pieces.
 * These paths are intentionally separate from generic piece materials so the
 * Red and Black Generals can be art-directed and approved before rollout.
 */
export const MASTER_GENERAL_ASSET_URLS = {
  faceAlbedo: {
    w: assetUrl('assets/game/pieces/master-general/face-red.webp'),
    b: assetUrl('assets/game/pieces/master-general/face-black.webp'),
  },
  bodyAlbedo: {
    w: assetUrl('assets/game/pieces/master-general/body-red-albedo.webp'),
    b: assetUrl('assets/game/pieces/master-general/body-black-albedo.webp'),
  },
  bodyNormal: assetUrl('assets/game/pieces/master-general/body-normal.png'),
  bodyRoughness: assetUrl('assets/game/pieces/master-general/body-roughness.png'),
  faceNormal: assetUrl('assets/game/pieces/master-general/face-normal.png'),
  faceRoughness: assetUrl('assets/game/pieces/master-general/face-roughness.png'),
} as const;

export const BOARD_ASSET_URLS = {
  woodAlbedo: assetUrl('assets/game/board/board-wood-albedo.webp'),
  woodNormal: assetUrl('assets/game/board/board-wood-normal.png'),
  woodRoughness: assetUrl('assets/game/board/board-wood-roughness.png'),
  walnutAlbedo: assetUrl('assets/game/board/walnut-frame-albedo.webp'),
  walnutNormal: assetUrl('assets/game/board/walnut-frame-normal.png'),
} as const;

export const SCENERY_ASSET_URLS = {
  courtyardBg: assetUrl('assets/game/scenery/courtyard-bg.webp'),
  emblemRed: assetUrl('assets/game/scenery/emblem-red.webp'),
  emblemBlack: assetUrl('assets/game/scenery/emblem-black.webp'),
} as const;

export function getPieceFaceTextureUrl(color: Color, type: PieceType): string {
  if (type === 'k') return MASTER_GENERAL_ASSET_URLS.faceAlbedo[color];
  return assetUrl(`assets/game/pieces/${SIDE_DIR[color]}-${type}.webp`);
}

export function getBanqiBackTextureUrl(color: Color): string {
  return assetUrl(`assets/game/pieces/back-${SIDE_DIR[color]}.webp`);
}

export function getPieceSpriteUrl(color: Color, type: PieceType): string {
  return assetUrl(`assets/game/sprites/${color}-${type}.webp`);
}

export function getBanqiBackSpriteUrl(color: Color): string {
  return assetUrl(`assets/game/sprites/back-${color}.webp`);
}

export function getPlayerEmblemUrl(color: Color): string {
  return color === 'w' ? SCENERY_ASSET_URLS.emblemRed : SCENERY_ASSET_URLS.emblemBlack;
}

export function listAllSpriteUrls(): string[] {
  const urls: string[] = [];
  for (const color of ['w', 'b'] as const) {
    urls.push(getBanqiBackSpriteUrl(color));
    for (const type of PIECE_TYPES) {
      urls.push(getPieceSpriteUrl(color, type));
    }
  }
  return urls;
}

export function listAllPreloadUrls(): string[] {
  return [
    ...listAllSpriteUrls(),
    SCENERY_ASSET_URLS.emblemRed,
    SCENERY_ASSET_URLS.emblemBlack,
    SCENERY_ASSET_URLS.courtyardBg,
  ];
}

let preloaded = false;

/**
 * Decodes UI sprites and player emblems once before entering a match so
 * CaptureFlightOverlay and CapturedTray never flash on first capture.
 */
export function preloadPieceArtAssets(): void {
  if (preloaded || typeof Image === 'undefined') return;
  preloaded = true;
  for (const url of listAllPreloadUrls()) {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
  }
}
