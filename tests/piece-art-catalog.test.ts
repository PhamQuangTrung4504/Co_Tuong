import { describe, expect, it } from 'vitest';
import {
  BOARD_ASSET_URLS,
  GAME_LOGO_URLS,
  getBanqiBackSpriteUrl,
  getBanqiBackTextureUrl,
  getPieceFaceTextureUrl,
  getPieceSpriteUrl,
  getPlayerEmblemUrl,
  listAllPreloadUrls,
  listAllSpriteUrls,
  PIECE_MATERIAL_MAPS,
  PIECE_TYPES,
  SCENERY_ASSET_URLS,
} from '../src/assets/game/pieceArtCatalog';

describe('pieceArtCatalog', () => {
  it('exposes unique URLs for all 14 piece faces, 14 sprites, and 2 Banqi backs', () => {
    const faceUrls = new Set<string>();
    const spriteUrls = new Set<string>();

    for (const color of ['w', 'b'] as const) {
      faceUrls.add(getBanqiBackTextureUrl(color));
      spriteUrls.add(getBanqiBackSpriteUrl(color));
      for (const type of PIECE_TYPES) {
        faceUrls.add(getPieceFaceTextureUrl(color, type));
        spriteUrls.add(getPieceSpriteUrl(color, type));
      }
    }

    expect(faceUrls.size).toBe(16);
    expect(spriteUrls.size).toBe(16);
    expect(listAllSpriteUrls().length).toBe(16);
    for (const url of [...faceUrls, ...spriteUrls]) {
      expect(url.endsWith('.webp')).toBe(true);
    }
  });

  it('provides PBR material maps, board maps, scenery backdrop, and medallions', () => {
    expect(PIECE_MATERIAL_MAPS.bodyAlbedo.w).toContain('body-red-albedo.webp');
    expect(PIECE_MATERIAL_MAPS.bodyAlbedo.b).toContain('body-black-albedo.webp');
    expect(PIECE_MATERIAL_MAPS.bodyNormal).toContain('body-normal.png');
    expect(PIECE_MATERIAL_MAPS.bodyRoughness).toContain('body-roughness.png');
    expect(PIECE_MATERIAL_MAPS.faceNormal).toContain('face-normal.png');
    expect(PIECE_MATERIAL_MAPS.faceRoughness).toContain('face-roughness.png');

    expect(BOARD_ASSET_URLS.woodAlbedo).toContain('board-wood-albedo.webp');
    expect(BOARD_ASSET_URLS.woodNormal).toContain('board-wood-normal.png');
    expect(BOARD_ASSET_URLS.woodRoughness).toContain('board-wood-roughness.png');
    expect(BOARD_ASSET_URLS.walnutAlbedo).toContain('walnut-frame-albedo.webp');
    expect(BOARD_ASSET_URLS.walnutNormal).toContain('walnut-frame-normal.png');

    expect(SCENERY_ASSET_URLS.courtyardBg).toContain('courtyard-bg.webp');
    expect(getPlayerEmblemUrl('w')).toContain('emblem-red.webp');
    expect(getPlayerEmblemUrl('b')).toContain('emblem-black.webp');

    expect(GAME_LOGO_URLS.logoWebp).toContain('logo-256.webp');
    expect(GAME_LOGO_URLS.icon512).toContain('icon-512.png');

    expect(listAllPreloadUrls().length).toBe(19);
  });
});
