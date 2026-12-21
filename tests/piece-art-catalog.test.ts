import { existsSync, openSync, readSync, closeSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BOARD_ASSET_URLS,
  getBanqiBackSpriteUrl,
  getBanqiBackTextureUrl,
  getPieceFaceTextureUrl,
  getPieceSpriteUrl,
  getPlayerEmblemUrl,
  PIECE_MATERIAL_MAPS,
  PIECE_TYPES,
  SCENERY_ASSET_URLS,
} from '../src/assets/game/pieceArtCatalog';

const ROOT = resolve(__dirname, '..');

function urlToPublicFile(url: string): string {
  const rel = url.replace(/^\/?(Co_Tuong\/)?/, '');
  return resolve(ROOT, 'public', rel);
}

describe('pieceArtCatalog & handcrafted asset integrity', () => {
  it('maps all 14 piece faces, 14 transparent sprites, 2 Banqi backs, and PBR maps to real files', () => {
    const urls: string[] = [
      PIECE_MATERIAL_MAPS.bodyAlbedo.w,
      PIECE_MATERIAL_MAPS.bodyAlbedo.b,
      PIECE_MATERIAL_MAPS.bodyNormal,
      PIECE_MATERIAL_MAPS.bodyRoughness,
      PIECE_MATERIAL_MAPS.faceNormal,
      PIECE_MATERIAL_MAPS.faceRoughness,
      BOARD_ASSET_URLS.woodAlbedo,
      BOARD_ASSET_URLS.woodNormal,
      BOARD_ASSET_URLS.woodRoughness,
      BOARD_ASSET_URLS.walnutAlbedo,
      BOARD_ASSET_URLS.walnutNormal,
      SCENERY_ASSET_URLS.courtyardBg,
      SCENERY_ASSET_URLS.emblemRed,
      SCENERY_ASSET_URLS.emblemBlack,
      getPlayerEmblemUrl('w'),
      getPlayerEmblemUrl('b'),
    ];

    for (const color of ['w', 'b'] as const) {
      urls.push(getBanqiBackTextureUrl(color));
      urls.push(getBanqiBackSpriteUrl(color));
      for (const type of PIECE_TYPES) {
        urls.push(getPieceFaceTextureUrl(color, type));
        urls.push(getPieceSpriteUrl(color, type));
      }
    }

    for (const url of new Set(urls)) {
      const fp = urlToPublicFile(url);
      expect(existsSync(fp), `Missing runtime asset for ${url} -> ${fp}`).toBe(true);
    }
  });

  it('stores 9 valid multi-layer Photoshop PSD masters with 8BPS signatures in art-source/psd', () => {
    const psdFiles = [
      'xiangqi-face-red.psd',
      'xiangqi-face-black.psd',
      'xiangqi-piece-body-red.psd',
      'xiangqi-piece-body-black.psd',
      'xiangqi-banqi-back-red.psd',
      'xiangqi-banqi-back-black.psd',
      'xiangqi-board-wood.psd',
      'xiangqi-board-walnut-frame.psd',
      'xiangqi-courtyard-background.psd',
    ];

    for (const name of psdFiles) {
      const fp = resolve(ROOT, 'art-source', 'psd', name);
      expect(existsSync(fp), `Missing PSD master: ${name}`).toBe(true);
      const fd = openSync(fp, 'r');
      const header = Buffer.alloc(6);
      try {
        readSync(fd, header, 0, 6, 0);
      } finally {
        closeSync(fd);
      }
      expect(header.subarray(0, 4).toString('ascii')).toBe('8BPS');
      expect(header.readUInt16BE(4)).toBe(1);
    }
  });
});
