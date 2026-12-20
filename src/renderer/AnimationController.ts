import * as THREE from 'three';

export interface ActiveTween {
  id: string;
  delay: number;
  elapsed: number;
  duration: number;
  started: boolean;
  onUpdate: (progress: number) => void;
  onComplete?: () => void;
  onCancel?: () => void;
}

export interface ParallelTweenTask {
  id: string;
  delayMs?: number;
  durationMs: number;
  onUpdate: (progress: number) => void;
  onComplete?: () => void;
  onCancel?: () => void;
}

export function easeOutCubic(t: number): number {
  const inv = 1 - t;
  return 1 - inv * inv * inv;
}

export function easeInCubic(t: number): number {
  return t * t * t;
}

export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function easeOutQuad(t: number): number {
  return 1 - (1 - t) * (1 - t);
}

export function easeInQuad(t: number): number {
  return t * t;
}

export function easeOutBack(t: number, overshoot = 1.35): number {
  const c3 = overshoot + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + overshoot * Math.pow(t - 1, 2);
}

export function sampleCubicBezier(
  p0: number,
  p1: number,
  p2: number,
  p3: number,
  t: number,
): number {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}

export class AnimationController {
  private tweens: ActiveTween[] = [];
  private reducedMotion = false;

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
  }

  isReducedMotion(): boolean {
    return this.reducedMotion;
  }

  hasActive(): boolean {
    return this.tweens.length > 0;
  }

  add(
    id: string,
    durationMs: number,
    onUpdate: (progress: number) => void,
    onComplete?: () => void,
    onCancel?: () => void,
  ): void {
    this.addDelayed(id, 0, durationMs, onUpdate, onComplete, onCancel);
  }

  addDelayed(
    id: string,
    delayMs: number,
    durationMs: number,
    onUpdate: (progress: number) => void,
    onComplete?: () => void,
    onCancel?: () => void,
  ): void {
    this.cancelById(id);
    if (this.reducedMotion) {
      onUpdate(1);
      onComplete?.();
      return;
    }
    const effectiveDuration = Math.max(0, durationMs);
    const effectiveDelay = Math.max(0, delayMs);
    if (effectiveDelay === 0 && effectiveDuration === 0) {
      onUpdate(1);
      onComplete?.();
      return;
    }
    this.tweens.push({
      id,
      delay: effectiveDelay,
      elapsed: 0,
      duration: Math.max(1, effectiveDuration),
      started: false,
      onUpdate,
      onComplete,
      onCancel,
    });
  }

  scheduleEvent(id: string, delayMs: number, fn: () => void): void {
    this.cancelById(id);
    if (this.reducedMotion || delayMs <= 0) {
      fn();
      return;
    }
    this.tweens.push({
      id,
      delay: delayMs,
      elapsed: 0,
      duration: 1,
      started: false,
      onUpdate: () => undefined,
      onComplete: fn,
    });
  }

  /**
   * Runs multiple delayed/timed tweens together and guarantees onAllComplete
   * runs exactly once after every task completes (never early, never on cancel).
   */
  runParallel(
    groupId: string,
    tasks: ParallelTweenTask[],
    onAllComplete?: () => void,
  ): void {
    if (tasks.length === 0) {
      onAllComplete?.();
      return;
    }
    if (this.reducedMotion) {
      for (const task of tasks) {
        task.onUpdate(1);
        task.onComplete?.();
      }
      onAllComplete?.();
      return;
    }

    let remaining = tasks.length;
    let finished = false;
    let cancelled = false;

    const markDone = () => {
      if (finished || cancelled) return;
      remaining -= 1;
      if (remaining <= 0) {
        finished = true;
        onAllComplete?.();
      }
    };

    const markCancel = () => {
      cancelled = true;
    };

    for (const task of tasks) {
      const fullId = `${groupId}:${task.id}`;
      this.addDelayed(
        fullId,
        task.delayMs ?? 0,
        task.durationMs,
        task.onUpdate,
        () => {
          task.onComplete?.();
          markDone();
        },
        () => {
          markCancel();
          task.onCancel?.();
        },
      );
    }
  }

  cancelById(id: string): void {
    const removed: ActiveTween[] = [];
    this.tweens = this.tweens.filter((t) => {
      if (t.id === id) {
        removed.push(t);
        return false;
      }
      return true;
    });
    for (const t of removed) {
      t.onCancel?.();
    }
  }

  cancelByPrefix(prefix: string): void {
    const removed: ActiveTween[] = [];
    this.tweens = this.tweens.filter((t) => {
      if (t.id.startsWith(prefix)) {
        removed.push(t);
        return false;
      }
      return true;
    });
    for (const t of removed) {
      t.onCancel?.();
    }
  }

  clearAll(): void {
    const removed = this.tweens;
    this.tweens = [];
    for (const t of removed) {
      t.onCancel?.();
    }
  }

  update(dtMs: number): boolean {
    if (this.tweens.length === 0) return false;
    const completed: ActiveTween[] = [];

    for (const tween of this.tweens) {
      tween.elapsed += dtMs;
      if (tween.elapsed < tween.delay) continue;

      const activeElapsed = tween.elapsed - tween.delay;
      tween.started = true;
      const raw = Math.min(1, activeElapsed / tween.duration);
      tween.onUpdate(raw);
      if (raw >= 1) {
        completed.push(tween);
      }
    }

    if (completed.length > 0) {
      const doneSet = new Set(completed);
      this.tweens = this.tweens.filter((t) => !doneSet.has(t));
      for (const tween of completed) {
        tween.onComplete?.();
      }
    }

    return true;
  }

  /**
   * Subtle matte contact ring on touchdown or collision (zero glow/bloom).
   */
  static createContactRing(
    sceneGroup: THREE.Group,
    x: number,
    z: number,
    isCapture: boolean,
    controller: AnimationController,
    id: string,
  ): void {
    if (controller.isReducedMotion()) return;
    const geo = isCapture
      ? new THREE.RingGeometry(0.24, 0.31, 32)
      : new THREE.RingGeometry(0.32, 0.365, 32);
    const mat = new THREE.MeshBasicMaterial({
      color: isCapture ? 0xb53428 : 0x5d4425,
      transparent: true,
      opacity: isCapture ? 0.56 : 0.34,
      toneMapped: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.014, z);
    sceneGroup.add(mesh);

    const cleanup = () => {
      sceneGroup.remove(mesh);
      geo.dispose();
      mat.dispose();
    };

    const startOpacity = mat.opacity;
    controller.add(
      id,
      isCapture ? 260 : 200,
      (p) => {
        const e = easeOutCubic(p);
        const s = 1 + e * (isCapture ? 1.15 : 0.42);
        mesh.scale.set(s, s, 1);
        mat.opacity = startOpacity * (1 - e);
      },
      cleanup,
      cleanup,
    );
  }

  /**
   * Restrained directional wood-chip burst at capture collision point (3-6 matte flecks).
   */
  static createWoodImpactBurst(
    sceneGroup: THREE.Group,
    x: number,
    z: number,
    dirX: number,
    dirZ: number,
    count: number,
    controller: AnimationController,
    id: string,
  ): void {
    if (controller.isReducedMotion() || count <= 0) return;

    const baseAngle = Math.atan2(dirZ, dirX);
    const group = new THREE.Group();
    sceneGroup.add(group);

    interface ChipState {
      mesh: THREE.Mesh;
      geo: THREE.PlaneGeometry;
      mat: THREE.MeshBasicMaterial;
      vx: number;
      vy: number;
      vz: number;
      spinZ: number;
    }

    const chips: ChipState[] = [];
    for (let i = 0; i < count; i++) {
      const spread = (i - (count - 1) / 2) * 0.42;
      const angle = baseAngle + spread;
      const speed = 0.95 + (i % 3) * 0.38;
      const size = 0.036 + (i % 2) * 0.014;
      const geo = new THREE.PlaneGeometry(size, size * 0.72);
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xd8b97d : 0x8f5a30,
        transparent: true,
        opacity: 0.92,
        toneMapped: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, 0.14, z);
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = angle;
      group.add(mesh);
      chips.push({
        mesh,
        geo,
        mat,
        vx: Math.cos(angle) * speed,
        vy: 0.95 + (i % 2) * 0.45,
        vz: Math.sin(angle) * speed,
        spinZ: (i % 2 === 0 ? 1 : -1) * (6 + i),
      });
    }

    const cleanup = () => {
      sceneGroup.remove(group);
      for (const c of chips) {
        c.geo.dispose();
        c.mat.dispose();
      }
    };

    const durationSec = 0.28;
    controller.add(
      id,
      durationSec * 1000,
      (p) => {
        const t = p * durationSec;
        const fade = 1 - easeInQuad(p);
        for (const c of chips) {
          c.mesh.position.set(
            x + c.vx * t,
            Math.max(0.02, 0.14 + c.vy * t - 3.6 * t * t),
            z + c.vz * t,
          );
          c.mesh.rotation.z += c.spinZ * 0.016;
          c.mat.opacity = 0.92 * fade;
        }
      },
      cleanup,
      cleanup,
    );
  }
}
