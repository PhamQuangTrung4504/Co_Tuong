import * as THREE from 'three';
import type { CameraAngleMode, GraphicsQuality } from '../persistence/settingsStore';
import type { Color, Move, PieceType, Square } from '../rules/types';
import { AnimationController, easeInOutCubic, easeOutCubic } from './AnimationController';
import {
  computeBanqiRevealProfile,
  computeCaptureToTrayProfile,
  computeNormalMoveProfile,
  evaluateDefenderRecoilFade,
  evaluateNormalMove,
} from './animationProfiles';
import {
  BOARD_GRID_Y,
  BOARD_SURFACE_D,
  BOARD_SURFACE_W,
  buildBoardGridGeometry,
  computeGridCssThicknesses,
  createBoardGridMaterial,
} from './boardGrid';
import {
  buildPieceMesh,
  createPieceVisualAssets,
  PIECE_HEIGHT,
  PIECE_RADIUS,
  type PieceMeshHandle,
  type PieceVisualAssets,
} from './pieceMesh';
import { BOARD_ASSET_URLS } from '../assets/game/pieceArtCatalog';
import {
  createBoardShadowTexture,
  loadPaintedTexture,
} from './textures';

export interface RenderPieceItem {
  id: string;
  color: Color;
  displayType: PieceType | null;
  revealed: boolean;
  square: Square;
}

export interface MoveAnimationSoundHooks {
  onPickup?: () => void;
  onImpact?: () => void;
  onLanding?: () => void;
  onFlip?: () => void;
}

export interface CaptureHandoffInfo {
  startX: number;
  startY: number;
  startDiameterPx: number;
}

export interface MoveAnimationPayload {
  pieceId: string;
  from: Square;
  to: Square;
  capturedId?: string | null;
  flipReveal?: {
    color: Color;
    revealedType: PieceType;
  } | null;
  soundHooks?: MoveAnimationSoundHooks;
  onCaptureHandoff?: (info: CaptureHandoffInfo) => void;
}

export interface ShuffleResetOptions {
  mode: 'xiangqi' | 'banqi';
  nextPerspective: Color;
  onShuffleStart?: () => void;
  onComplete?: () => void;
}

export interface BoardInteractionCallbacks {
  onSquareSelect?: (square: Square) => boolean;
  onMoveAttempt?: (move: Move) => void;
  onLockedClick?: () => void;
  onPieceHover?: (info: { square: Square; clientX: number; clientY: number } | null) => void;
}

export interface RenderMetricsSnapshot {
  dpr: number;
  pixelRatio: number;
  clientWidth: number;
  clientHeight: number;
  bufferWidth: number;
  bufferHeight: number;
  orthoTop: number;
  orthoRight: number;
  pxPerWorldUnit: number;
  pieceDiameterCssPx: number;
  glyphCssPx: number;
  gridMainCssPx: number;
  gridPalaceCssPx: number;
  gridTickCssPx: number;
  tiltDeg: number;
}

const BOARD_THICKNESS = 0.42;
const BASE_PIECE_Y = PIECE_HEIGHT / 2 + 0.004;
const SHADOW_Y = 0.0068;

export class BoardRenderer3D {
  private readonly container: HTMLElement;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.OrthographicCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly boardGroup = new THREE.Group();
  private readonly shadowsGroup = new THREE.Group();
  private readonly markersGroup = new THREE.Group();
  private readonly piecesGroup = new THREE.Group();
  private readonly effectsGroup = new THREE.Group();

  private readonly pieceAssets: PieceVisualAssets;
  private readonly boardSurfaceTex: THREE.Texture;
  private readonly boardNormalTex: THREE.Texture;
  private readonly boardRoughnessTex: THREE.Texture;
  private readonly boardShadowTex: THREE.CanvasTexture;
  private readonly walnutFrameTex: THREE.Texture;
  private readonly walnutNormalTex: THREE.Texture;
  private readonly disposableGeometries: THREE.BufferGeometry[] = [];
  private readonly disposableMaterials: THREE.Material[] = [];

  private readonly dirLight: THREE.DirectionalLight;
  private readonly boardGridMat: THREE.MeshBasicMaterial;
  private readonly anim = new AnimationController();
  private readonly raycaster = new THREE.Raycaster();
  private readonly boardPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  private pieceMap = new Map<string, PieceMeshHandle>();
  private pieceSquareMap = new Map<string, Square>();
  private perspective: Color = 'w';
  private cameraAngle: CameraAngleMode = 'classic-3d';
  private quality: GraphicsQuality = 'high';
  private readonly softwareGpu: boolean;
  private interactionLocked = false;
  private isShuffling = false;
  private callbacks: BoardInteractionCallbacks = {};
  private currentTiltDeg = 6.5;
  private lastGridPxPerWorld = 0;

  private selectedSquare: Square | null = null;
  private legalTargets: Move[] = [];
  private captureSet = new Set<string>();
  private hoveredPieceId: string | null = null;
  private draggingPieceId: string | null = null;
  private dragStartClient: { x: number; y: number } | null = null;
  private isDraggingActive = false;

  private checkGroup = new THREE.Group();
  private selectionRingMesh: THREE.Mesh | null = null;
  private hintGroup = new THREE.Group();
  private lastMoveGroup = new THREE.Group();
  private boardPlaneMesh!: THREE.Mesh;
  private boardGridMesh!: THREE.Mesh;

  private resizeObserver: ResizeObserver;
  private lastContainerW = 0;
  private lastContainerH = 0;
  private dprMediaQuery: MediaQueryList | null = null;
  private rafId: number | null = null;
  private lastFrameTime = 0;
  private needsRender = true;
  private destroyed = false;

  constructor(container: HTMLElement, callbacks: BoardInteractionCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.scene.background = null;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.camera = new THREE.OrthographicCamera(-6, 6, 6, -6, 0.1, 80);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    // Single contact-shadow system eliminates blurry PCFSoftShadowMap halos on pieces
    this.renderer.shadowMap.enabled = false;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.softwareGpu = this.isSoftwareRenderer();
    if (this.softwareGpu) {
      this.quality = 'low';
    }
    this.syncPixelRatio();
    this.renderer.setSize(width, height, false);

    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored);

    // Controlled studio lighting revealing turned foot, sidewall bevel, and recessed ivory face
    const hemi = new THREE.HemisphereLight(0xfff9ee, 0x8f775c, 1.15);
    this.scene.add(hemi);

    this.dirLight = new THREE.DirectionalLight(0xfff6e5, 1.05);
    this.dirLight.position.set(-4.5, 15.0, -3.5);
    this.scene.add(this.dirLight);

    const fillLight = new THREE.DirectionalLight(0xeef5f0, 0.48);
    fillLight.position.set(5.5, 9.0, 6.0);
    this.scene.add(fillLight);

    const maxAniso = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
    const markDirty = () => {
      if (!this.destroyed) this.needsRender = true;
    };
    this.boardSurfaceTex = loadPaintedTexture(BOARD_ASSET_URLS.woodAlbedo, maxAniso, {
      isColor: true,
      onLoaded: markDirty,
    });
    this.boardNormalTex = loadPaintedTexture(BOARD_ASSET_URLS.woodNormal, maxAniso, {
      isColor: false,
      onLoaded: markDirty,
    });
    this.boardRoughnessTex = loadPaintedTexture(BOARD_ASSET_URLS.woodRoughness, maxAniso, {
      isColor: false,
      onLoaded: markDirty,
    });
    this.boardShadowTex = createBoardShadowTexture();
    this.walnutFrameTex = loadPaintedTexture(BOARD_ASSET_URLS.walnutAlbedo, maxAniso, {
      isColor: true,
      repeat: true,
      onLoaded: markDirty,
    });
    this.walnutNormalTex = loadPaintedTexture(BOARD_ASSET_URLS.walnutNormal, maxAniso, {
      isColor: false,
      repeat: true,
      onLoaded: markDirty,
    });
    this.boardGridMat = createBoardGridMaterial();
    this.pieceAssets = createPieceVisualAssets(maxAniso, markDirty);

    this.buildBoardPlinth();
    this.updateCameraTransform();

    this.scene.add(this.boardGroup);
    this.scene.add(this.shadowsGroup);
    this.scene.add(this.lastMoveGroup);
    this.scene.add(this.checkGroup);
    this.scene.add(this.markersGroup);
    this.scene.add(this.hintGroup);
    this.scene.add(this.piecesGroup);
    this.scene.add(this.effectsGroup);

    this.bindEvents();
    this.bindDprWatcher();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.renderer.compile(this.scene, this.camera);
    this.lastFrameTime = performance.now();
    this.startLoop();
  }

  private buildBoardPlinth(): void {
    // Layer 1: Clean restrained drop shadow below the board assembly
    const dropShadowGeo = new THREE.PlaneGeometry(BOARD_SURFACE_W + 1.3, BOARD_SURFACE_D + 1.3);
    const dropShadowMat = new THREE.MeshBasicMaterial({
      map: this.boardShadowTex,
      transparent: true,
      depthWrite: false,
    });
    const dropShadowMesh = new THREE.Mesh(dropShadowGeo, dropShadowMat);
    dropShadowMesh.rotation.x = -Math.PI / 2;
    dropShadowMesh.position.y = -BOARD_THICKNESS - 0.02;
    this.boardGroup.add(dropShadowMesh);
    this.disposableGeometries.push(dropShadowGeo);
    this.disposableMaterials.push(dropShadowMat);

    // Layer 2: Stepped dark walnut lower base
    const baseLipGeo = new THREE.BoxGeometry(
      BOARD_SURFACE_W + 0.64,
      0.13,
      BOARD_SURFACE_D + 0.64,
    );
    const baseLipMat = new THREE.MeshStandardMaterial({
      color: 0x341f11,
      roughness: 0.84,
      metalness: 0.0,
    });
    const baseLipMesh = new THREE.Mesh(baseLipGeo, baseLipMat);
    baseLipMesh.position.y = -BOARD_THICKNESS + 0.065;
    this.boardGroup.add(baseLipMesh);
    this.disposableGeometries.push(baseLipGeo);
    this.disposableMaterials.push(baseLipMat);

    // Layer 3: Matte walnut body + 4 sleek raised perimeter frame rails
    const upperFrameH = BOARD_THICKNESS - 0.13;
    const frameGeo = new THREE.BoxGeometry(
      BOARD_SURFACE_W + 0.48,
      upperFrameH,
      BOARD_SURFACE_D + 0.48,
    );
    const frameMat = new THREE.MeshStandardMaterial({
      map: this.walnutFrameTex,
      normalMap: this.walnutNormalTex,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.72,
      metalness: 0.02,
    });
    const frameMesh = new THREE.Mesh(frameGeo, frameMat);
    frameMesh.position.y = -upperFrameH / 2 - 0.002;
    this.boardGroup.add(frameMesh);

    const railWidth = 0.24;
    const railHeight = 0.056;
    const nsRailGeo = new THREE.BoxGeometry(BOARD_SURFACE_W + railWidth * 2, railHeight, railWidth);
    const ewRailGeo = new THREE.BoxGeometry(railWidth, railHeight, BOARD_SURFACE_D);
    const railOffsetW = BOARD_SURFACE_W / 2 + railWidth / 2;
    const railOffsetD = BOARD_SURFACE_D / 2 + railWidth / 2;
    for (const [geo, rx, rz] of [
      [nsRailGeo, 0, -railOffsetD],
      [nsRailGeo, 0, railOffsetD],
      [ewRailGeo, -railOffsetW, 0],
      [ewRailGeo, railOffsetW, 0],
    ] as const) {
      const rail = new THREE.Mesh(geo, frameMat);
      rail.position.set(rx, 0.004, rz);
      this.boardGroup.add(rail);
    }

    // Sleek recessed inner trim fillet separating walnut rails from lighter oak playing field
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x2c190d,
      roughness: 0.86,
      metalness: 0.0,
    });
    const trimW = 0.036;
    const trimH = 0.018;
    const nsTrimGeo = new THREE.BoxGeometry(BOARD_SURFACE_W + trimW * 2, trimH, trimW);
    const ewTrimGeo = new THREE.BoxGeometry(trimW, trimH, BOARD_SURFACE_D);
    const trimOffW = BOARD_SURFACE_W / 2 + trimW / 2;
    const trimOffD = BOARD_SURFACE_D / 2 + trimW / 2;
    for (const [geo, tx, tz] of [
      [nsTrimGeo, 0, -trimOffD],
      [nsTrimGeo, 0, trimOffD],
      [ewTrimGeo, -trimOffW, 0],
      [ewTrimGeo, trimOffW, 0],
    ] as const) {
      const trim = new THREE.Mesh(geo, trimMat);
      trim.position.set(tx, 0.008, tz);
      this.boardGroup.add(trim);
    }

    this.disposableGeometries.push(frameGeo, nsRailGeo, ewRailGeo, nsTrimGeo, ewTrimGeo);
    this.disposableMaterials.push(frameMat, trimMat);

    // Layer 4: Painted honey-cedar playing surface with PBR normal & roughness maps
    const surfaceGeo = new THREE.PlaneGeometry(BOARD_SURFACE_W, BOARD_SURFACE_D);
    const surfaceMat = new THREE.MeshStandardMaterial({
      map: this.boardSurfaceTex,
      normalMap: this.boardNormalTex,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughnessMap: this.boardRoughnessTex,
      roughness: 0.76,
      metalness: 0.0,
    });
    this.boardPlaneMesh = new THREE.Mesh(surfaceGeo, surfaceMat);
    this.boardPlaneMesh.rotation.x = -Math.PI / 2;
    this.boardPlaneMesh.position.y = 0.004;
    this.boardGroup.add(this.boardPlaneMesh);
    this.disposableGeometries.push(surfaceGeo);
    this.disposableMaterials.push(surfaceMat);

    // Layer 5: Resolution-independent vector strip grid (1 draw call, MeshBasicMaterial)
    const gridGeo = buildBoardGridGeometry(64);
    this.lastGridPxPerWorld = 64;
    this.boardGridMesh = new THREE.Mesh(gridGeo, this.boardGridMat);
    this.boardGridMesh.position.y = BOARD_GRID_Y;
    this.boardGridMesh.renderOrder = 1;
    this.boardGroup.add(this.boardGridMesh);
  }

  private syncVectorGrid(): void {
    const height = Math.max(1, this.container.clientHeight);
    const orthoHeight = Math.max(1e-3, this.camera.top - this.camera.bottom);
    const pxPerWorld = height / orthoHeight;
    if (
      this.boardGridMesh &&
      Math.abs(pxPerWorld - this.lastGridPxPerWorld) / Math.max(1, this.lastGridPxPerWorld) > 0.015
    ) {
      const nextGeo = buildBoardGridGeometry(pxPerWorld);
      this.boardGridMesh.geometry.dispose();
      this.boardGridMesh.geometry = nextGeo;
      this.lastGridPxPerWorld = pxPerWorld;
    }
  }

  private syncPieceShadow(
    handle: PieceMeshHandle,
    x: number,
    z: number,
    liftHeight = 0,
    opacityMul = 1,
    scaleOverride?: number,
    dirX = 0,
    dirZ = 0,
  ): void {
    // Grounded contact shadow tracks airborne height and travel vector cleanly
    handle.contactShadow.position.set(
      x - 0.014 - liftHeight * 0.05 - dirX * liftHeight * 0.04,
      SHADOW_Y,
      z - 0.018 - liftHeight * 0.05 - dirZ * liftHeight * 0.04,
    );
    const s = scaleOverride ?? 1 + liftHeight * 0.28;
    handle.contactShadow.scale.set(s, s, 1);
    const baseOp = Math.max(0.32, 1 - liftHeight * 0.72);
    handle.contactShadowMat.opacity = Math.max(0, Math.min(1, baseOp * opacityMul));
  }

  private resetPieceVisual(handle: PieceMeshHandle, sq: Square): void {
    const pos = this.squareToWorld(sq);
    handle.group.position.copy(pos);
    handle.group.rotation.set(0, 0, handle.revealed ? 0 : Math.PI);
    handle.group.scale.set(1, 1, 1);
    this.syncPieceShadow(handle, pos.x, pos.z, 0, 1, 1);
  }

  cancelAnimations(): void {
    this.isShuffling = false;
    this.anim.clearAll();
    for (const [id, handle] of this.pieceMap.entries()) {
      const sq = this.pieceSquareMap.get(id);
      if (sq) {
        this.resetPieceVisual(handle, sq);
      }
    }
    this.needsRender = true;
  }

  getIsShuffling(): boolean {
    return this.isShuffling;
  }

  /**
   * 3D shuffle/deal reset transition for online rematch:
   * - Banqi (~1420ms): 2 Generals stay face-up and glide to e0/e9; 30 non-Generals
   *   flip strictly face-down (`隱`), gather over the river, counter-orbit in 3 rings,
   *   then fan-deal back to their new starting squares (never exposes new `actualType`).
   * - Xiangqi (~750ms): 32 pieces glide along a gentle arc to the new perspective layout.
   */
  playShuffleResetAnimation(
    nextItems: RenderPieceItem[],
    options: ShuffleResetOptions,
  ): number {
    this.anim.clearAll();
    this.hoveredPieceId = null;
    if (this.isDraggingActive) {
      this.cancelDrag();
    }
    this.setSelection(null, [], () => false);
    this.setLastMove(null);
    this.setCheckState(null, []);
    this.setHintMove(null);

    // Snapshot previous on-board positions & publicly revealed faces BEFORE switching perspective
    const prevMap = new Map<
      string,
      { pos: THREE.Vector3; wasRevealed: boolean; displayType: PieceType | null; color: Color }
    >();
    for (const [id, handle] of this.pieceMap.entries()) {
      prevMap.set(id, {
        pos: handle.group.position.clone(),
        wasRevealed: handle.revealed,
        displayType: handle.displayType,
        color: handle.color,
      });
    }

    this.perspective = options.nextPerspective;
    this.boardPlaneMesh.rotation.z = options.nextPerspective === 'w' ? 0 : Math.PI;

    // Reduced-motion fast path: immediate clean board swap
    if (this.anim.isReducedMotion()) {
      this.isShuffling = false;
      this.syncBoard(nextItems, false);
      options.onComplete?.();
      return 0;
    }

    // Clear old meshes and spawn fresh meshes strictly from public `nextItems`
    for (const handle of this.pieceMap.values()) {
      this.piecesGroup.remove(handle.group);
      this.shadowsGroup.remove(handle.contactShadow);
      handle.contactShadowMat.dispose();
    }
    this.pieceMap.clear();
    this.pieceSquareMap.clear();

    const handles: Array<{
      item: RenderPieceItem;
      handle: PieceMeshHandle;
      startPos: THREE.Vector3;
      targetPos: THREE.Vector3;
      prevWasRevealed: boolean;
      prevDisplayType: PieceType | null;
    }> = [];

    nextItems.forEach((item, idx) => {
      const handle = buildPieceMesh(
        this.pieceAssets,
        item.id,
        item.color,
        item.displayType,
        item.revealed,
      );
      const targetPos = this.squareToWorld(item.square);
      const prev = prevMap.get(item.id);
      const fallbackAngle = (idx / Math.max(1, nextItems.length)) * Math.PI * 2;
      const startPos = prev
        ? prev.pos.clone()
        : new THREE.Vector3(
            Math.cos(fallbackAngle) * 3.8,
            BASE_PIECE_Y + 0.16,
            Math.sin(fallbackAngle) * 4.2,
          );
      handle.group.position.copy(startPos);
      this.syncPieceShadow(handle, startPos.x, startPos.z, Math.max(0, startPos.y - BASE_PIECE_Y));
      this.piecesGroup.add(handle.group);
      this.shadowsGroup.add(handle.contactShadow);
      this.pieceMap.set(item.id, handle);
      this.pieceSquareMap.set(item.id, { ...item.square });

      handles.push({
        item,
        handle,
        startPos,
        targetPos,
        prevWasRevealed: Boolean(prev?.wasRevealed && prev.displayType),
        prevDisplayType: prev?.displayType ?? null,
      });
    });

    this.isShuffling = true;
    this.needsRender = true;

    let finished = false;
    const finishAll = () => {
      if (finished) return;
      finished = true;
      this.isShuffling = false;
      for (const entry of handles) {
        entry.handle.topCap.material =
          entry.item.revealed && entry.item.displayType
            ? this.pieceAssets.faceMaterials[`${entry.item.color}-${entry.item.displayType}`]!
            : this.pieceAssets.backMaterials[entry.item.color];
        entry.handle.revealed = entry.item.revealed;
        entry.handle.displayType = entry.item.displayType;
        this.resetPieceVisual(entry.handle, entry.item.square);
      }
      this.needsRender = true;
      options.onComplete?.();
    };

    if (options.mode === 'banqi') {
      const totalDurationMs = 1420;
      const gatherMs = 280;
      const swirlMs = 650;
      const dealStartMs = gatherMs + swirlMs; // 930ms
      const ringRadii = [0.72, 1.48, 2.24];
      const ringSpeeds = [2.9, -2.35, 1.85];
      const ringCounts = [6, 10, 14];

      const nonGenerals = handles.filter((e) => !(e.item.displayType === 'k' && e.item.revealed));
      const generals = handles.filter((e) => e.item.displayType === 'k' && e.item.revealed);

      // Prepare old public faces briefly for pieces that were face-up last round
      for (const entry of nonGenerals) {
        if (entry.prevWasRevealed && entry.prevDisplayType) {
          const oldMat = this.pieceAssets.faceMaterials[`${entry.item.color}-${entry.prevDisplayType}`];
          if (oldMat) {
            entry.handle.topCap.material = oldMat;
            entry.handle.group.rotation.z = 0;
          }
        }
      }

      // Compute concentric orbit targets over the river center
      const ringAssign = nonGenerals.map((_, k) => {
        if (k < 6) return { ring: 0, slot: k, count: ringCounts[0]! };
        if (k < 16) return { ring: 1, slot: k - 6, count: ringCounts[1]! };
        return { ring: 2, slot: k - 16, count: ringCounts[2]! };
      });

      this.anim.scheduleEvent('shuffle-audio', 220, () => {
        options.onShuffleStart?.();
      });

      this.anim.add(
        'shuffle-reset-banqi',
        totalDurationMs,
        (progress) => {
          const elapsed = progress * totalDurationMs;

          // Generals remain face-up and glide directly to e0/e9
          for (const g of generals) {
            const gt = Math.min(1, elapsed / 440);
            const ge = easeInOutCubic(gt);
            const x = g.startPos.x + (g.targetPos.x - g.startPos.x) * ge;
            const z = g.startPos.z + (g.targetPos.z - g.startPos.z) * ge;
            const lift = Math.sin(gt * Math.PI) * 0.36;
            g.handle.group.position.set(x, BASE_PIECE_Y + lift, z);
            g.handle.group.rotation.set(0, 0, 0);
            this.syncPieceShadow(g.handle, x, z, lift);
          }

          // 30 non-Generals: gather & flip face-down -> counter-orbit swirl -> staggered fan deal
          nonGenerals.forEach((entry, k) => {
            const meta = ringAssign[k]!;
            const radius = ringRadii[meta.ring]!;
            const baseAngle = (meta.slot / meta.count) * Math.PI * 2 + meta.ring * 0.42;
            const gatherX = Math.cos(baseAngle) * radius * 1.15;
            const gatherZ = Math.sin(baseAngle) * radius * 0.85;
            const orbitBaseLift = 0.36 + meta.ring * 0.08 + (k % 2) * 0.04;

            if (elapsed <= gatherMs) {
              const p = elapsed / gatherMs;
              const e = easeInOutCubic(p);
              const x = entry.startPos.x + (gatherX - entry.startPos.x) * e;
              const z = entry.startPos.z + (gatherZ - entry.startPos.z) * e;
              const lift = (entry.startPos.y - BASE_PIECE_Y) * (1 - e) + orbitBaseLift * e;
              entry.handle.group.position.set(x, BASE_PIECE_Y + lift, z);

              if (entry.prevWasRevealed) {
                const rotZ = Math.PI * easeInOutCubic(p);
                entry.handle.group.rotation.set(Math.sin(p * Math.PI) * 0.16, 0, rotZ);
                if (p >= 0.5) {
                  entry.handle.topCap.material = this.pieceAssets.backMaterials[entry.item.color];
                }
              } else {
                entry.handle.group.rotation.set(Math.sin(p * Math.PI) * 0.1, 0, Math.PI);
              }
              this.syncPieceShadow(entry.handle, x, z, lift);
            } else if (elapsed <= dealStartMs) {
              // Strictly face-down during the entire swirl
              entry.handle.topCap.material = this.pieceAssets.backMaterials[entry.item.color];
              const sp = (elapsed - gatherMs) / swirlMs;
              const swirlRamp = Math.sin(sp * Math.PI);
              const angle = baseAngle + ringSpeeds[meta.ring]! * Math.PI * easeInOutCubic(sp);
              const breathe = 1 + 0.12 * Math.sin(sp * Math.PI * 2 + k * 0.4);
              const x = Math.cos(angle) * radius * 1.15 * breathe;
              const z = Math.sin(angle) * radius * 0.85 * breathe;
              const lift = orbitBaseLift + 0.08 * Math.sin(sp * Math.PI * 3 + meta.slot);
              entry.handle.group.position.set(x, BASE_PIECE_Y + lift, z);
              entry.handle.group.rotation.set(
                Math.sin(angle) * 0.14 * swirlRamp,
                Math.cos(angle) * 0.06 * swirlRamp,
                Math.PI,
              );
              this.syncPieceShadow(entry.handle, x, z, lift);
            } else {
              // Staggered fan deal back to exact target slots
              entry.handle.topCap.material = this.pieceAssets.backMaterials[entry.item.color];
              const endAngle = baseAngle + ringSpeeds[meta.ring]! * Math.PI;
              const swirlEndX = Math.cos(endAngle) * radius * 1.15;
              const swirlEndZ = Math.sin(endAngle) * radius * 0.85;
              const delay = k * 8;
              const dealDur = 258;
              const rawDp = (elapsed - dealStartMs - delay) / dealDur;
              const dp = Math.max(0, Math.min(1, rawDp));
              const de = easeOutCubic(dp);
              const x = swirlEndX + (entry.targetPos.x - swirlEndX) * de;
              const z = swirlEndZ + (entry.targetPos.z - swirlEndZ) * de;
              const lift = orbitBaseLift * (1 - de) + Math.sin(dp * Math.PI) * 0.16;
              entry.handle.group.position.set(x, BASE_PIECE_Y + lift, z);
              entry.handle.group.rotation.set(0, 0, Math.PI);
              this.syncPieceShadow(entry.handle, x, z, lift);
            }
          });
          this.needsRender = true;
        },
        finishAll,
        () => {
          this.isShuffling = false;
        },
      );
      return totalDurationMs;
    }

    // Xiangqi smooth low-arc glide reset (~750ms)
    const totalDurationMs = 750;
    const glideMs = 520;
    options.onShuffleStart?.();

    this.anim.add(
      'shuffle-reset-xiangqi',
      totalDurationMs,
      (progress) => {
        const elapsed = progress * totalDurationMs;
        handles.forEach((entry, k) => {
          const delay = k * 7;
          const p = Math.max(0, Math.min(1, (elapsed - delay) / glideMs));
          const e = easeInOutCubic(p);
          const x = entry.startPos.x + (entry.targetPos.x - entry.startPos.x) * e;
          const z = entry.startPos.z + (entry.targetPos.z - entry.startPos.z) * e;
          const lift = Math.sin(p * Math.PI) * 0.34;
          entry.handle.group.position.set(x, BASE_PIECE_Y + lift, z);
          entry.handle.group.rotation.set(0, 0, entry.item.revealed ? 0 : Math.PI);
          this.syncPieceShadow(entry.handle, x, z, lift);
        });
        this.needsRender = true;
      },
      finishAll,
      () => {
        this.isShuffling = false;
      },
    );
    return totalDurationMs;
  }

  private squareToWorld(sq: Square): THREE.Vector3 {
    const sign = this.perspective === 'w' ? 1 : -1;
    const x = (sq.file - 4) * sign;
    const z = (4.5 - sq.rank) * sign;
    return new THREE.Vector3(x, BASE_PIECE_Y, z);
  }

  private worldToSquare(point: THREE.Vector3): Square | null {
    const sign = this.perspective === 'w' ? 1 : -1;
    const file = Math.round(point.x * sign + 4);
    const rank = Math.round(4.5 - point.z * sign);
    if (file < 0 || file > 8 || rank < 0 || rank > 9) return null;
    const center = this.squareToWorld({ file, rank });
    const dist = Math.hypot(point.x - center.x, point.z - center.z);
    return dist <= 0.52 ? { file, rank } : null;
  }

  private updateCameraTransform(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const aspect = width / height;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Subtle device-adaptive orthographic tilt reveals 3D foot, sidewall & rim bevel clearly
    let tiltDeg = 11.0;
    if (this.cameraAngle === 'top-down') {
      tiltDeg = 0.1;
    } else if (vw <= 640 || vh <= 520) {
      tiltDeg = 4.5;
    } else if ((vw <= 1080 && vw < vh) || vw <= 1190) {
      tiltDeg = 6.5;
    }
    this.currentTiltDeg = tiltDeg;

    const tiltRad = THREE.MathUtils.degToRad(tiltDeg);
    const viewDir = new THREE.Vector3(0, Math.cos(tiltRad), Math.sin(tiltRad)).normalize();
    const target = new THREE.Vector3(0, 0, 0);

    const worldUp = new THREE.Vector3(0, 1, 0);
    const forward = viewDir.clone().negate();
    const right = new THREE.Vector3().crossVectors(forward, worldUp).normalize();
    const camUp = new THREE.Vector3().crossVectors(right, forward).normalize();

    const halfBoardW = BOARD_SURFACE_W / 2 + 0.28;
    const halfBoardD = BOARD_SURFACE_D / 2 + 0.28;
    let maxHalfX = 0;
    let maxHalfY = 0;

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        for (const cy of [-BOARD_THICKNESS, PIECE_HEIGHT + 0.08]) {
          const offset = new THREE.Vector3(sx * halfBoardW, cy, sz * halfBoardD).sub(target);
          maxHalfX = Math.max(maxHalfX, Math.abs(offset.dot(right)));
          maxHalfY = Math.max(maxHalfY, Math.abs(offset.dot(camUp)));
        }
      }
    }

    const fillRatio = vw <= 640 || vh <= 520 ? 0.98 : 0.97;
    const halfH = Math.max(maxHalfY / fillRatio, (maxHalfX / fillRatio) / aspect);
    const halfW = halfH * aspect;

    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;
    this.camera.updateProjectionMatrix();

    this.camera.position.copy(target).addScaledVector(viewDir, 24);
    this.camera.lookAt(target);
    this.camera.updateMatrixWorld();
    this.syncVectorGrid();
    this.needsRender = true;
  }

  setPerspective(color: Color): void {
    if (this.perspective === color) return;
    this.perspective = color;
    this.boardPlaneMesh.rotation.z = color === 'w' ? 0 : Math.PI;

    for (const [id, handle] of this.pieceMap.entries()) {
      const sq = this.pieceSquareMap.get(id);
      if (sq) {
        const pos = this.squareToWorld(sq);
        handle.group.position.set(pos.x, BASE_PIECE_Y, pos.z);
        this.syncPieceShadow(handle, pos.x, pos.z, 0);
      }
    }
    this.rebuildSelectionAndMarkers();
    this.needsRender = true;
  }

  setCameraAngle(mode: CameraAngleMode): void {
    if (this.cameraAngle === mode) return;
    this.cameraAngle = mode;
    this.updateCameraTransform();
  }

  setQuality(quality: GraphicsQuality): void {
    if (this.quality === quality) return;
    this.quality = quality;
    this.applyQualitySettings();
    this.needsRender = true;
  }

  private isSoftwareRenderer(): boolean {
    try {
      const gl = this.renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const raw = dbg
        ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL))
        : String(gl.getParameter(gl.RENDERER));
      return /swiftshader|llvmpipe|software|mesa offscreen/i.test(raw);
    } catch {
      return false;
    }
  }

  private syncPixelRatio(): void {
    const effective = this.softwareGpu ? 'low' : this.quality;
    const maxDpr = effective === 'high' ? 2 : 1.5;
    const targetPr = Math.min(window.devicePixelRatio || 1, maxDpr);
    if (Math.abs(this.renderer.getPixelRatio() - targetPr) > 0.001) {
      this.renderer.setPixelRatio(targetPr);
    }
  }

  private applyQualitySettings(): void {
    this.syncPixelRatio();
    this.handleResize(true);
  }

  private onContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private onContextRestored = (): void => {
    if (this.destroyed) return;
    this.syncPixelRatio();
    this.handleResize(true);
    this.needsRender = true;
    this.renderer.render(this.scene, this.camera);
  };

  private onDprChange = (): void => {
    if (this.destroyed) return;
    this.bindDprWatcher();
    this.syncPixelRatio();
    this.handleResize(true);
  };

  private bindDprWatcher(): void {
    if (this.dprMediaQuery) {
      this.dprMediaQuery.removeEventListener('change', this.onDprChange);
      this.dprMediaQuery = null;
    }
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const dpr = window.devicePixelRatio || 1;
    const mq = window.matchMedia(`(resolution: ${dpr}dppx)`);
    mq.addEventListener('change', this.onDprChange, { once: true });
    this.dprMediaQuery = mq;
  }

  setReducedMotion(reduced: boolean): void {
    this.anim.setReducedMotion(reduced);
  }

  setInteractionLocked(locked: boolean): void {
    this.interactionLocked = locked;
    if (locked && this.isDraggingActive) {
      this.cancelDrag();
    }
  }

  syncBoard(pieces: RenderPieceItem[], animateEntrance = false): void {
    this.anim.clearAll();
    for (const handle of this.pieceMap.values()) {
      this.piecesGroup.remove(handle.group);
      this.shadowsGroup.remove(handle.contactShadow);
      handle.contactShadowMat.dispose();
    }
    this.pieceMap.clear();
    this.pieceSquareMap.clear();

    pieces.forEach((item, idx) => {
      const handle = buildPieceMesh(
        this.pieceAssets,
        item.id,
        item.color,
        item.displayType,
        item.revealed,
      );
      const pos = this.squareToWorld(item.square);
      handle.group.position.copy(pos);
      this.syncPieceShadow(handle, pos.x, pos.z, 0);
      this.piecesGroup.add(handle.group);
      this.shadowsGroup.add(handle.contactShadow);
      this.pieceMap.set(item.id, handle);
      this.pieceSquareMap.set(item.id, { ...item.square });

      if (animateEntrance && !this.anim.isReducedMotion()) {
        handle.group.position.y = BASE_PIECE_Y + 0.45;
        handle.group.scale.setScalar(0.82);
        const delay = idx * 8;
        this.anim.add(`spawn-${item.id}`, 220 + delay, (p) => {
          const localP = Math.max(0, (p * (220 + delay) - delay) / 220);
          const e = easeOutCubic(Math.min(1, localP));
          const lift = 0.45 * (1 - e);
          handle.group.position.y = BASE_PIECE_Y + lift;
          handle.group.scale.setScalar(0.82 + 0.18 * e);
          this.syncPieceShadow(handle, pos.x, pos.z, lift);
        });
      }
    });

    this.needsRender = true;
  }

  animateMove(payload: MoveAnimationPayload, onComplete?: () => void): number {
    const moving = this.pieceMap.get(payload.pieceId);
    if (!moving) {
      onComplete?.();
      return 0;
    }

    this.anim.cancelByPrefix(`anim-${payload.pieceId}`);
    const startVec = moving.group.position.clone();
    const targetVec = this.squareToWorld(payload.to);
    const dx = targetVec.x - startVec.x;
    const dz = targetVec.z - startVec.z;
    const dist = Math.hypot(dx, dz) || 1;
    const dirX = dx / dist;
    const dirZ = dz / dist;
    this.pieceSquareMap.set(payload.pieceId, { ...payload.to });

    const isFlip = Boolean(payload.flipReveal && !moving.revealed);
    const hooks = payload.soundHooks;
    const groupId = `anim-${payload.pieceId}`;

    // Reduced-motion fast path: snap immediately and fire audio/completion once
    if (this.anim.isReducedMotion()) {
      if (isFlip && payload.flipReveal) {
        const matKey = `${payload.flipReveal.color}-${payload.flipReveal.revealedType}`;
        const faceMat = this.pieceAssets.faceMaterials[matKey];
        if (faceMat) moving.topCap.material = faceMat;
        moving.revealed = true;
        moving.displayType = payload.flipReveal.revealedType;
      }
      if (payload.capturedId) {
        const cap = this.pieceMap.get(payload.capturedId);
        if (cap) {
          this.pieceMap.delete(payload.capturedId);
          this.pieceSquareMap.delete(payload.capturedId);
          this.piecesGroup.remove(cap.group);
          this.shadowsGroup.remove(cap.contactShadow);
          cap.contactShadowMat.dispose();
        }
      }
      this.resetPieceVisual(moving, payload.to);
      if (isFlip) hooks?.onFlip?.();
      else if (payload.capturedId) hooks?.onImpact?.();
      else hooks?.onLanding?.();
      this.needsRender = true;
      onComplete?.();
      return 0;
    }

    const capHandle = payload.capturedId ? this.pieceMap.get(payload.capturedId) ?? null : null;
    if (capHandle && payload.capturedId) {
      // Remove from logical/raycast maps immediately; keep mesh visible only inside effectsGroup
      this.pieceMap.delete(payload.capturedId);
      this.pieceSquareMap.delete(payload.capturedId);
      this.piecesGroup.remove(capHandle.group);
      this.effectsGroup.add(capHandle.group);
    }

    const startRotZ = moving.group.rotation.z;
    let flipSwapped = false;

    const swapBanqiFace = () => {
      if (flipSwapped || !payload.flipReveal) return;
      flipSwapped = true;
      const matKey = `${payload.flipReveal.color}-${payload.flipReveal.revealedType}`;
      const faceMat = this.pieceAssets.faceMaterials[matKey];
      if (faceMat) {
        moving.topCap.material = faceMat;
      }
      moving.revealed = true;
      moving.displayType = payload.flipReveal.revealedType;
      hooks?.onFlip?.();
    };

    // Case 1: Capture (attacker gentle flight + defender brief recoil/fade -> tray overlay handoff)
    if (capHandle) {
      const capStart = capHandle.group.position.clone();
      const capProfile = computeCaptureToTrayProfile(dist);
      const moveProfile = computeNormalMoveProfile(dist);
      moveProfile.durationMs = capProfile.attackerDurationMs;
      moveProfile.peakHeight = capProfile.peakHeight;

      // Clone per-piece materials ONLY for the fading defender so shared assets never bleed opacity
      const origBodyMat = capHandle.body.material as THREE.Material;
      const origTopMat = capHandle.topCap.material as THREE.Material;
      const origBottomMat = capHandle.bottomCap.material as THREE.Material;
      const bodyFadeMat = origBodyMat.clone() as THREE.MeshStandardMaterial;
      const topFadeMat = origTopMat.clone() as THREE.MeshBasicMaterial;
      const bottomFadeMat = origBottomMat.clone() as THREE.MeshBasicMaterial;
      bodyFadeMat.transparent = true;
      topFadeMat.transparent = true;
      bottomFadeMat.transparent = true;
      capHandle.body.material = bodyFadeMat;
      capHandle.topCap.material = topFadeMat;
      capHandle.bottomCap.material = bottomFadeMat;

      let defenderCleaned = false;
      const cleanupCaptured = () => {
        if (defenderCleaned) return;
        defenderCleaned = true;
        this.effectsGroup.remove(capHandle.group);
        this.shadowsGroup.remove(capHandle.contactShadow);
        capHandle.contactShadowMat.dispose();
        bodyFadeMat.dispose();
        topFadeMat.dispose();
        bottomFadeMat.dispose();
      };

      hooks?.onPickup?.();
      this.anim.scheduleEvent(`${groupId}:impact-fx`, capProfile.impactTimeMs, () => {
        hooks?.onImpact?.();
        AnimationController.createContactRing(
          this.effectsGroup,
          targetVec.x,
          targetVec.z,
          true,
          this.anim,
          `${groupId}:cap-ring`,
        );
      });

      this.anim.runParallel(
        groupId,
        [
          {
            id: 'attacker',
            durationMs: capProfile.attackerDurationMs,
            onUpdate: (p) => {
              const s = evaluateNormalMove(startVec, targetVec, moveProfile, p);
              moving.group.position.set(s.x, BASE_PIECE_Y + s.yOffset, s.z);
              moving.group.scale.set(s.scaleX, s.scaleY, s.scaleZ);
              if (isFlip) {
                const flipT = Math.min(1, Math.max(0, (p - 0.3) / 0.42));
                moving.group.rotation.set(s.rotX * 0.4, 0, startRotZ * (1 - easeInOutCubic(flipT)));
                if (p >= 0.5) swapBanqiFace();
              } else {
                moving.group.rotation.set(s.rotX, 0, s.rotZ);
              }
              this.syncPieceShadow(
                moving,
                s.x,
                s.z,
                s.yOffset,
                s.shadowOpacity,
                s.shadowScale,
                dirX,
                dirZ,
              );
            },
            onComplete: () => {
              if (isFlip) swapBanqiFace();
              this.resetPieceVisual(moving, payload.to);
            },
          },
          {
            id: 'defender',
            delayMs: capProfile.impactTimeMs,
            durationMs: capProfile.recoilFadeDurationMs,
            onUpdate: (p) => {
              const e = evaluateDefenderRecoilFade(
                capStart,
                { x: dirX, z: dirZ },
                BASE_PIECE_Y,
                p,
              );
              capHandle.group.position.set(e.x, e.y, e.z);
              capHandle.group.rotation.set(e.rotX, 0, e.rotZ);
              capHandle.group.scale.set(e.scaleX, e.scaleY, e.scaleZ);
              bodyFadeMat.opacity = e.opacity;
              topFadeMat.opacity = e.opacity;
              bottomFadeMat.opacity = e.opacity;
              this.syncPieceShadow(capHandle, capStart.x, capStart.z, Math.max(0, e.y - BASE_PIECE_Y), e.shadowOpacity);
            },
            onComplete: () => {
              const handoffPos = this.projectWorldPoint(capHandle.group.position);
              const startDiameterPx = this.getRenderMetrics().pieceDiameterCssPx;
              cleanupCaptured();
              payload.onCaptureHandoff?.({
                startX: handoffPos.x,
                startY: handoffPos.y,
                startDiameterPx,
              });
            },
            onCancel: cleanupCaptured,
          },
        ],
        () => {
          this.needsRender = true;
          onComplete?.();
        },
      );

      this.needsRender = true;
      return capProfile.attackerDurationMs;
    }

    // Case 2: Banqi Flip-Reveal (non-capture)
    if (isFlip && payload.flipReveal) {
      const profile = computeBanqiRevealProfile(dist);
      hooks?.onPickup?.();
      this.anim.scheduleEvent(
        `${groupId}:land-fx`,
        Math.round(profile.durationMs * profile.landingTouchdown),
        () => {
          hooks?.onLanding?.();
          AnimationController.createContactRing(
            this.effectsGroup,
            targetVec.x,
            targetVec.z,
            false,
            this.anim,
            `${groupId}:land-ring`,
          );
        },
      );

      this.anim.add(
        `${groupId}:flip`,
        profile.durationMs,
        (p) => {
          const exz = easeInOutCubic(Math.min(1, p / profile.landingTouchdown));
          const x = THREE.MathUtils.lerp(startVec.x, targetVec.x, exz);
          const z = THREE.MathUtils.lerp(startVec.z, targetVec.z, exz);

          let yOffset = 0;
          if (p < profile.landingTouchdown) {
            const u = p / profile.landingTouchdown;
            yOffset = Math.sin(u * Math.PI) * profile.peakHeight;
          } else {
            const b = (p - profile.landingTouchdown) / (1 - profile.landingTouchdown);
            yOffset = Math.sin(b * Math.PI) * 0.03;
          }

          if (p >= profile.flipStart && p <= profile.flipEnd) {
            const fu = (p - profile.flipStart) / (profile.flipEnd - profile.flipStart);
            moving.group.rotation.set(0.08 * Math.sin(fu * Math.PI), 0, startRotZ * (1 - easeInOutCubic(fu)));
          } else if (p > profile.flipEnd) {
            moving.group.rotation.set(0, 0, 0);
          }

          if (p >= profile.flipMid) {
            swapBanqiFace();
          }

          moving.group.position.set(x, BASE_PIECE_Y + yOffset, z);
          this.syncPieceShadow(moving, x, z, yOffset, 1, undefined, dirX, dirZ);
        },
        () => {
          swapBanqiFace();
          this.resetPieceVisual(moving, payload.to);
          this.needsRender = true;
          onComplete?.();
        },
      );

      this.needsRender = true;
      return profile.durationMs;
    }

    // Case 3: Normal Move (6-stage physical arc)
    const profile = computeNormalMoveProfile(dist);
    hooks?.onPickup?.();
    this.anim.scheduleEvent(
      `${groupId}:land-fx`,
      Math.round(profile.durationMs * profile.landingTouchdown),
      () => {
        hooks?.onLanding?.();
        AnimationController.createContactRing(
          this.effectsGroup,
          targetVec.x,
          targetVec.z,
          false,
          this.anim,
          `${groupId}:land-ring`,
        );
      },
    );

    this.anim.add(
      `${groupId}:move`,
      profile.durationMs,
      (p) => {
        const s = evaluateNormalMove(startVec, targetVec, profile, p);
        moving.group.position.set(s.x, BASE_PIECE_Y + s.yOffset, s.z);
        moving.group.rotation.set(s.rotX, 0, s.rotZ);
        moving.group.scale.set(s.scaleX, s.scaleY, s.scaleZ);
        this.syncPieceShadow(
          moving,
          s.x,
          s.z,
          s.yOffset,
          s.shadowOpacity,
          s.shadowScale,
          dirX,
          dirZ,
        );
      },
      () => {
        this.resetPieceVisual(moving, payload.to);
        this.needsRender = true;
        onComplete?.();
      },
    );

    this.needsRender = true;
    return profile.durationMs;
  }

  setSelection(
    square: Square | null,
    legalMoves: Move[],
    isCaptureSquare: (sq: Square) => boolean,
  ): void {
    this.selectedSquare = square ? { ...square } : null;
    this.legalTargets = legalMoves.map((m) => ({ from: { ...m.from }, to: { ...m.to } }));
    this.captureSet.clear();
    for (const m of legalMoves) {
      if (isCaptureSquare(m.to)) {
        this.captureSet.add(`${m.to.file},${m.to.rank}`);
      }
    }
    this.rebuildSelectionAndMarkers();
    this.needsRender = true;
  }

  private rebuildSelectionAndMarkers(): void {
    this.clearGroup(this.markersGroup);
    if (this.selectionRingMesh) {
      this.markersGroup.remove(this.selectionRingMesh);
      this.selectionRingMesh = null;
    }

    // Reset resting elevation on pieces not currently animating/dragging
    for (const [id, handle] of this.pieceMap.entries()) {
      const sq = this.pieceSquareMap.get(id);
      if (!sq || id === this.draggingPieceId) continue;
      const isSelected =
        this.selectedSquare &&
        sq.file === this.selectedSquare.file &&
        sq.rank === this.selectedSquare.rank;
      const isHovered = id === this.hoveredPieceId;
      if (!this.anim.hasActive()) {
        const lift = isSelected ? 0.13 : isHovered ? 0.04 : 0;
        handle.group.position.y = BASE_PIECE_Y + lift;
        const pos = this.squareToWorld(sq);
        this.syncPieceShadow(handle, pos.x, pos.z, lift);
      }
    }

    if (this.selectedSquare) {
      const center = this.squareToWorld(this.selectedSquare);
      const geo = new THREE.RingGeometry(0.43, 0.485, 44);
      const mat = new THREE.MeshBasicMaterial({
        color: 0x247357,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(geo, mat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(center.x, 0.013, center.z);
      this.markersGroup.add(ring);
      this.selectionRingMesh = ring;
    }

    for (const move of this.legalTargets) {
      const pos = this.squareToWorld(move.to);
      const isCap = this.captureSet.has(`${move.to.file},${move.to.rank}`);
      if (isCap) {
        const geo = new THREE.RingGeometry(0.415, 0.485, 36);
        const mat = new THREE.MeshBasicMaterial({
          color: 0xb83025,
          transparent: true,
          opacity: 0.92,
          side: THREE.DoubleSide,
        });
        const ring = new THREE.Mesh(geo, mat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(pos.x, 0.016, pos.z);
        this.markersGroup.add(ring);
      } else {
        const geo = new THREE.CircleGeometry(0.135, 24);
        const mat = new THREE.MeshBasicMaterial({
          color: 0x247357,
          transparent: true,
          opacity: 0.86,
        });
        const dot = new THREE.Mesh(geo, mat);
        dot.rotation.x = -Math.PI / 2;
        dot.position.set(pos.x, 0.014, pos.z);
        this.markersGroup.add(dot);
      }
    }
  }

  setLastMove(move: Move | null): void {
    this.clearGroup(this.lastMoveGroup);
    if (!move) {
      this.needsRender = true;
      return;
    }
    for (const sq of [move.from, move.to]) {
      const pos = this.squareToWorld(sq);
      const geo = new THREE.RingGeometry(0.56, 0.615, 4);
      const mat = new THREE.MeshBasicMaterial({
        color: 0xa66a12,
        transparent: true,
        opacity: 0.78,
        toneMapped: false,
        side: THREE.DoubleSide,
      });
      const frame = new THREE.Mesh(geo, mat);
      frame.rotation.x = -Math.PI / 2;
      frame.rotation.z = Math.PI / 4;
      frame.position.set(pos.x, 0.0085, pos.z);
      this.lastMoveGroup.add(frame);
    }
    this.needsRender = true;
  }

  setCheckState(generalSquare: Square | null, attackerSquares: Square[] = []): void {
    this.clearGroup(this.checkGroup);

    if (generalSquare) {
      const pos = this.squareToWorld(generalSquare);
      const geo = new THREE.RingGeometry(0.435, 0.51, 40);
      const mat = new THREE.MeshBasicMaterial({
        color: 0xb83025,
        transparent: true,
        opacity: 0.94,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(pos.x, 0.018, pos.z);
      this.checkGroup.add(mesh);
    }

    for (const sq of attackerSquares) {
      const pos = this.squareToWorld(sq);
      const geo = new THREE.RingGeometry(0.425, 0.495, 40);
      const mat = new THREE.MeshBasicMaterial({
        color: 0xd97706,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(pos.x, 0.017, pos.z);
      this.checkGroup.add(mesh);
    }

    this.needsRender = true;
  }

  setHintMove(move: Move | null): void {
    this.clearGroup(this.hintGroup);
    if (!move) {
      this.needsRender = true;
      return;
    }

    const p1 = this.squareToWorld(move.from);
    const p2 = this.squareToWorld(move.to);

    for (const p of [p1, p2]) {
      const geo = new THREE.RingGeometry(0.42, 0.49, 36);
      const mat = new THREE.MeshBasicMaterial({
        color: 0x3ec9a7,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(geo, mat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(p.x, 0.02, p.z);
      this.hintGroup.add(ring);
    }

    const mid = p1.clone().add(p2).multiplyScalar(0.5);
    mid.y += 0.85;
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(p1.x, 0.28, p1.z),
      mid,
      new THREE.Vector3(p2.x, 0.28, p2.z),
    );
    const tubeGeo = new THREE.TubeGeometry(curve, 24, 0.035, 8, false);
    const tubeMat = new THREE.MeshBasicMaterial({
      color: 0x3ec9a7,
      transparent: true,
      opacity: 0.82,
    });
    this.hintGroup.add(new THREE.Mesh(tubeGeo, tubeMat));
    this.needsRender = true;
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0]!;
      group.remove(child);
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        if (Array.isArray(child.material)) {
          child.material.forEach((m) => m.dispose());
        } else {
          child.material.dispose();
        }
      }
    }
  }

  private getBoardRaycastPoint(clientX: number, clientY: number): THREE.Vector3 | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const out = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.boardPlane, out) ? out : null;
  }

  private findPieceAtSquare(sq: Square): string | null {
    for (const [id, pieceSq] of this.pieceSquareMap.entries()) {
      if (pieceSq.file === sq.file && pieceSq.rank === sq.rank) {
        return id;
      }
    }
    return null;
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    if (this.interactionLocked || this.isShuffling) {
      this.callbacks.onLockedClick?.();
      return;
    }
    const pt = this.getBoardRaycastPoint(e.clientX, e.clientY);
    if (!pt) return;
    const sq = this.worldToSquare(pt);
    if (!sq) return;

    const selectedNewFriendly = this.callbacks.onSquareSelect?.(sq) ?? false;
    if (!selectedNewFriendly && this.selectedSquare) {
      if (sq.file !== this.selectedSquare.file || sq.rank !== this.selectedSquare.rank) {
        this.callbacks.onMoveAttempt?.({ from: this.selectedSquare, to: sq });
      }
      return;
    }

    const pieceId = this.findPieceAtSquare(sq);
    if (pieceId && selectedNewFriendly) {
      this.draggingPieceId = pieceId;
      this.dragStartClient = { x: e.clientX, y: e.clientY };
      this.isDraggingActive = false;
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    const pt = this.getBoardRaycastPoint(e.clientX, e.clientY);

    if (!this.interactionLocked && !this.isShuffling && this.draggingPieceId && this.dragStartClient && pt) {
      const distPx = Math.hypot(
        e.clientX - this.dragStartClient.x,
        e.clientY - this.dragStartClient.y,
      );
      if (distPx > 7) {
        this.isDraggingActive = true;
      }
      if (this.isDraggingActive) {
        const handle = this.pieceMap.get(this.draggingPieceId);
        if (handle) {
          const cx = THREE.MathUtils.clamp(pt.x, -4.4, 4.4);
          const cz = THREE.MathUtils.clamp(pt.z, -4.9, 4.9);
          handle.group.position.set(cx, BASE_PIECE_Y + 0.24, cz);
          this.syncPieceShadow(handle, cx, cz, 0.24);
          this.needsRender = true;
        }
        return;
      }
    }

    if (e.pointerType === 'touch') {
      if (this.hoveredPieceId) {
        this.hoveredPieceId = null;
        this.callbacks.onPieceHover?.(null);
        this.rebuildSelectionAndMarkers();
      }
      return;
    }

    if (!pt) {
      if (this.hoveredPieceId) {
        this.hoveredPieceId = null;
        this.callbacks.onPieceHover?.(null);
        this.rebuildSelectionAndMarkers();
      }
      return;
    }

    const sq = this.worldToSquare(pt);
    const nextHover = sq ? this.findPieceAtSquare(sq) : null;
    if (nextHover && sq) {
      this.callbacks.onPieceHover?.({ square: sq, clientX: e.clientX, clientY: e.clientY });
    } else if (this.hoveredPieceId) {
      this.callbacks.onPieceHover?.(null);
    }
    if (nextHover !== this.hoveredPieceId) {
      this.hoveredPieceId = nextHover;
      this.renderer.domElement.style.cursor = nextHover ? 'pointer' : 'default';
      this.rebuildSelectionAndMarkers();
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.draggingPieceId) return;
    const draggedId = this.draggingPieceId;
    const wasDragging = this.isDraggingActive;
    this.draggingPieceId = null;
    this.dragStartClient = null;
    this.isDraggingActive = false;

    if (!wasDragging) return;

    const pt = this.getBoardRaycastPoint(e.clientX, e.clientY);
    const dropSq = pt ? this.worldToSquare(pt) : null;
    const isLegalTarget =
      dropSq &&
      this.selectedSquare &&
      this.legalTargets.some((m) => m.to.file === dropSq.file && m.to.rank === dropSq.rank);

    if (
      dropSq &&
      this.selectedSquare &&
      (dropSq.file !== this.selectedSquare.file || dropSq.rank !== this.selectedSquare.rank)
    ) {
      this.callbacks.onMoveAttempt?.({ from: this.selectedSquare, to: dropSq });
      if (isLegalTarget) {
        return;
      }
    }

    // Snap piece back to its original square when drop is off-board or illegal
    const handle = this.pieceMap.get(draggedId);
    const origSq = this.pieceSquareMap.get(draggedId);
    if (handle && origSq) {
      const pos = this.squareToWorld(origSq);
      handle.group.position.copy(pos);
      this.syncPieceShadow(handle, pos.x, pos.z, 0);
      this.rebuildSelectionAndMarkers();
      this.needsRender = true;
    }
  };

  private cancelDrag(): void {
    if (!this.draggingPieceId) return;
    const handle = this.pieceMap.get(this.draggingPieceId);
    const origSq = this.pieceSquareMap.get(this.draggingPieceId);
    if (handle && origSq) {
      const pos = this.squareToWorld(origSq);
      handle.group.position.copy(pos);
      this.syncPieceShadow(handle, pos.x, pos.z, 0);
    }
    this.draggingPieceId = null;
    this.dragStartClient = null;
    this.isDraggingActive = false;
    this.needsRender = true;
  }

  private handleResize(force = false): void {
    if (this.destroyed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    if (
      !force &&
      this.lastContainerW > 0 &&
      this.lastContainerH > 0 &&
      Math.abs(width - this.lastContainerW) < 2 &&
      Math.abs(height - this.lastContainerH) < 2
    ) {
      return;
    }
    this.lastContainerW = width;
    this.lastContainerH = height;
    this.syncPixelRatio();
    this.updateCameraTransform();
    this.renderer.setSize(width, height, false);
    this.renderer.render(this.scene, this.camera);
    this.needsRender = false;
  }

  private startLoop(): void {
    const tick = (now: number) => {
      if (this.destroyed) return;
      const dt = Math.min(50, Math.max(0, now - this.lastFrameTime));
      this.lastFrameTime = now;

      const animActive = this.anim.update(dt);

      if (animActive || this.needsRender) {
        this.renderer.render(this.scene, this.camera);
        this.needsRender = false;
      }

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private projectWorldPoint(point: THREE.Vector3): { x: number; y: number } {
    this.camera.updateMatrixWorld();
    const projected = point.clone().project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return {
      x: rect.left + ((projected.x + 1) * 0.5) * rect.width,
      y: rect.top + ((-projected.y + 1) * 0.5) * rect.height,
    };
  }

  /** Helper for automated E2E verification of board coordinates */
  getSquareClientPosition(sq: Square): { x: number; y: number } {
    const world = this.squareToWorld(sq);
    world.y = BASE_PIECE_Y;
    return this.projectWorldPoint(world);
  }

  getRenderMetrics(): RenderMetricsSnapshot {
    const buf = new THREE.Vector2();
    this.renderer.getDrawingBufferSize(buf);
    const clientWidth = Math.max(1, this.container.clientWidth);
    const clientHeight = Math.max(1, this.container.clientHeight);
    const orthoHeight = Math.max(1e-3, this.camera.top - this.camera.bottom);
    const pxPerWorldUnit = clientHeight / orthoHeight;
    const pieceDiameterCssPx = PIECE_RADIUS * 2 * pxPerWorldUnit;
    const glyphCssPx = pieceDiameterCssPx * 0.914 * (544 / 768);
    const t = computeGridCssThicknesses(pxPerWorldUnit);
    return {
      dpr: window.devicePixelRatio || 1,
      pixelRatio: this.renderer.getPixelRatio(),
      clientWidth,
      clientHeight,
      bufferWidth: Math.round(buf.x),
      bufferHeight: Math.round(buf.y),
      orthoTop: Number(this.camera.top.toFixed(3)),
      orthoRight: Number(this.camera.right.toFixed(3)),
      pxPerWorldUnit: Number(pxPerWorldUnit.toFixed(2)),
      pieceDiameterCssPx: Number(pieceDiameterCssPx.toFixed(2)),
      glyphCssPx: Number(glyphCssPx.toFixed(2)),
      gridMainCssPx: t.mainCssPx,
      gridPalaceCssPx: t.palaceCssPx,
      gridTickCssPx: t.tickCssPx,
      tiltDeg: this.currentTiltDeg,
    };
  }

  destroy(): void {
    this.destroyed = true;
    this.isShuffling = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver.disconnect();
    if (this.dprMediaQuery) {
      this.dprMediaQuery.removeEventListener('change', this.onDprChange);
      this.dprMediaQuery = null;
    }
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);

    this.anim.clearAll();
    this.clearGroup(this.markersGroup);
    this.clearGroup(this.checkGroup);
    this.clearGroup(this.hintGroup);
    this.clearGroup(this.lastMoveGroup);
    this.clearGroup(this.effectsGroup);

    this.pieceAssets.dispose();
    for (const handle of this.pieceMap.values()) {
      handle.contactShadowMat.dispose();
    }
    this.pieceMap.clear();
    this.boardSurfaceTex.dispose();
    this.boardNormalTex.dispose();
    this.boardRoughnessTex.dispose();
    this.boardShadowTex.dispose();
    this.walnutFrameTex.dispose();
    this.walnutNormalTex.dispose();
    this.boardGridMesh?.geometry.dispose();
    this.boardGridMat.dispose();
    for (const g of this.disposableGeometries) g.dispose();
    for (const m of this.disposableMaterials) m.dispose();

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
