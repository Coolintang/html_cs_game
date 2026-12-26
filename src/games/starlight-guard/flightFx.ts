import * as THREE from 'three';

// One dynamic line buffer for debris and near-field flight streaks.
// The ring buffer recycles the oldest spark during heavy crossfire.
export class FlightFx {
  private sparks = Array.from({ length: 384 }, () => ({
    p: new THREE.Vector3(),
    v: new THREE.Vector3(),
    tint: new THREE.Color(),
    life: 0,
  }));
  private cursor = 0;
  private grains = Array.from({ length: 86 }, () =>
    new THREE.Vector3().random().subScalar(0.5).multiplyScalar(62),
  );
  private positions = new THREE.BufferAttribute(
    new Float32Array(6 * (this.sparks.length + this.grains.length)),
    3,
  );
  private colors = new THREE.BufferAttribute(new Float32Array(this.positions.array.length), 3);
  private geo = new THREE.BufferGeometry();
  private blue = new THREE.Color(0x86dfff);
  private origin = new THREE.Vector3();
  private previous = new THREE.Vector3();
  private count = 0;
  constructor(scene: THREE.Scene) {
    this.geo.setAttribute('position', this.positions.setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', this.colors.setUsage(THREE.DynamicDrawUsage));
    const lines = new THREE.LineSegments(
      this.geo,
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    lines.frustumCulled = false;
    scene.add(lines);
  }
  burst(p: THREE.Vector3, color: number, size: number) {
    for (let j = 0; j < Math.ceil(size * 5); j++) {
      const s = this.sparks[this.cursor++ % this.sparks.length];
      s.p.copy(p);
      s.v.randomDirection().multiplyScalar(size * (2 + Math.random() * 5));
      s.tint.set(j % 4 ? color : 0xffefcc);
      s.life = 0.14 + 0.28 * Math.random();
    }
  }
  private line(p: THREE.Vector3, v: THREE.Vector3, c: THREE.Color, a: number, length: number) {
    const j = this.count;
    this.positions.setXYZ(j, p.x, p.y, p.z);
    this.positions.setXYZ(j + 1, p.x - v.x * length, p.y - v.y * length, p.z - v.z * length);
    this.colors.setXYZ(j, c.r * a, c.g * a, c.b * a);
    this.colors.setXYZ(j + 1, 0, 0, 0);
    this.count += 2;
  }
  reset() {
    for (const s of this.sparks) s.life = 0;
  }
  update(dt: number, pos: THREE.Vector3, velocity: THREE.Vector3) {
    this.count = 0;
    for (const s of this.sparks) {
      if (s.life <= 0) continue;
      s.life = Math.max(0, s.life - dt);
      s.p.addScaledVector(s.v, dt);
      this.line(s.p, s.v, s.tint, s.life * 3, 0.047);
    }
    const speed = velocity.length();
    if (speed > 9) {
      const warpRatio = Math.min(1, Math.max(0, (speed - 38) / 82));
      const streakAlpha = Math.min(0.72, (speed - 9) * 0.008 + warpRatio * 0.28);
      const streakLen = 0.036 + warpRatio * 0.068;
      for (const grain of this.grains) {
        grain.add(this.previous).sub(pos).addScalar(31);
        grain
          .set(
            grain.x - 62 * Math.floor(grain.x / 62),
            grain.y - 62 * Math.floor(grain.y / 62),
            grain.z - 62 * Math.floor(grain.z / 62),
          )
          .subScalar(31);
        this.line(this.origin.copy(grain).add(pos), velocity, this.blue, streakAlpha, streakLen);
      }
    }
    this.previous.copy(pos);
    this.geo.setDrawRange(0, this.count);
    this.positions.needsUpdate = this.colors.needsUpdate = true;
  }
}
