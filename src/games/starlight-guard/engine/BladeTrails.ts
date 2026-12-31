import { Vector3 } from 'three';
import type { EnergyLines } from '../energyLines';
import type { TransformableUnitRig } from '../starlightModels';
import { cutDuration } from '../../../shared/starlight/combatStyles';

// History lives on the pilot, not the camera. Reproject it with the chassis so
// changing heading, a prediction correction or a warp cannot stretch a stroke.
export class BladeTrails {
  private tracks = [0, 1].map(() => Array.from({ length: 16 }, () => ({ at: -1, tip: new Vector3() })));
  private readonly edge = new Vector3();
  private readonly from = new Vector3();
  private readonly to = new Vector3();
  private start = -1;
  private index = 0;
  stroke(lines: EnergyLines, rig: TransformableUnitRig, cut: number, start: number, time: number, rage: boolean) {
    const phase = (time - start) / cutDuration(cut, rage);
    if (phase < 0 || phase >= 0.79) return;
    if (start !== this.start) {
      this.start = start;
      this.index = 0;
    }
    for (let i = 0; i < 2; i++) {
      if (cut !== 3 && i !== (cut === 1 ? 0 : 1)) continue;
      const track = this.tracks[i];
      const current = track[this.index % track.length];
      current.at = time;
      const tip = i === 1 ? rig.muzzleRight : rig.muzzleLeft;
      tip.getWorldPosition(current.tip);
      rig.root.worldToLocal(current.tip);
      // Quadratic spans through successive midpoints smooth low-FPS samples.
      this.edge.copy(current.tip);
      this.from.copy(this.edge).applyMatrix4(rig.root.matrixWorld);
      for (let j = 1; j < track.length && j <= this.index; j++) {
        const ctrl = track[(this.index - j + 1) % track.length];
        const old = track[(this.index - j) % track.length];
        const fade = 1 - (time - old.at) / 0.095;
        if (fade <= 0) break;
        const power = fade * Math.min(1, (0.79 - phase) * 7, phase * 5);
        const steps = Math.min(6, Math.max(1, Math.ceil(ctrl.tip.distanceTo(old.tip) * 1.6)));
        for (let k = 1; k <= steps; k++) {
          const u = k / steps;
          this.to
            .copy(this.edge)
            .multiplyScalar((1 - u) ** 2)
            .addScaledVector(ctrl.tip, 2 * u * (1 - u) + 0.5 * u * u)
            .addScaledVector(old.tip, 0.5 * u * u)
            .applyMatrix4(rig.root.matrixWorld);
          lines.line(this.from, this.to, 0.22 * fade, rage ? 0xff8823 : 0x19e2ff, power);
          lines.line(this.from, this.to, 0.055 * fade, rage ? 0xfff1b3 : 0xc8ffff, power * 1.4);
          this.from.copy(this.to);
        }
        this.edge.copy(ctrl.tip).lerp(old.tip, 0.5);
      }
    }
    this.index++;
  }
}
