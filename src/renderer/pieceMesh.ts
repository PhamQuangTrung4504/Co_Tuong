import * as THREE from 'three';
import type { Color, PieceType } from '../rules/types';
import {
  createBanqiBackTexture,
  createPieceFaceTexture,
  createWoodGrainTexture,
} from './textures';

/* 0.40 radius = 0.80 diameter = 80% of 1.0 grid spacing, keeping lines clearly visible */
export const PIECE_RADIUS = 0.4;
export const PIECE_HEIGHT = 0.195;

export interface PieceVisualAssets {
  bodyGeometry: THREE.LatheGeometry;
  capGeometry: THREE.CircleGeometry;
  rimMaterials: Record<Color, THREE.MeshStandardMaterial>;
  faceMaterials: Record<string, THREE.MeshStandardMaterial>;
  backMaterials: Record<Color, THREE.MeshStandardMaterial>;
  dispose(): void;
}

const PIECE_TYPES: ReadonlyArray<PieceType> = ['k', 'a', 'b', 'n', 'r', 'c', 'p'];

function createSculptedBodyGeometry(): THREE.LatheGeometry {
  const halfH = PIECE_HEIGHT / 2;
  const r = PIECE_RADIUS;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(r * 0.88, -halfH),
    new THREE.Vector2(r * 0.96, -halfH + 0.02),
    new THREE.Vector2(r, -halfH + 0.065),
    new THREE.Vector2(r, halfH - 0.06),
    new THREE.Vector2(r * 0.95, halfH - 0.02),
    new THREE.Vector2(r * 0.895, halfH),
  ];
  const geo = new THREE.LatheGeometry(pts, 44);
  geo.computeVertexNormals();
  return geo;
}

export function createPieceVisualAssets(): PieceVisualAssets {
  const bodyGeometry = createSculptedBodyGeometry();
  const capGeometry = new THREE.CircleGeometry(PIECE_RADIUS * 0.9, 44);

  const redRimTex = createWoodGrainTexture('#a96c3e', '#7c4823', 256);
  const blackRimTex = createWoodGrainTexture('#5b4737', '#3c2d22', 256);

  const rimMaterials: Record<Color, THREE.MeshStandardMaterial> = {
    w: new THREE.MeshStandardMaterial({
      map: redRimTex,
      roughness: 0.68,
      metalness: 0.01,
    }),
    b: new THREE.MeshStandardMaterial({
      map: blackRimTex,
      roughness: 0.7,
      metalness: 0.01,
    }),
  };

  const faceMaterials: Record<string, THREE.MeshStandardMaterial> = {};
  const texturesToDispose: THREE.Texture[] = [redRimTex, blackRimTex];

  for (const color of ['w', 'b'] as const) {
    for (const type of PIECE_TYPES) {
      const tex = createPieceFaceTexture(color, type);
      texturesToDispose.push(tex);
      faceMaterials[`${color}-${type}`] = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.58,
        metalness: 0.01,
      });
    }
  }

  const redBackTex = createBanqiBackTexture('w');
  const blackBackTex = createBanqiBackTexture('b');
  texturesToDispose.push(redBackTex, blackBackTex);

  const backMaterials: Record<Color, THREE.MeshStandardMaterial> = {
    w: new THREE.MeshStandardMaterial({
      map: redBackTex,
      roughness: 0.62,
      metalness: 0.02,
    }),
    b: new THREE.MeshStandardMaterial({
      map: blackBackTex,
      roughness: 0.62,
      metalness: 0.02,
    }),
  };

  return {
    bodyGeometry,
    capGeometry,
    rimMaterials,
    faceMaterials,
    backMaterials,
    dispose() {
      bodyGeometry.dispose();
      capGeometry.dispose();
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

  const topCap = new THREE.Mesh(assets.capGeometry, topMat);
  topCap.rotation.x = -Math.PI / 2;
  topCap.position.y = PIECE_HEIGHT / 2 + 0.0015;
  topCap.receiveShadow = true;
  group.add(topCap);

  const bottomCap = new THREE.Mesh(assets.capGeometry, assets.backMaterials[color]);
  bottomCap.rotation.x = Math.PI / 2;
  bottomCap.position.y = -PIECE_HEIGHT / 2 - 0.0015;
  group.add(bottomCap);

  if (!revealed) {
    group.rotation.z = Math.PI;
  }

  return {
    group,
    topCap,
    bottomCap,
    color,
    revealed,
    displayType,
  };
}
