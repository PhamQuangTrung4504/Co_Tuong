import * as THREE from 'three';
import type { Color, PieceType } from '../rules/types';
import {
  createBanqiBackTexture,
  createPieceContactShadowTexture,
  createPieceFaceTexture,
  createWoodGrainTexture,
} from './textures';

/* 0.42 radius = 0.84 diameter (84% of 1.0 grid spacing); 0.24 height shows solid wood depth */
export const PIECE_RADIUS = 0.42;
export const PIECE_HEIGHT = 0.24;

export interface PieceVisualAssets {
  bodyGeometry: THREE.LatheGeometry;
  capGeometry: THREE.CircleGeometry;
  shadowGeometry: THREE.PlaneGeometry;
  shadowTexture: THREE.CanvasTexture;
  rimMaterials: Record<Color, THREE.MeshStandardMaterial>;
  faceMaterials: Record<string, THREE.MeshBasicMaterial>;
  backMaterials: Record<Color, THREE.MeshBasicMaterial>;
  dispose(): void;
}

const PIECE_TYPES: ReadonlyArray<PieceType> = ['k', 'a', 'b', 'n', 'r', 'c', 'p'];

function createSculptedBodyGeometry(): THREE.LatheGeometry {
  const halfH = PIECE_HEIGHT / 2;
  const r = PIECE_RADIUS;
  // Unified turned wooden cross-section: flat base, chamfered foot, gently tapered
  // side wall, and narrow upper bevel seating a nearly flush inlaid face cap.
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(r * 0.88, -halfH),
    new THREE.Vector2(r * 0.94, -halfH),
    new THREE.Vector2(r * 0.99, -halfH + 0.022),
    new THREE.Vector2(r, -halfH + 0.06),
    new THREE.Vector2(r * 0.992, halfH - 0.05),
    new THREE.Vector2(r * 0.968, halfH - 0.015),
    new THREE.Vector2(r * 0.942, halfH),
    new THREE.Vector2(r * 0.91, halfH - 0.005),
  ];
  const geo = new THREE.LatheGeometry(pts, 48);
  geo.computeVertexNormals();
  return geo;
}

export function createPieceVisualAssets(maxAnisotropy = 8): PieceVisualAssets {
  const bodyGeometry = createSculptedBodyGeometry();
  const capGeometry = new THREE.CircleGeometry(PIECE_RADIUS * 0.914, 48);
  const shadowGeometry = new THREE.PlaneGeometry(PIECE_RADIUS * 2.04, PIECE_RADIUS * 2.04);

  const shadowTexture = createPieceContactShadowTexture();
  const redRimTex = createWoodGrainTexture('#933f25', '#6f2c18', 256, maxAnisotropy);
  const blackRimTex = createWoodGrainTexture('#42362f', '#2b231f', 256, maxAnisotropy);

  const rimMaterials: Record<Color, THREE.MeshStandardMaterial> = {
    w: new THREE.MeshStandardMaterial({
      map: redRimTex,
      roughness: 0.7,
      metalness: 0.0,
    }),
    b: new THREE.MeshStandardMaterial({
      map: blackRimTex,
      roughness: 0.72,
      metalness: 0.0,
    }),
  };

  // Unlit face materials keep Hanzi ink and ivory brightness consistent regardless of light angle
  const faceMaterials: Record<string, THREE.MeshBasicMaterial> = {};
  const texturesToDispose: THREE.Texture[] = [shadowTexture, redRimTex, blackRimTex];

  for (const color of ['w', 'b'] as const) {
    for (const type of PIECE_TYPES) {
      const tex = createPieceFaceTexture(color, type, maxAnisotropy);
      texturesToDispose.push(tex);
      faceMaterials[`${color}-${type}`] = new THREE.MeshBasicMaterial({
        map: tex,
        toneMapped: false,
      });
    }
  }

  const redBackTex = createBanqiBackTexture('w', maxAnisotropy);
  const blackBackTex = createBanqiBackTexture('b', maxAnisotropy);
  texturesToDispose.push(redBackTex, blackBackTex);

  const backMaterials: Record<Color, THREE.MeshBasicMaterial> = {
    w: new THREE.MeshBasicMaterial({
      map: redBackTex,
      toneMapped: false,
    }),
    b: new THREE.MeshBasicMaterial({
      map: blackBackTex,
      toneMapped: false,
    }),
  };

  return {
    bodyGeometry,
    capGeometry,
    shadowGeometry,
    shadowTexture,
    rimMaterials,
    faceMaterials,
    backMaterials,
    dispose() {
      bodyGeometry.dispose();
      capGeometry.dispose();
      shadowGeometry.dispose();
      rimMaterials.w.dispose();
      rimMaterials.b.dispose();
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

  // Single shadow system: pieces rely solely on the tight contactShadow plane (no double-shadow halo)
  const body = new THREE.Mesh(assets.bodyGeometry, assets.rimMaterials[color]);
  body.castShadow = false;
  body.receiveShadow = false;
  group.add(body);

  const topMat =
    revealed && displayType
      ? assets.faceMaterials[`${color}-${displayType}`]!
      : assets.backMaterials[color];

  const topCap = new THREE.Mesh(assets.capGeometry, topMat);
  topCap.rotation.x = -Math.PI / 2;
  topCap.position.y = PIECE_HEIGHT / 2 - 0.0045;
  topCap.receiveShadow = false;
  group.add(topCap);

  const bottomCap = new THREE.Mesh(assets.capGeometry, assets.backMaterials[color]);
  bottomCap.rotation.set(Math.PI / 2, 0, Math.PI);
  bottomCap.position.y = -PIECE_HEIGHT / 2 + 0.0045;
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
