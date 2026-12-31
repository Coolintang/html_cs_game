import { MathUtils } from 'three';

export function contactScale(distanceSq: number) {
  return 1 + 1.55 * MathUtils.smoothstep(Math.sqrt(distanceSq), 32, 255);
}
