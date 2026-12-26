import * as THREE from 'three';
import { toonMaterial, outlineMaterial, addOutlineNormals } from '../render/toon';
import { fxTime } from '../render/fx2';

// Cached geometry/material for short-lived ability meshes (projectiles, orbs,
// blades, boulders, tethers). Meshes are flagged so that cleanup never disposes
// the shared resources. Animated materials read the shared `fxTime` clock, so a
// cached material animates every mesh that uses it without per-mesh updates.
const geoCache = new Map<string, THREE.BufferGeometry>();
const matCache = new Map<string, THREE.Material>();

function geo(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}

function mat<T extends THREE.Material>(key: string, make: () => T): T {
  let m = matCache.get(key) as T | undefined;
  if (!m) {
    m = make();
    matCache.set(key, m);
  }
  return m;
}

function shared<T extends THREE.Object3D>(o: T): T {
  o.userData.sharedGeo = true;
  o.userData.sharedMat = true;
  return o;
}

export function glowMat(color: number, opacity = 1): THREE.MeshBasicMaterial {
  return mat(`glow-${color}-${opacity}`, () => {
    const m = new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, toneMapped: false, depthWrite: opacity >= 1 });
    m.color.multiplyScalar(2.2); // HDR: blooms
    return m;
  });
}

export function addMat(color: number, opacity = 0.6): THREE.MeshBasicMaterial {
  return mat(`add-${color}-${opacity}`, () => {
    const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    m.color.multiplyScalar(2); // HDR: blooms
    return m;
  });
}

// ---------------------------------------------------------------------------
// Shaders
const NOISE_GLSL = /* glsl */ `
  float h31(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float n3(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    vec3 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h31(i), h31(i + vec3(1, 0, 0)), u.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), u.x), u.y),
               mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), u.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), u.x), u.y), u.z);
  }
`;

/** Fresnel energy shell: bright rim, churning plasma bands, transparent middle. */
function energyMat(color: number, strength = 1): THREE.ShaderMaterial {
  return mat(`energy-${color}-${strength}`, () => new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color).multiplyScalar(2.1 * strength) }, uTime: fxTime },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() {
        vP = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal); vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime;
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      ${NOISE_GLSL}
      void main() {
        float fres = pow(max(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.0), 2.2);
        float n = n3(vP * 3.2 + vec3(0.0, uTime * 2.4, uTime * 1.3));
        float bands = smoothstep(0.55, 0.9, n) * 0.9;
        float a = fres * 1.35 + bands * 0.55 + 0.06;
        gl_FragColor = vec4(uColor * a + vec3(fres * fres * 0.6), 1.0);
      }`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  }));
}

/** Thin ring that spins around its own axis in the vertex shader (orbit rings). */
function orbitMat(color: number, speed: number, tilt: number): THREE.ShaderMaterial {
  return mat(`orbit-${color}-${speed}-${tilt}`, () => new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color).multiplyScalar(2.3) }, uTime: fxTime, uSpeed: { value: speed }, uTilt: { value: tilt } },
    vertexShader: /* glsl */ `
      uniform float uTime; uniform float uSpeed; uniform float uTilt;
      varying float vA;
      void main() {
        float a = uTime * uSpeed;
        vec3 p = position;
        // Spin in the ring's plane, then tilt the plane.
        p.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * p.xy;
        p.yz = mat2(cos(uTilt), sin(uTilt), -sin(uTilt), cos(uTilt)) * p.yz;
        vA = atan(position.y, position.x);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; varying float vA;
      void main() {
        // A bright comet head running around a faint ring.
        float head = pow(max(0.5 + 0.5 * cos(vA), 0.0), 6.0);
        gl_FragColor = vec4(uColor * (0.25 + head * 1.6), 1.0);
      }`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  }));
}

/** Tail that fades from the object backwards (cone along -Z). */
function tailMat(color: number): THREE.ShaderMaterial {
  return mat(`tail-${color}`, () => new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color).multiplyScalar(2.0) }, uTime: fxTime },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal); vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        float along = max(1.0 - vUv.y, 0.0); // cone UVs: 0 at the base (head), 1 at the tip
        float facing = abs(dot(normalize(vN), normalize(vV)));
        float flick = 0.8 + 0.2 * sin(vUv.x * 25.0 + uTime * 30.0 - along * 12.0);
        float a = pow(along, 1.6) * pow(facing, 0.7) * flick;
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  }));
}

/** Crescent blade: white-hot outer edge, color body, streaks scrolling along it. */
function bladeMat(color: number, opacity = 1): THREE.ShaderMaterial {
  return mat(`blade-${color}-${opacity}`, () => new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color).multiplyScalar(2.1) }, uTime: fxTime, uOpacity: { value: opacity } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime; uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float across = vUv.y;   // 0 inner edge, 1 outer edge
        float along = vUv.x;
        float rim = smoothstep(0.6, 0.97, across);
        float body = smoothstep(0.0, 0.5, across);
        float tips = smoothstep(0.0, 0.12, along) * smoothstep(1.0, 0.88, along);
        float streak = 0.7 + 0.3 * sin(along * 30.0 - uTime * 26.0 + across * 4.0);
        float a = (body * 0.6 * streak + rim * 1.2) * tips * uOpacity;
        gl_FragColor = vec4((uColor + vec3(rim * 1.4)) * a, 1.0);
      }`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  }));
}

/** Water skin: fresnel rim, moving caustic light and a gentle wobble. */
function waterMat(): THREE.ShaderMaterial {
  return mat('water', () => new THREE.ShaderMaterial({
    uniforms: { uTime: fxTime },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() {
        vec3 p = position * (1.0 + 0.035 * sin(position.y * 6.0 + uTime * 5.0) + 0.025 * sin(position.x * 7.0 - uTime * 4.0));
        vP = position;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vN = normalize(normalMatrix * normal); vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() {
        float fres = pow(max(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.0), 2.0);
        vec3 q = vP * 5.0;
        float c = sin(q.x + sin(q.y * 1.3 + uTime * 2.0) * 1.5 + uTime) * sin(q.y + sin(q.z * 1.1 - uTime * 1.6) * 1.5) * sin(q.z + uTime * 1.2);
        float caustic = smoothstep(0.35, 0.8, abs(c));
        vec3 deep = vec3(0.12, 0.55, 0.75);
        vec3 col = deep * 0.55 + vec3(0.75, 1.0, 1.0) * (fres * 0.9 + caustic * 0.45);
        float a = 0.22 + fres * 0.55 + caustic * 0.2;
        gl_FragColor = vec4(col, a);
      }`,
    transparent: true,
    depthWrite: false,
  }));
}

/** Scrolling energy along a tube (tethers, beams): bright core, soft edges, flowing pulses. */
function beamMat(color: number): THREE.ShaderMaterial {
  return mat(`beam-${color}`, () => new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color).multiplyScalar(2.0) }, uTime: fxTime },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal); vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        float facing = abs(dot(normalize(vN), normalize(vV)));
        float core = pow(facing, 4.0);
        float pulse = 0.65 + 0.35 * sin(vUv.y * 40.0 - uTime * 22.0);
        float twist = smoothstep(0.6, 1.0, sin(vUv.x * 18.85 + vUv.y * 30.0 - uTime * 14.0));
        float a = (pow(facing, 1.3) * 0.8 * pulse + twist * 0.35) ;
        gl_FragColor = vec4(uColor * a + vec3(core * 0.9), 1.0);
      }`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  }));
}

let haloTex: THREE.Texture | null = null;
function halo(color: number, size: number): THREE.Sprite {
  if (!haloTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.2, 'rgba(255,255,255,0.6)');
    grd.addColorStop(0.55, 'rgba(255,255,255,0.15)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    haloTex = new THREE.CanvasTexture(c);
  }
  const m = mat(`halo-${color}`, () => {
    const sm = new THREE.SpriteMaterial({ map: haloTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
    sm.color.setHex(color).multiplyScalar(1.6);
    return sm;
  });
  const s = shared(new THREE.Sprite(m));
  s.scale.setScalar(size);
  return s;
}

// ---------------------------------------------------------------------------
// Models

/**
 * Energy orb: a white-hot core inside a churning fresnel shell, two tilted
 * orbit rings with comet heads, a soft halo and a fading comet tail behind it
 * (projectiles point their +Z along the flight path).
 */
export function spark(color: number, r: number): THREE.Group {
  const g = new THREE.Group();
  const core = shared(new THREE.Mesh(geo('ico2', () => new THREE.IcosahedronGeometry(1, 2)), glowMat(0xffffff)));
  core.scale.setScalar(r * 0.5);
  const inner = shared(new THREE.Mesh(geo('ico2', () => new THREE.IcosahedronGeometry(1, 2)), glowMat(color, 0.85)));
  inner.scale.set(r * 0.78, r * 0.78, r * 0.95);
  const shell = shared(new THREE.Mesh(geo('ico3', () => new THREE.IcosahedronGeometry(1, 3)), energyMat(color)));
  shell.scale.set(r * 1.3, r * 1.3, r * 1.55);
  const ringGeo = geo('orbitRing', () => new THREE.TorusGeometry(1, 0.045, 6, 56));
  const ring1 = shared(new THREE.Mesh(ringGeo, orbitMat(color, 7, 0.9)));
  ring1.scale.setScalar(r * 1.75);
  const ring2 = shared(new THREE.Mesh(ringGeo, orbitMat(color, -5.5, -0.7)));
  ring2.scale.setScalar(r * 1.55);
  const tail = shared(new THREE.Mesh(geo('tailCone', () => {
    const c = new THREE.ConeGeometry(1, 1, 18, 1, true);
    c.rotateX(Math.PI / 2); // tip toward +Z ... flip so the tip trails behind
    c.rotateY(Math.PI);
    c.translate(0, 0, -0.5);
    return c;
  }), tailMat(color)));
  tail.scale.set(r * 1.0, r * 1.0, r * 4.2);
  g.add(halo(color, r * 5.5), shell, inner, core, ring1, ring2, tail);
  return g;
}

/** Detailed boulder: noise-displaced faceted rock with moss, lichen and a few embedded crystals. */
export function boulder(r: number): THREE.Group {
  const g = new THREE.Group();
  const dg = geo('rock2', () => {
    const ig = new THREE.IcosahedronGeometry(1, 2);
    const p = ig.getAttribute('position') as THREE.BufferAttribute;
    const seen = new Map<string, number>();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
      let k = seen.get(key);
      if (k === undefined) {
        const n = Math.sin(x * 5.1 + y * 2.3) * 0.5 + Math.sin(y * 4.7 - z * 3.9) * 0.35 + Math.sin(z * 6.3 + x * 1.7) * 0.25;
        k = 0.86 + n * 0.12 - Math.max(0, -y - 0.55) * 0.35; // flatter underside
        seen.set(key, k);
      }
      p.setXYZ(i, x * k, y * k * 0.92, z * k);
    }
    const flat = ig.toNonIndexed();
    flat.computeVertexNormals();
    return addOutlineNormals(flat);
  });
  const rock = shared(new THREE.Mesh(dg, mat('rock', () => toonMaterial(0x857a6c))));
  rock.scale.setScalar(r);
  rock.castShadow = true;
  const o = shared(new THREE.Mesh(dg, mat('rockOutline', () => outlineMaterial(0x140a10, 0.04))));
  rock.add(o);
  const mossGeo = geo('ico1', () => new THREE.IcosahedronGeometry(1, 1));
  const mossMat = mat('moss', () => toonMaterial(0x6a9a48));
  const lichenMat = mat('lichen', () => toonMaterial(0xa8b858));
  for (const [x, y, z, s, m] of [
    [0.05, 0.78, 0.1, 0.5, mossMat],
    [-0.45, 0.62, -0.25, 0.28, mossMat],
    [0.5, 0.5, -0.3, 0.22, lichenMat],
    [0.3, 0.6, 0.45, 0.18, lichenMat],
  ] as const) {
    const moss = shared(new THREE.Mesh(mossGeo, m));
    moss.scale.set(s, s * 0.45, s);
    moss.position.set(x, y, z);
    rock.add(moss);
  }
  const crystalGeo = geo('crystal', () => {
    const c = new THREE.OctahedronGeometry(1, 0);
    c.scale(0.35, 1, 0.35);
    return c;
  });
  for (const [x, y, z, rx, rz, s] of [
    [0.7, 0.2, 0.35, 0.3, -0.9, 0.22],
    [-0.62, 0.05, 0.5, -0.4, 0.8, 0.18],
    [0.15, -0.1, -0.85, 1.1, 0.2, 0.2],
  ]) {
    const c = shared(new THREE.Mesh(crystalGeo, glowMat(0xc8e07a)));
    c.scale.setScalar(s);
    c.position.set(x, y, z);
    c.rotation.set(rx, 0, rz);
    rock.add(c);
  }
  g.add(rock);
  return g;
}

/**
 * Crescent blade: a tapered crescent (pointed tips, thick middle) with a
 * white-hot outer edge and streaks running along it, inside a wider soft
 * after-glow. Oriented like the original torus crescent.
 */
export function crescent(color: number, r: number): THREE.Group {
  const g = new THREE.Group();
  const bg = geo('blade3d', () => {
    // Swept along a 0.9π arc with a flattened elliptical cross-section: pointed tips,
    // thick in the middle, and real thickness so it reads from every camera angle.
    const segs = 56;
    const ring = 10;
    const arc = Math.PI * 0.9;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const a = t * arc;
      const w = 0.34 * Math.pow(Math.sin(Math.PI * t), 0.8) + 0.012;
      const h = w * 0.42 + 0.01;
      const rc = 1.0 - w / 2;
      for (let j = 0; j <= ring; j++) {
        const phi = (j / ring) * Math.PI * 2;
        const rr = rc + (Math.cos(phi) * w) / 2;
        pos.push(Math.cos(a) * rr, Math.sin(a) * rr, (Math.sin(phi) * h) / 2);
        uv.push(t, (Math.cos(phi) + 1) / 2);
      }
    }
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < ring; j++) {
        const a0 = i * (ring + 1) + j;
        const b0 = a0 + ring + 1;
        idx.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1);
      }
    }
    const b = new THREE.BufferGeometry();
    b.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    b.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    b.setIndex(idx);
    b.rotateZ(Math.PI * 0.05);
    b.rotateX(Math.PI / 2);
    b.rotateY(Math.PI / 2 + Math.PI * 0.45);
    b.computeVertexNormals();
    return b;
  });
  const blade = shared(new THREE.Mesh(bg, bladeMat(color)));
  blade.scale.setScalar(r);
  const glow = shared(new THREE.Mesh(bg, bladeMat(color, 0.35)));
  glow.scale.set(r * 1.14, r * 2.4, r * 1.14);
  const echo = shared(new THREE.Mesh(bg, bladeMat(color, 0.4)));
  echo.scale.setScalar(r * 0.82);
  echo.position.z = -r * 0.35;
  g.add(glow, echo, blade);
  return g;
}

/** Water bubble: caustic-lit, wobbling skin with highlights and a few droplets inside. */
export function bubble(r: number): THREE.Group {
  const g = new THREE.Group();
  const skin = shared(new THREE.Mesh(geo('sphere32', () => new THREE.SphereGeometry(1, 32, 24)), waterMat()));
  skin.scale.setScalar(r);
  const rim = shared(new THREE.Mesh(geo('sphere16', () => new THREE.SphereGeometry(1, 16, 12)), mat('bubbleRim', () => new THREE.MeshBasicMaterial({ color: 0xe0ffff, transparent: true, opacity: 0.32, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false }))));
  rim.scale.setScalar(r * 1.04);
  const shineGeo = geo('ico1', () => new THREE.IcosahedronGeometry(1, 1));
  const shine = shared(new THREE.Mesh(shineGeo, glowMat(0xffffff)));
  shine.scale.set(r * 0.16, r * 0.1, r * 0.16);
  shine.position.set(r * 0.42, r * 0.5, r * 0.5);
  const shine2 = shared(new THREE.Mesh(shineGeo, glowMat(0xffffff)));
  shine2.scale.setScalar(r * 0.06);
  shine2.position.set(r * 0.62, r * 0.3, r * 0.5);
  g.add(skin, rim, shine, shine2);
  const dropMat = mat('drop', () => new THREE.MeshBasicMaterial({ color: 0xbff6ff, transparent: true, opacity: 0.6, depthWrite: false }));
  for (const [x, y, z, s] of [[-0.3, -0.2, 0.1, 0.09], [0.2, -0.35, -0.2, 0.06], [-0.1, 0.25, -0.3, 0.07], [0.35, 0.05, 0.25, 0.05]]) {
    const d = shared(new THREE.Mesh(shineGeo, dropMat));
    d.scale.setScalar(r * s);
    d.position.set(x * r, y * r, z * r);
    g.add(d);
  }
  return g;
}

/** Energy tube of unit length along +Z (scale z to stretch): flowing pulses around a white core. */
export function beam(color: number, w: number): THREE.Mesh {
  const bg = geo('beamTube', () => {
    const c = new THREE.CylinderGeometry(0.8, 0.8, 1, 14, 1, true);
    c.rotateX(Math.PI / 2);
    c.translate(0, 0, 0.5);
    return c;
  });
  const m = shared(new THREE.Mesh(bg, beamMat(color)));
  m.scale.set(w, w, 1);
  const core = shared(new THREE.Mesh(geo('beamBox', () => {
    const b = new THREE.BoxGeometry(1, 1, 1);
    b.translate(0, 0, 0.5);
    return b;
  }), addMat(0xffffff, 0.75)));
  core.scale.set(0.28, 0.28, 1);
  m.add(core);
  return m;
}

export function sharedGeo(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  return geo(key, make);
}
export function sharedMat<T extends THREE.Material>(key: string, make: () => T): T {
  return mat(key, make);
}
export function markShared<T extends THREE.Object3D>(m: T): T {
  return shared(m);
}
