import * as THREE from 'three';

// Camera-facing ribbons batched in one draw. The width is in world units;
// even distant fire retains a narrow luminous edge. Clip the centre line
// before extrusion so arcs crossing the camera cannot cover the viewport.
const limit = 4608;
const stride = 11;
const vertexShader = `
  attribute vec3 endPoint;
  attribute vec3 tint;
  attribute float width;
  attribute float strength;
  attribute vec2 corner;
  varying vec3 light;
  varying float lateral;
  uniform vec2 resolution;
  void main() {
    vec3 a = (modelViewMatrix * vec4(position,1.)).xyz;
    vec3 b = (modelViewMatrix * vec4(endPoint,1.)).xyz;
    float nearZ = -.39;
    if (min(a.z,b.z) >= nearZ) {
      gl_Position = vec4(0.,0.,2.,1.);
      return;
    }
    if (a.z>nearZ) a = mix(a,b,(nearZ-a.z)/(b.z-a.z));
    if (b.z>nearZ) b = mix(b,a,(nearZ-b.z)/(a.z-b.z));
    vec4 p = projectionMatrix * vec4(a,1.);
    vec4 q = projectionMatrix * vec4(b,1.);
    vec2 delta = (q.xy/q.w-p.xy/p.w)*resolution;
    vec2 normal = vec2(-delta.y,delta.x)/max(.0001,length(delta));
    gl_Position = mix(p,q,corner.x);
    float pixels = .5 * resolution.y * projectionMatrix[1][1] * width / gl_Position.w;
    gl_Position.xy += normal * corner.y * max(1.35,pixels) * 2. * gl_Position.w / resolution;
    lateral = corner.y;
    light = sqrt(tint) * strength * clamp(pixels*.9,.32,1.);
  }`;
const fragmentShader = `
  varying vec3 light;
  varying float lateral;
  void main() {
    float x = abs(lateral);
    float glow = .42*exp(-x*x*5.)+.78*exp(-x*x*58.);
    gl_FragColor = vec4(light*glow,1.);
  }`;

export class EnergyLines {
  private data = new THREE.InterleavedBuffer(new Float32Array(limit * 4 * stride), stride).setUsage(
    THREE.DynamicDrawUsage,
  );
  private geo = new THREE.BufferGeometry();
  private resolution = new THREE.Vector2();
  private count = 0;
  private color = new THREE.Color();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    const indices = new Uint16Array(limit * 6);
    const corners = new Float32Array(limit * 8);
    for (let i = 0; i < limit; i++) {
      const k = i * 4;
      indices.set([k, k + 1, k + 2, k + 2, k + 1, k + 3], i * 6);
      corners.set([0, -1, 0, 1, 1, -1, 1, 1], i * 8);
    }
    this.geo.setIndex(new THREE.BufferAttribute(indices, 1));
    this.geo.setAttribute('corner', new THREE.BufferAttribute(corners, 2));
    for (const [key, size, offset] of [
      ['position', 3, 0],
      ['endPoint', 3, 3],
      ['tint', 3, 6],
      ['width', 1, 9],
      ['strength', 1, 10],
    ] as const)
      this.geo.setAttribute(key, new THREE.InterleavedBufferAttribute(this.data, size, offset));
    const mesh = new THREE.Mesh(
      this.geo,
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: { resolution: { value: this.resolution } },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    );
    mesh.material.forceSinglePass = true;
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    this.geo.setDrawRange(0, 0);
    scene.add(mesh);
  }

  line(a: THREE.Vector3, b: THREE.Vector3, width: number, hex: number, power = 1) {
    if (this.count >= limit || power <= 0.002 || width <= 0) return;
    const c = this.color.setHex(hex),
      attr = this.data.array;
    let i = this.count++ * 4 * stride;
    for (let j = 0; j < 4; j++) {
      attr[i++] = a.x;
      attr[i++] = a.y;
      attr[i++] = a.z;
      attr[i++] = b.x;
      attr[i++] = b.y;
      attr[i++] = b.z;
      attr[i++] = c.r;
      attr[i++] = c.g;
      attr[i++] = c.b;
      attr[i++] = width;
      attr[i++] = power;
    }
  }

  arc(
    center: THREE.Vector3,
    x: THREE.Vector3,
    y: THREE.Vector3,
    radius: number,
    width: number,
    hex: number,
    power: number,
    start = 0,
    sweep = Math.PI * 2,
    steps = 48,
    taper = false,
  ) {
    this.a
      .copy(center)
      .addScaledVector(x, radius * Math.cos(start))
      .addScaledVector(y, radius * Math.sin(start));
    for (let i = 1; i <= steps; i++) {
      const angle = start + (sweep * i) / steps;
      this.b
        .copy(center)
        .addScaledVector(x, radius * Math.cos(angle))
        .addScaledVector(y, radius * Math.sin(angle));
      this.line(this.a, this.b, taper ? (width * i) / steps : width, hex, power);
      this.a.copy(this.b);
    }
  }

  flush(renderer: THREE.WebGLRenderer) {
    renderer.getDrawingBufferSize(this.resolution);
    this.geo.setDrawRange(0, this.count * 6);
    if (this.count) {
      this.data.clearUpdateRanges();
      this.data.addUpdateRange(0, this.count * 4 * stride);
      this.data.needsUpdate = true;
    }
    this.count = 0;
  }
}
