import * as THREE from 'three';
import {
  getBanqiBackTextureUrl,
  getPieceFaceTextureUrl,
  MASTER_GENERAL_ASSET_URLS,
  PIECE_MATERIAL_MAPS,
  PIECE_TYPES,
} from '../assets/game/pieceArtCatalog';
import type { Color, PieceType } from '../rules/types';
import { createPieceContactShadowTexture, loadPaintedTexture } from './textures';

/* Physical handcrafted proportions: 0.43 radius (86% spacing) x 0.265 height */
export const PIECE_RADIUS = 0.43;
export const PIECE_HEIGHT = 0.265;

export interface PieceVisualAssets {
  bodyGeometry: THREE.LatheGeometry;
  capGeometry: THREE.CircleGeometry;
  shadowGeometry: THREE.PlaneGeometry;
  shadowTexture: THREE.CanvasTexture;
  rimMaterials: Record<Color, THREE.MeshStandardMaterial>;
  kingRimMaterials: Record<Color, THREE.MeshStandardMaterial>;
  faceMaterials: Record<string, THREE.MeshStandardMaterial>;
  backMaterials: Record<Color, THREE.MeshStandardMaterial>;
  dispose(): void;
}

/**
 * 8-zone turned wooden Xiangqi profile:
 * flat base -> chamfered lower foot -> subtle waist groove -> curved solid sidewall ->
 * rounded shoulder -> carved upper lip -> tapered bevel seat cradling the inlaid ivory face.
 */
function createSculptedBodyGeometry(): THREE.LatheGeometry {
  const halfH = PIECE_HEIGHT / 2;
  const r = PIECE_RADIUS;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(r * 0.86, -halfH),
    new THREE.Vector2(r * 0.94, -halfH),
    new THREE.Vector2(r * 0.985, -halfH + 0.032),
    new THREE.Vector2(r * 0.968, -halfH + 0.055),
    new THREE.Vector2(r * 1.0, -halfH + 0.095),
    new THREE.Vector2(r * 0.998, halfH - 0.07),
    new THREE.Vector2(r * 0.982, halfH - 0.025),
    new THREE.Vector2(r * 0.955, halfH),
    new THREE.Vector2(r * 0.935, halfH - 0.004),
    new THREE.Vector2(r * 0.92, halfH - 0.014),
  ];
  const geo = new THREE.LatheGeometry(pts, 64);
  geo.computeVertexNormals();
  return geo;
}

export function createPieceVisualAssets(
  maxAnisotropy = 8,
  onTextureLoaded?: () => void,
): PieceVisualAssets {
  const bodyGeometry = createSculptedBodyGeometry();
  const capGeometry = new THREE.CircleGeometry(PIECE_RADIUS * 0.924, 64);
  const shadowGeometry = new THREE.PlaneGeometry(PIECE_RADIUS * 2.26, PIECE_RADIUS * 2.26);

  const shadowTexture = createPieceContactShadowTexture();
  const texturesToDispose: THREE.Texture[] = [shadowTexture];

  const track = (
    url: string,
    opts: { isColor?: boolean; repeat?: boolean } = {},
  ): THREE.Texture => {
    const tex = loadPaintedTexture(url, maxAnisotropy, {
      ...opts,
      onLoaded: () => onTextureLoaded?.(),
    });
    texturesToDispose.push(tex);
    return tex;
  };

  const redBodyTex = track(PIECE_MATERIAL_MAPS.bodyAlbedo.w, { isColor: true, repeat: true });
  const blackBodyTex = track(PIECE_MATERIAL_MAPS.bodyAlbedo.b, { isColor: true, repeat: true });
  const bodyNormal = track(PIECE_MATERIAL_MAPS.bodyNormal, { isColor: false, repeat: true });
  const bodyRoughness = track(PIECE_MATERIAL_MAPS.bodyRoughness, { isColor: false, repeat: true });
  const faceNormal = track(PIECE_MATERIAL_MAPS.faceNormal, { isColor: false });
  const faceRoughness = track(PIECE_MATERIAL_MAPS.faceRoughness, { isColor: false });

  // Master Generals have independent material maps so their hand-painted
  // artwork can be refined without changing the other twelve piece designs.
  const kingRedBodyTex = track(MASTER_GENERAL_ASSET_URLS.bodyAlbedo.w, { isColor: true, repeat: true });
  const kingBlackBodyTex = track(MASTER_GENERAL_ASSET_URLS.bodyAlbedo.b, { isColor: true, repeat: true });
  const kingBodyNormal = track(MASTER_GENERAL_ASSET_URLS.bodyNormal, { isColor: false, repeat: true });
  const kingBodyRoughness = track(MASTER_GENERAL_ASSET_URLS.bodyRoughness, { isColor: false, repeat: true });
  const kingFaceNormal = track(MASTER_GENERAL_ASSET_URLS.faceNormal, { isColor: false });
  const kingFaceRoughness = track(MASTER_GENERAL_ASSET_URLS.faceRoughness, { isColor: false });

  const rimMaterials: Record<Color, THREE.MeshStandardMaterial> = {
    w: new THREE.MeshStandardMaterial({
      map: redBodyTex,
      normalMap: bodyNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: bodyRoughness,
      roughness: 0.62,
      metalness: 0.02,
    }),
    b: new THREE.MeshStandardMaterial({
      map: blackBodyTex,
      normalMap: bodyNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: bodyRoughness,
      roughness: 0.64,
      metalness: 0.02,
    }),
  };

  const kingRimMaterials: Record<Color, THREE.MeshStandardMaterial> = {
    w: new THREE.MeshStandardMaterial({
      map: kingRedBodyTex,
      normalMap: kingBodyNormal,
      normalScale: new THREE.Vector2(0.38, 0.38),
      roughnessMap: kingBodyRoughness,
      roughness: 0.68,
      metalness: 0.0,
    }),
    b: new THREE.MeshStandardMaterial({
      map: kingBlackBodyTex,
      normalMap: kingBodyNormal,
      normalScale: new THREE.Vector2(0.38, 0.38),
      roughnessMap: kingBodyRoughness,
      roughness: 0.68,
      metalness: 0.0,
    }),
  };

  // Master General faces have an independent PBR finish; all other pieces retain
  // the shared production material maps until their own artwork is approved.
  const faceMaterials: Record<string, THREE.MeshStandardMaterial> = {};
  for (const color of ['w', 'b'] as const) {
    for (const type of PIECE_TYPES) {
      const isMasterGeneral = type === 'k';
      const tex = track(getPieceFaceTextureUrl(color, type), { isColor: true });
      faceMaterials[`${color}-${type}`] = new THREE.MeshStandardMaterial({
        map: tex,
        normalMap: isMasterGeneral ? kingFaceNormal : faceNormal,
        normalScale: new THREE.Vector2(0.34, 0.34),
        roughnessMap: isMasterGeneral ? kingFaceRoughness : faceRoughness,
        roughness: isMasterGeneral ? 0.64 : 0.52,
        metalness: 0.0,
      });
    }
  }

  const redBackTex = track(getBanqiBackTextureUrl('w'), { isColor: true });
  const blackBackTex = track(getBanqiBackTextureUrl('b'), { isColor: true });

  const backMaterials: Record<Color, THREE.MeshStandardMaterial> = {
    w: new THREE.MeshStandardMaterial({
      map: redBackTex,
      normalMap: faceNormal,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughness: 0.46,
      metalness: 0.03,
    }),
    b: new THREE.MeshStandardMaterial({
      map: blackBackTex,
      normalMap: faceNormal,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughness: 0.48,
      metalness: 0.03,
    }),
  };

  return {
    bodyGeometry,
    capGeometry,
    shadowGeometry,
    shadowTexture,
    rimMaterials,
    kingRimMaterials,
    faceMaterials,
    backMaterials,
    dispose() {
      bodyGeometry.dispose();
      capGeometry.dispose();
      shadowGeometry.dispose();
      rimMaterials.w.dispose();
      rimMaterials.b.dispose();
      kingRimMaterials.w.dispose();
      kingRimMaterials.b.dispose();
      backMaterials.w.dispose();
      backMaterials.b.dispose();
      for (const mat of Object.values(faceMaterials)) {
        mat.dispose();
      }
      for (const tex of texturesToDispose) {
        tex.dispose();
      }
    },
  };
}

export interface PieceMeshHandle {
  group: THREE.Group;
  body: THREE.Mesh;
  topCap: THREE.Mesh;
  bottomCap: THREE.Mesh;
  contactShadow: THREE.Mesh;
  contactShadowMat: THREE.MeshBasicMaterial;
  color: Color;
  revealed: boolean;
  displayType: PieceType | null;
}

export function buildPieceMesh(
  assets: PieceVisualAssets,
  id: string,
  color: Color,
  displayType: PieceType | null,
  revealed: boolean,
): PieceMeshHandle {
  const group = new THREE.Group();
  group.name = id;

  const bodyMaterial = displayType === 'k'
    ? assets.kingRimMaterials[color]
    : assets.rimMaterials[color];
  const body = new THREE.Mesh(assets.bodyGeometry, bodyMaterial);
  body.castShadow = false;
  body.receiveShadow = false;
  group.add(body);

  const topMat =
    revealed && displayType
      ? assets.faceMaterials[`${color}-${displayType}`]!
      : assets.backMaterials[color];

  const topCap = new THREE.Mesh(assets.capGeometry, topMat);
  topCap.rotation.x = -Math.PI / 2;
  topCap.position.y = PIECE_HEIGHT / 2 - 0.0115;
  topCap.receiveShadow = false;
  group.add(topCap);

  const bottomCap = new THREE.Mesh(assets.capGeometry, assets.backMaterials[color]);
  bottomCap.rotation.set(Math.PI / 2, 0, Math.PI);
  bottomCap.position.y = -PIECE_HEIGHT / 2 + 0.008;
  bottomCap.receiveShadow = false;
  group.add(bottomCap);

  if (!revealed) {
    group.rotation.z = Math.PI;
  }

  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: assets.shadowTexture,
    transparent: true,
    depthWrite: false,
    opacity: 1.0,
    toneMapped: false,
  });
  const contactShadow = new THREE.Mesh(assets.shadowGeometry, contactShadowMat);
  contactShadow.rotation.x = -Math.PI / 2;

  return {
    group,
    body,
    topCap,
    bottomCap,
    contactShadow,
    contactShadowMat,
    color,
    revealed,
    displayType,
  };
}
