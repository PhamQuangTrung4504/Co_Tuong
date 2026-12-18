import * as THREE from 'three';
import type { GameMode, PieceType } from '../rules/types';
import {
  buildPieceMesh,
  createPieceVisualAssets,
  PIECE_HEIGHT,
  type PieceVisualAssets,
} from './pieceMesh';
import { createBoardSurfaceTexture, createWoodGrainTexture } from './textures';

interface PreviewPieceDef {
  file: number;
  rank: number;
  color: 'w' | 'b';
  type: PieceType;
  revealed: boolean;
}

const XIANGQI_SHOWCASE: ReadonlyArray<PreviewPieceDef> = [
  { file: 4, rank: 0, color: 'w', type: 'k', revealed: true },
  { file: 3, rank: 0, color: 'w', type: 'a', revealed: true },
  { file: 5, rank: 0, color: 'w', type: 'a', revealed: true },
  { file: 1, rank: 2, color: 'w', type: 'c', revealed: true },
  { file: 4, rank: 2, color: 'w', type: 'c', revealed: true },
  { file: 0, rank: 0, color: 'w', type: 'r', revealed: true },
  { file: 7, rank: 2, color: 'w', type: 'n', revealed: true },
  { file: 2, rank: 3, color: 'w', type: 'p', revealed: true },
  { file: 4, rank: 3, color: 'w', type: 'p', revealed: true },
  { file: 4, rank: 9, color: 'b', type: 'k', revealed: true },
  { file: 4, rank: 7, color: 'b', type: 'c', revealed: true },
  { file: 8, rank: 9, color: 'b', type: 'r', revealed: true },
  { file: 2, rank: 7, color: 'b', type: 'n', revealed: true },
  { file: 4, rank: 6, color: 'b', type: 'p', revealed: true },
];

const BANQI_SHOWCASE: ReadonlyArray<PreviewPieceDef> = [
  { file: 4, rank: 0, color: 'w', type: 'k', revealed: true },
  { file: 0, rank: 0, color: 'w', type: 'r', revealed: false },
  { file: 1, rank: 0, color: 'w', type: 'n', revealed: false },
  { file: 1, rank: 2, color: 'w', type: 'c', revealed: false },
  { file: 4, rank: 4, color: 'w', type: 'a', revealed: true },
  { file: 2, rank: 5, color: 'w', type: 'b', revealed: true },
  { file: 6, rank: 3, color: 'w', type: 'p', revealed: false },
  { file: 4, rank: 9, color: 'b', type: 'k', revealed: true },
  { file: 0, rank: 9, color: 'b', type: 'r', revealed: false },
  { file: 7, rank: 7, color: 'b', type: 'c', revealed: false },
  { file: 4, rank: 6, color: 'b', type: 'r', revealed: true },
  { file: 6, rank: 6, color: 'b', type: 'p', revealed: false },
];

export class MenuPreview3D {
  private readonly container: HTMLElement;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly root = new THREE.Group();
  private readonly pieceAssets: PieceVisualAssets;
  private readonly boardTex: THREE.CanvasTexture;
  private readonly frameTex: THREE.CanvasTexture;
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly mats: THREE.Material[] = [];
  private readonly resizeObserver: ResizeObserver;

  private rafId: number | null = null;
  private destroyed = false;
  private reducedMotion = false;

  constructor(container: HTMLElement, mode: GameMode, reducedMotion: boolean) {
    this.container = container;
    this.reducedMotion = reducedMotion;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 60);
    this.camera.position.set(0, 15.2, 8.7);
    this.camera.lookAt(0, -0.05, 0.05);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.99;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';

    const hemi = new THREE.HemisphereLight(0xfffdf8, 0xcabaa2, 1.24);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfffaf0, 1.04);
    key.position.set(4.5, 13, 5.5);
    key.castShadow = true;
    this.scene.add(key);

    this.boardTex = createBoardSurfaceTexture();
    this.frameTex = createWoodGrainTexture('#614028', '#442b19', 256);
    this.pieceAssets = createPieceVisualAssets();

    const baseGeo = new THREE.BoxGeometry(10.24, 0.13, 11.24);
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x3b2415, roughness: 0.78 });
    const baseLip = new THREE.Mesh(baseGeo, baseMat);
    baseLip.position.y = -0.34;
    this.root.add(baseLip);

    const frameGeo = new THREE.BoxGeometry(10.04, 0.28, 11.04);
    const frameMat = new THREE.MeshStandardMaterial({ map: this.frameTex, roughness: 0.74 });
    const frame = new THREE.Mesh(frameGeo, frameMat);
    frame.position.y = -0.145;
    frame.receiveShadow = true;
    this.root.add(frame);

    const boardGeo = new THREE.PlaneGeometry(9.6, 10.6);
    const boardMat = new THREE.MeshStandardMaterial({ map: this.boardTex, roughness: 0.76 });
    const board = new THREE.Mesh(boardGeo, boardMat);
    board.rotation.x = -Math.PI / 2;
    board.position.y = 0.004;
    board.receiveShadow = true;
    this.root.add(board);

    this.geos.push(baseGeo, frameGeo, boardGeo);
    this.mats.push(baseMat, frameMat, boardMat);

    const defs = mode === 'xiangqi' ? XIANGQI_SHOWCASE : BANQI_SHOWCASE;
    defs.forEach((d, i) => {
      const handle = buildPieceMesh(
        this.pieceAssets,
        `preview-${mode}-${i}`,
        d.color,
        d.revealed ? d.type : null,
        d.revealed,
      );
      handle.group.position.set(d.file - 4, PIECE_HEIGHT / 2 + 0.006, 4.5 - d.rank);
      this.root.add(handle.group);
    });

    this.root.rotation.y = mode === 'xiangqi' ? -0.18 : 0.18;
    this.scene.add(this.root);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
    this.renderer.render(this.scene, this.camera);

    if (!this.reducedMotion) {
      this.startLoop();
    }
  }

  private handleResize(): void {
    if (this.destroyed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.render(this.scene, this.camera);
  }

  private startLoop(): void {
    const baseAngle = this.root.rotation.y;
    const tick = (now: number) => {
      if (this.destroyed) return;
      this.root.rotation.y = baseAngle + Math.sin(now * 0.00055) * 0.14;
      this.renderer.render(this.scene, this.camera);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  destroy(): void {
    this.destroyed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver.disconnect();
    this.pieceAssets.dispose();
    this.boardTex.dispose();
    this.frameTex.dispose();
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
