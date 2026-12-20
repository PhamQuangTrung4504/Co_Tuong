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
  shadowMaterial: THREE.MeshBasicMaterial;
  rimMaterials: Record<Color, THREE.MeshStandardMaterial>;
  faceMaterials: Record<string, THREE.MeshStandardMaterial>;
  backMaterials: Record<Color, THREE.MeshStandardMaterial>;
  dispose(): void;
}

const PIECE_TYPES: ReadonlyArray<PieceType> = ['k', 'a', 'b', 'n', 'r', 'c', 'p'];

function createSculptedBodyGeometry(): THREE.LatheGeometry {
  const halfH = PIECE_HEIGHT / 2;
  const r = PIECE_RADIUS;
  // Clean turned wooden body with a slim, refined beveled upper rim (90.5% open face)
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(r * 0.86, -halfH + 0.008),
    new THREE.Vector2(r * 0.92, -halfH),
    new THREE.Vector2(r * 0.985, -halfH + 0.025),
    new THREE.Vector2(r, -halfH + 0.065),
    new THREE.Vector2(r, halfH - 0.055),
    new THREE.Vector2(r * 0.982, halfH - 0.02),
    new THREE.Vector2(r * 0.948, halfH),
    new THREE.Vector2(r * 0.902, halfH - 0.011),
  ];
  const geo = new THREE.LatheGeometry(pts, 48);
  geo.computeVertexNormals();
  return geo;
}

export function createPieceVisualAssets(maxAnisotropy = 8): PieceVisualAssets {
  const bodyGeometry = createSculptedBodyGeometry();
  const capGeometry = new THREE.CircleGeometry(PIECE_RADIUS * 0.905, 48);
  const shadowGeometry = new THREE.PlaneGeometry(PIECE_RADIUS * 2.08, PIECE_RADIUS * 2.08);

  const shadowTex = createPieceContactShadowTexture();
  const redRimTex = createWoodGrainTexture('#944128', '#722d19', 256, maxAnisotropy);
  const blackRimTex = createWoodGrainTexture('#3e342e', '#27211d', 256, maxAnisotropy);

  const shadowMaterial = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
  });

  const rimMaterials: Record<Color, THREE.MeshStandardMaterial> = {
    w: new THREE.MeshStandardMaterial({
      map: redRimTex,
      roughness: 0.74,
      metalness: 0.0,
    }),
    b: new THREE.MeshStandardMaterial({
      map: blackRimTex,
      roughness: 0.76,
      metalness: 0.0,
    }),
  };

  const faceMaterials: Record<string, THREE.MeshStandardMaterial> = {};
  const texturesToDispose: THREE.Texture[] = [shadowTex, redRimTex, blackRimTex];

  for (const color of ['w', 'b'] as const) {
    for (const type of PIECE_TYPES) {
      const tex = createPieceFaceTexture(color, type, maxAnisotropy);
      texturesToDispose.push(tex);
      faceMaterials[`${color}-${type}`] = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.78,
        metalness: 0.0,
      });
    }
  }

  const redBackTex = createBanqiBackTexture('w', maxAnisotropy);
  const blackBackTex = createBanqiBackTexture('b', maxAnisotropy);
  texturesToDispose.push(redBackTex, blackBackTex);

  const backMaterials: Record<Color, THREE.MeshStandardMaterial> = {
    w: new THREE.MeshStandardMaterial({
      map: redBackTex,
      roughness: 0.76,
      metalness: 0.0,
    }),
    b: new THREE.MeshStandardMaterial({
      map: blackBackTex,
      roughness: 0.76,
      metalness: 0.0,
    }),
  };

  return {
    bodyGeometry,
    capGeometry,
    shadowGeometry,
    shadowMaterial,
    rimMaterials,
    faceMaterials,
    backMaterials,
    dispose() {
      bodyGeometry.dispose();
      capGeometry.dispose();
      shadowGeometry.dispose();
      shadowMaterial.dispose();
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
  topCap: THREE.Mesh;
  bottomCap: THREE.Mesh;
  contactShadow: THREE.Mesh;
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

  const body = new THREE.Mesh(assets.bodyGeometry, assets.rimMaterials[color]);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const topMat =
    revealed && displayType
      ? assets.faceMaterials[`${color}-${displayType}`]!
      : assets.backMaterials[color];

  // Seated gently below the slim wooden lip without a deep coin well
  const topCap = new THREE.Mesh(assets.capGeometry, topMat);
  topCap.rotation.x = -Math.PI / 2;
  topCap.position.y = PIECE_HEIGHT / 2 - 0.01;
  topCap.receiveShadow = true;
  group.add(topCap);

  const bottomCap = new THREE.Mesh(assets.capGeometry, assets.backMaterials[color]);
  bottomCap.rotation.set(Math.PI / 2, 0, Math.PI);
  bottomCap.position.y = -PIECE_HEIGHT / 2 + 0.009;
  bottomCap.receiveShadow = true;
  group.add(bottomCap);

  if (!revealed) {
    group.rotation.z = Math.PI;
  }

  const contactShadow = new THREE.Mesh(assets.shadowGeometry, assets.shadowMaterial);
  contactShadow.rotation.x = -Math.PI / 2;

  return {
    group,
    topCap,
    bottomCap,
    contactShadow,
    color,
    revealed,
    displayType,
  };
}
