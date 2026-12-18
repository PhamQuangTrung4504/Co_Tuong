import * as THREE from 'three';
import type { Color, PieceType } from '../rules/types';
import {
  createBanqiBackTexture,
  createPieceFaceTexture,
  createWoodGrainTexture,
} from './textures';

export const PIECE_RADIUS = 0.445;
export const PIECE_HEIGHT = 0.19;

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
    new THREE.Vector2(r * 0.84, -halfH),
    new THREE.Vector2(r * 0.94, -halfH + 0.025),
    new THREE.Vector2(r, -halfH + 0.065),
    new THREE.Vector2(r, halfH - 0.065),
    new THREE.Vector2(r * 0.94, halfH - 0.022),
    new THREE.Vector2(r * 0.84, halfH),
  ];
  const geo = new THREE.LatheGeometry(pts, 40);
  geo.computeVertexNormals();
  return geo;
}

export function createPieceVisualAssets(): PieceVisualAssets {
  const bodyGeometry = createSculptedBodyGeometry();
  const capGeometry = new THREE.CircleGeometry(PIECE_RADIUS * 0.85, 40);

  const redRimTex = createWoodGrainTexture('#cc9f68', '#9c6e3b', 256);
  const blackRimTex = createWoodGrainTexture('#b68b58', '#865d30', 256);

  const rimMaterials: Record<Color, THREE.MeshStandardMaterial> = {
    w: new THREE.MeshStandardMaterial({
      map: redRimTex,
      roughness: 0.46,
      metalness: 0.04,
    }),
    b: new THREE.MeshStandardMaterial({
      map: blackRimTex,
      roughness: 0.46,
      metalness: 0.04,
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
        roughness: 0.42,
        metalness: 0.02,
      });
    }
  }

  const redBackTex = createBanqiBackTexture('w');
  const blackBackTex = createBanqiBackTexture('b');
  texturesToDispose.push(redBackTex, blackBackTex);

  const backMaterials: Record<Color, THREE.MeshStandardMaterial> = {
    w: new THREE.MeshStandardMaterial({
      map: redBackTex,
      roughness: 0.48,
      metalness: 0.08,
    }),
    b: new THREE.MeshStandardMaterial({
      map: blackBackTex,
      roughness: 0.48,
      metalness: 0.08,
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
  topCap.position.y = PIECE_HEIGHT / 2 + 0.001;
  topCap.receiveShadow = true;
  group.add(topCap);

  const bottomCap = new THREE.Mesh(assets.capGeometry, assets.backMaterials[color]);
  bottomCap.rotation.x = Math.PI / 2;
  bottomCap.position.y = -PIECE_HEIGHT / 2 - 0.001;
  group.add(bottomCap);

  // If unrevealed in Banqi, orient piece upside-down so flipping rotates it 180 deg to reveal topCap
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
