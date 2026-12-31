import * as T from 'three';
import { cutDuration } from '../../../shared/starlight/combatStyles';

// Positive Y turns a -Z weapon inwards on the right side. The left limb's
// parent already mirrors X, so both hands can share this local convention.
type Joint = T.Object3D;
const { smoothstep, lerp } = T.MathUtils;
export class SwordMotion {
  private start = -10;
  private cut = 0;
  private duration = 1;
  private travel = 0;
  private weight = 0;
  private direction = 1;
  private rage = false;
  strike(cut: number, elapsed: number, rage: boolean) {
    this.start = elapsed;
    this.cut = cut;
    this.duration = cutDuration(cut, rage);
    this.rage = rage;
  }
  pose(elapsed: number, morph: number, body: Joint, head: Joint, pivot: Joint) {
    if (morph > 0.5 || elapsed < this.start) this.start = -10;
    const t = (elapsed - this.start) / this.duration;
    const finish = this.cut === 3;
    const w = (this.weight = smoothstep(t, 0, 0.19) * (1 - smoothstep(t, 0.63, 1)) * (1 - smoothstep(morph, 0, 0.5)));
    const travel = (this.travel = smoothstep(t, finish ? 0.25 : 0.16, 0.58));
    const side = (this.direction = this.cut === 1 ? -1 : 1);
    const twist = finish ? 0 : side * w * lerp(-0.57, 0.68, travel);
    const lean = finish ? lerp(0.28, -0.52, travel) : -0.14;
    body.rotation.set(w * lean, twist, finish ? 0 : side * w * lerp(-0.18, 0.26, travel), 'YXZ');
    head.rotation.y = -0.78 * twist;
    // Lead with the hips without moving the pilot collider or the camera.
    body.position.set(0, w * (finish ? 0.22 - travel * 0.46 : -0.1), -w * travel * (finish ? 0.65 : 0.38));
    pivot.rotation.z += w * side * (finish ? 0 : 0.08);
  }
  limb(side: number, arm: Joint, elbow: Joint, mount: Joint, leg: Joint, knee: Joint, wing: Joint) {
    const w = this.weight,
      u = this.travel;
    const dual = this.cut === 3;
    const active = side === this.direction || dual;
    const rising = this.cut === 2;
    const height = dual ? lerp(2.38, 0.34, u) : rising ? lerp(0.05, 1.98, u) : lerp(1.68, 0.69, u);
    // Fold the off-hand into a guard while the striking arm unfolds.
    arm.rotation.set(
      lerp(arm.rotation.x, active ? height : 0.08, w),
      lerp(arm.rotation.y, active ? (dual ? 0.12 : lerp(-0.82, 0.7, u)) : -0.44, w),
      lerp(arm.rotation.z, active ? lerp(0.74, 0.08, u) : 0.52, w),
      'YXZ',
    );
    elbow.rotation.x = lerp(elbow.rotation.x, active ? lerp(0.94, 0.26, u) : 1.52, w);
    mount.rotation.set(
      lerp(mount.rotation.x, active ? -1.24 : -0.49, w),
      lerp(-0.27, active ? (dual ? lerp(-0.5, 0.42, u) : lerp(-0.88, 0.46, u)) : -0.66, w),
      (rising ? -1 : 1) * w * (dual ? 0.18 : 0.95),
    );
    mount.scale.z = 1 + w * (active ? (this.rage ? 1.05 : 0.54) : 0.1);
    leg.rotation.x += w * (side === this.direction ? 0.62 : -0.56);
    leg.rotation.y -= side * bodyTwist(this.direction, w, u);
    knee.rotation.x -= w * (side === this.direction ? 0.73 : 0.36);
    wing.rotation.z += side * w * (active ? 0.46 : 0.16);
    wing.rotation.y -= side * w * 0.32;
  }
}
function bodyTwist(direction: number, weight: number, travel: number) {
  return direction * weight * lerp(-0.32, 0.42, travel);
}
