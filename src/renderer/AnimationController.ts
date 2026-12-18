import * as THREE from 'three';

export interface ActiveTween {
  id: string;
  elapsed: number;
  duration: number;
  onUpdate: (progress: number) => void;
  onComplete?: () => void;
}

export function easeOutCubic(t: number): number {
  const inv = 1 - t;
  return 1 - inv * inv * inv;
}

export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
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
  ): void {
    this.cancelById(id);
    const effectiveDuration = this.reducedMotion ? 0 : Math.max(16, durationMs);
    if (effectiveDuration === 0) {
      onUpdate(1);
      onComplete?.();
      return;
    }
    this.tweens.push({
      id,
      elapsed: 0,
      duration: effectiveDuration,
      onUpdate,
      onComplete,
    });
  }

  cancelById(id: string): void {
    this.tweens = this.tweens.filter((t) => t.id !== id);
  }

  clearAll(): void {
    this.tweens = [];
  }

  update(dtMs: number): boolean {
    if (this.tweens.length === 0) return false;
    const completed: ActiveTween[] = [];

    for (const tween of this.tweens) {
      tween.elapsed += dtMs;
      const raw = Math.min(1, tween.elapsed / tween.duration);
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

  static createRingRipple(
    sceneGroup: THREE.Group,
    x: number,
    z: number,
    colorHex: number,
    controller: AnimationController,
    id: string,
  ): void {
    const geo = new THREE.RingGeometry(0.18, 0.24, 32);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.015, z);
    sceneGroup.add(mesh);

    controller.add(
      id,
      260,
      (p) => {
        const e = easeOutCubic(p);
        const s = 1 + e * 1.45;
        mesh.scale.set(s, s, 1);
        mat.opacity = 0.72 * (1 - e);
      },
      () => {
        sceneGroup.remove(mesh);
        geo.dispose();
        mat.dispose();
      },
    );
  }
}
