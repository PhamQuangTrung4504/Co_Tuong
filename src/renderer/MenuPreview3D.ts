import * as THREE from 'three';
import type { GameMode, PieceType } from '../rules/types';
import {
  BOARD_GRID_Y,
  BOARD_SURFACE_D,
  BOARD_SURFACE_W,
  buildBoardGridGeometry,
  createBoardGridMaterial,
} from './boardGrid';
import {
  buildPieceMesh,
  createPieceVisualAssets,
  PIECE_HEIGHT,
  type PieceVisualAssets,
} from './pieceMesh';
import { BOARD_ASSET_URLS } from '../assets/game/pieceArtCatalog';
import { loadPaintedTexture } from './textures';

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
  private readonly boardTex: THREE.Texture;
  private readonly boardNormalTex: THREE.Texture;
  private readonly frameTex: THREE.Texture;
  private readonly frameNormalTex: THREE.Texture;
  private readonly gridMat: THREE.MeshBasicMaterial;
  private readonly shadowMats: THREE.MeshBasicMaterial[] = [];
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
    this.camera.position.set(0, 17.6, 10.1);
    this.camera.lookAt(0, -0.05, 0.0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.shadowMap.enabled = false;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';

    const hemi = new THREE.HemisphereLight(0xfff9ee, 0x8f775c, 1.15);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff6e5, 1.05);
    key.position.set(-4.5, 15.0, -3.5);
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0xeef5f0, 0.48);
    fill.position.set(5.5, 9.0, 6.0);
    this.scene.add(fill);

    const maxAniso = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
    const reRender = () => {
      if (!this.destroyed) this.renderer.render(this.scene, this.camera);
    };
    this.boardTex = loadPaintedTexture(BOARD_ASSET_URLS.woodAlbedo, maxAniso, {
      isColor: true,
      onLoaded: reRender,
    });
    this.boardNormalTex = loadPaintedTexture(BOARD_ASSET_URLS.woodNormal, maxAniso, {
      isColor: false,
      onLoaded: reRender,
    });
    this.frameTex = loadPaintedTexture(BOARD_ASSET_URLS.walnutAlbedo, maxAniso, {
      isColor: true,
      repeat: true,
      onLoaded: reRender,
    });
    this.frameNormalTex = loadPaintedTexture(BOARD_ASSET_URLS.walnutNormal, maxAniso, {
      isColor: false,
      repeat: true,
      onLoaded: reRender,
    });
    this.gridMat = createBoardGridMaterial();
    this.pieceAssets = createPieceVisualAssets(maxAniso, reRender);

    const baseGeo = new THREE.BoxGeometry(BOARD_SURFACE_W + 0.64, 0.13, BOARD_SURFACE_D + 0.64);
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x3b2516, roughness: 0.82, metalness: 0.0 });
    const baseLip = new THREE.Mesh(baseGeo, baseMat);
    baseLip.position.y = -0.35;
    this.root.add(baseLip);

    const frameGeo = new THREE.BoxGeometry(BOARD_SURFACE_W + 0.48, 0.29, BOARD_SURFACE_D + 0.48);
    const frameMat = new THREE.MeshStandardMaterial({
      map: this.frameTex,
      normalMap: this.frameNormalTex,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.72,
      metalness: 0.02,
    });
    const frame = new THREE.Mesh(frameGeo, frameMat);
    frame.position.y = -0.15;
    this.root.add(frame);

    const railWidth = 0.24;
    const railHeight = 0.052;
    const nsRailGeo = new THREE.BoxGeometry(BOARD_SURFACE_W + railWidth * 2, railHeight, railWidth);
    const ewRailGeo = new THREE.BoxGeometry(railWidth, railHeight, BOARD_SURFACE_D);
    for (const [geo, rx, rz] of [
      [nsRailGeo, 0, -BOARD_SURFACE_D / 2 - railWidth / 2],
      [nsRailGeo, 0, BOARD_SURFACE_D / 2 + railWidth / 2],
      [ewRailGeo, -BOARD_SURFACE_W / 2 - railWidth / 2, 0],
      [ewRailGeo, BOARD_SURFACE_W / 2 + railWidth / 2, 0],
    ] as const) {
      const rail = new THREE.Mesh(geo, frameMat);
      rail.position.set(rx, 0.002, rz);
      this.root.add(rail);
    }

    const boardGeo = new THREE.PlaneGeometry(BOARD_SURFACE_W, BOARD_SURFACE_D);
    const boardMat = new THREE.MeshStandardMaterial({
      map: this.boardTex,
      normalMap: this.boardNormalTex,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughness: 0.76,
      metalness: 0.0,
    });
    const board = new THREE.Mesh(boardGeo, boardMat);
    board.rotation.x = -Math.PI / 2;
    board.position.y = 0.004;
    this.root.add(board);

    const gridGeo = buildBoardGridGeometry(38);
    const gridMesh = new THREE.Mesh(gridGeo, this.gridMat);
    gridMesh.position.y = BOARD_GRID_Y;
    gridMesh.renderOrder = 1;
    this.root.add(gridMesh);

    this.geos.push(baseGeo, frameGeo, nsRailGeo, ewRailGeo, boardGeo, gridGeo);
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
      const px = d.file - 4;
      const pz = 4.5 - d.rank;
      handle.group.position.set(px, PIECE_HEIGHT / 2 + 0.004, pz);
      handle.contactShadow.position.set(px - 0.014, 0.0068, pz - 0.018);
      this.shadowMats.push(handle.contactShadowMat);
      this.root.add(handle.contactShadow);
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
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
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
    for (const m of this.shadowMats) m.dispose();
    this.boardTex.dispose();
    this.boardNormalTex.dispose();
    this.frameTex.dispose();
    this.frameNormalTex.dispose();
    this.gridMat.dispose();
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
