import * as THREE from 'three';

// The light the player reflects: a photo studio built inside a dark stadium.
// It is never drawn, only prefiltered (PMREM) into scene.environment.
//
// Frame: +z is toward the camera, +x is screen right. The Stage turns this
// environment with the camera, so the highlights stay where they were placed
// from every side and it is the player who turns under the lights.

function panelTexture(soft, cells = null) {
  // a softbox: bright core with feathered edges; `cells` = [cols, rows] of lamps
  const w = 128, h = 128;
  const data = new Uint8Array(w * h * 4);
  const smooth = (x) => x * x * (3 - 2 * x);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w, v = (y + 0.5) / h;
      const ex = Math.min(1, Math.min(u, 1 - u) / soft), ey = Math.min(1, Math.min(v, 1 - v) / soft);
      let a = smooth(ex) * smooth(ey);
      if (cells) {
        const cx = (u * cells[0]) % 1 - 0.5, cy = (v * cells[1]) % 1 - 0.5;
        a = smooth(Math.min(1, Math.max(0, (0.46 - Math.hypot(cx, cy)) / 0.14)));
      }
      const i = (y * w + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = Math.round(a * 255);
      data[i + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, w, h);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

// width, height in metres; direction as azimuth (0 = camera, + = right) and elevation in degrees
const PANELS = [
  // key: the big octabox around the key light, and a weak cool fill from the other side
  { w: 2.8, h: 2.4, az: 44, el: 38, d: 5, i: 5.0, c: 0xfffefc, soft: 0.35 },
  { w: 3.2, h: 3.0, az: -50, el: 12, d: 5, i: 0.55, c: 0xdfe9ff, soft: 0.45 },
  // low and frontal: reaches the face under the helmet
  { w: 1.6, h: 0.9, az: 8, el: -12, d: 5, i: 1.9, c: 0xfffaf4, soft: 0.45 },
  // long strips either side: the clean vertical highlights down helmet and thighs
  { w: 0.40, h: 5.0, az: 88, el: 14, d: 4.4, i: 4.2, c: 0xffffff, soft: 0.25 },
  { w: 0.40, h: 5.0, az: -98, el: 14, d: 4.4, i: 5.5, c: 0xf0f5ff, soft: 0.25 },
  // kickers from behind, for the edge of dark cloth
  { w: 1.2, h: 4.2, az: 142, el: 18, d: 5, i: 6.5, c: 0xf0f5ff, soft: 0.25 },
  { w: 1.2, h: 4.2, az: -138, el: 18, d: 5, i: 9, c: 0xf0f5ff, soft: 0.25 },
  // top light over the crown
  { w: 1.1, h: 3.2, az: 0, el: 88, d: 4.2, i: 3.6, c: 0xffffff, soft: 0.3 },
  // stadium banks far out front: small lamp grids that glint in the clear coat
  { w: 1.5, h: 0.62, az: 17, el: 24, d: 8, i: 16, c: 0xffffff, cells: [7, 3] },
  { w: 1.5, h: 0.62, az: -21, el: 24, d: 8, i: 13, c: 0xffffff, cells: [7, 3] },
];

export function buildEnvironment(renderer) {
  const scene = new THREE.Scene();
  const junk = [];

  // walls: dark floor, dim haze around the horizon, darker sky
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(20, 48, 32),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vP;
        void main(){
          vec3 d = normalize(vP);
          float front = 0.5 + 0.5 * d.z;                       // the camera side is a little lifter
          float sky = mix(0.09, 0.045, smoothstep(0.0, 0.8, d.y)) * mix(0.7, 1.0, front);
          float ground = mix(0.07, 0.03, smoothstep(0.0, -0.6, d.y));
          float v = mix(ground, sky, smoothstep(-0.05, 0.06, d.y));
          gl_FragColor = vec4(vec3(0.93, 0.98, 1.08) * v, 1.0);
        }`,
    }),
  );
  scene.add(dome);
  junk.push(dome.geometry, dome.material);

  for (const p of PANELS) {
    const map = panelTexture(p.soft || 0.1, p.cells);
    const geo = new THREE.PlaneGeometry(p.w, p.h);
    const mat = new THREE.MeshBasicMaterial({ map, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    mat.color.set(p.c).multiplyScalar(p.i);
    const m = new THREE.Mesh(geo, mat);
    m.position.setFromSphericalCoords(p.d, THREE.MathUtils.degToRad(90 - p.el), THREE.MathUtils.degToRad(p.az));
    m.lookAt(0, 0, 0);
    scene.add(m);
    junk.push(map, geo, mat);
  }

  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0.012, 0.1, 50, { size: 256 });
  pmrem.dispose();
  for (const j of junk) j.dispose();
  return target;
}
