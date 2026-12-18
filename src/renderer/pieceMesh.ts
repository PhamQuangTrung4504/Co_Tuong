import * as THREE from 'three';
import type { Color, PieceType } from '../rules/types';
import {
  createBanqiBackTexture,
  createPieceContactShadowTexture,
  createPieceFaceTexture,
  createWoodGrainTexture,
} from './textures';

/* 0.415 radius = 0.83 diameter (83% of 1.0 grid spacing); 0.25 height gives solid wood depth */
export const PIECE_RADIUS = 0.415;
export const PIECE_HEIGHT = 0.25;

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
  // Turned wooden profile: stepped recessed base -> chamfered foot -> convex side wall
  // -> rounded upper shoulder -> raised rim crest -> recessed face dish seat
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(r * 0.825, -halfH + 0.012),
    new THREE.Vector2(r * 0.86, -halfH + 0.005),
    new THREE.Vector2(r * 0.905, -halfH),
    new THREE.Vector2(r * 0.97, -halfH + 0.025),
    new THREE.Vector2(r, -halfH + 0.075),
    new THREE.Vector2(r, halfH - 0.07),
    new THREE.Vector2(r * 0.975, halfH - 0.025),
    new THREE.Vector2(r * 0.92, halfH),
    new THREE.Vector2(r * 0.865, halfH - 0.007),
    new THREE.Vector2(r * 0.825, halfH - 0.018),
  ];
  const geo = new THREE.LatheGeometry(pts, 48);
  geo.computeVertexNormals();
  return geo;
}

export function createPieceVisualAssets(): PieceVisualAssets {
  const bodyGeometry = createSculptedBodyGeometry();
  const capGeometry = new THREE.CircleGeometry(PIECE_RADIUS * 0.84, 48);
  const shadowGeometry = new THREE.PlaneGeometry(PIECE_RADIUS * 2.48, PIECE_RADIUS * 2.48);

  const shadowTex = createPieceContactShadowTexture();
  const redRimTex = createWoodGrainTexture('#96462b', '#6d2d18', 256);
  const blackRimTex = createWoodGrainTexture('#423730', '#27201c', 256);

  const shadowMaterial = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
  });

  const rimMaterials: Record<Color, THREE.MeshStandardMaterial> = {
    w: new THREE.MeshStandardMaterial({
      map: redRimTex,
      roughness: 0.62,
      metalness: 0.02,
    }),
    b: new THREE.MeshStandardMaterial({
      map: blackRimTex,
      roughness: 0.65,
      metalness: 0.02,
    }),
  };

  const faceMaterials: Record<string, THREE.MeshStandardMaterial> = {};
  const texturesToDispose: THREE.Texture[] = [shadowTex, redRimTex, blackRimTex];

  for (const color of ['w', 'b'] as const) {
    for (const type of PIECE_TYPES) {
      const tex = createPieceFaceTexture(color, type);
      texturesToDispose.push(tex);
      faceMaterials[`${color}-${type}`] = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.6,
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
      roughness: 0.64,
      metalness: 0.02,
    }),
    b: new THREE.MeshStandardMaterial({
      map: blackBackTex,
      roughness: 0.64,
      metalness: 0.02,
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

  // Seated cleanly inside the turned wooden rim dish so rim height reads in 2.5D
  const topCap = new THREE.Mesh(assets.capGeometry, topMat);
  topCap.rotation.x = -Math.PI / 2;
  topCap.position.y = PIECE_HEIGHT / 2 - 0.016;
  topCap.receiveShadow = true;
  group.add(topCap);

  const bottomCap = new THREE.Mesh(assets.capGeometry, assets.backMaterials[color]);
  bottomCap.rotation.x = Math.PI / 2;
  bottomCap.position.y = -PIECE_HEIGHT / 2 + 0.011;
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
