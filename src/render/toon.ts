import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';

// ---------------------------------------------------------------------------
// Toon shading: a shared 4-step gradient map for MeshToonMaterial (a lifted
// darkest band keeps shaded sides readable instead of near-black).
// ---------------------------------------------------------------------------
let gradient: THREE.DataTexture | null = null;
export function toonGradient(): THREE.DataTexture {
  if (gradient) return gradient;
  const data = new Uint8Array([112, 112, 116, 255, 158, 158, 160, 255, 212, 212, 212, 255, 255, 255, 255, 255]);
  gradient = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  gradient.minFilter = THREE.NearestFilter;
  gradient.magFilter = THREE.NearestFilter;
  gradient.generateMipmaps = false;
  gradient.needsUpdate = true;
  return gradient;
}

export function toonMaterial(color: THREE.ColorRepresentation = 0xffffff, vertexColors = false): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({
    color: vertexColors ? 0xffffff : color,
    gradientMap: toonGradient(),
    vertexColors,
  });
}

/**
 * Cel rim light for characters: a crisp band of light on faces turned away
 * from the camera, tinted by uRimColor (warm sky light, or the element's
 * colour while Awakened). Injected before the final colour write.
 */
export const RIM_UNIFORMS_GLSL = /* glsl */ `
  uniform vec3 uRimColor;
  uniform float uRim;
`;
export const RIM_GLSL = /* glsl */ `
  {
    vec3 rimN = normalize(normal);
    vec3 rimView = normalize(vViewPosition);
    float fres = 1.0 - clamp(dot(rimN, rimView), 0.0, 1.0);
    // Only silhouettes facing sideways: tops of heads and shoulders stay unlit.
    vec3 upView = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
    float side = 1.0 - abs(dot(rimN, upView));
    float rimBand = smoothstep(0.6, 0.74, fres) * smoothstep(0.35, 0.7, side);
    outgoingLight += uRimColor * rimBand * uRim * (0.4 + 0.6 * diffuseColor.rgb);
  }
`;

/** Unlit glowing material for emissive details (eyes, embers, crystals). */
export function glowMaterial(vertexColors = true, color: THREE.ColorRepresentation = 0xffffff): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color: vertexColors ? 0xffffff : color, vertexColors, toneMapped: false });
}

// ---------------------------------------------------------------------------
// Inverted-hull outlines. Each geometry gets an `outlineNormal` attribute with
// position-welded (smoothed) normals, so hard-edged boxes get a gap-free hull.
// ---------------------------------------------------------------------------
/** Impact jiggle shared by the toon body and its outline hull (amplitude 0 = off). */
export const WOBBLE_GLSL = /* glsl */ `
  uniform float uWobble;
  uniform float uWobbleT;
  vec3 wobbleOffset(vec3 p, vec3 n) {
    return n * uWobble * sin(dot(p, vec3(9.0, 7.0, 11.0)) + uWobbleT * 38.0);
  }
`;
const OUTLINE_VERT = /* glsl */ `
  attribute vec3 outlineNormal;
  uniform float thickness;
  ${WOBBLE_GLSL}
  #include <common>
  #include <fog_pars_vertex>
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position + wobbleOffset(position, outlineNormal), 1.0);
    vec3 n = normalize(normalMatrix * outlineNormal);
    float w = max(thickness, -mvPosition.z * 0.0021);
    mvPosition.xyz += n * w;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;
const OUTLINE_FRAG = /* glsl */ `
  uniform vec3 color;
  uniform float opacity;
  #include <common>
  #include <fog_pars_fragment>
  void main() {
    gl_FragColor = vec4(color, opacity);
    #include <fog_fragment>
  }
`;

export function outlineMaterial(color: THREE.ColorRepresentation = 0x000000, thickness = 0.03): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      { color: { value: new THREE.Color(color) }, thickness: { value: thickness }, opacity: { value: 1 }, uWobble: { value: 0 }, uWobbleT: { value: 0 } },
    ]),
    vertexShader: OUTLINE_VERT,
    fragmentShader: OUTLINE_FRAG,
    side: THREE.BackSide,
    fog: true,
  });
}

/** Adds the welded `outlineNormal` attribute to a non-indexed geometry. */
export function addOutlineNormals(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const nor = geo.getAttribute('normal') as THREE.BufferAttribute;
  const acc = new Map<string, [number, number, number]>();
  const keyOf = (i: number) =>
    `${Math.round(pos.getX(i) * 1000)},${Math.round(pos.getY(i) * 1000)},${Math.round(pos.getZ(i) * 1000)}`;
  for (let i = 0; i < pos.count; i++) {
    const k = keyOf(i);
    const a = acc.get(k) || [0, 0, 0];
    a[0] += nor.getX(i);
    a[1] += nor.getY(i);
    a[2] += nor.getZ(i);
    acc.set(k, a);
  }
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const a = acc.get(keyOf(i))!;
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    out[i * 3] = a[0] / l;
    out[i * 3 + 1] = a[1] / l;
    out[i * 3 + 2] = a[2] / l;
  }
  geo.setAttribute('outlineNormal', new THREE.BufferAttribute(out, 3));
  return geo;
}

// ---------------------------------------------------------------------------
// Part helpers: build vertex-colored, non-indexed geometry pieces that can be
// merged into one mesh per material (one draw call per rig joint / prop).
// ---------------------------------------------------------------------------
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();

export interface Xform {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

export function xformMatrix(t: Xform = {}): THREE.Matrix4 {
  _p.set(t.x || 0, t.y || 0, t.z || 0);
  _e.set(t.rx || 0, t.ry || 0, t.rz || 0);
  _q.setFromEuler(_e);
  _s.set(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1);
  return _m.compose(_p, _q, _s);
}

/** Converts any geometry into a non-indexed, vertex-colored, flat-shaded piece. */
export function part(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, t?: Xform): THREE.BufferGeometry {
  let g = geo.index ? geo.toNonIndexed() : geo;
  if (g === geo) g = geo.clone();
  g.deleteAttribute('uv');
  if (g.getAttribute('uv1')) g.deleteAttribute('uv1');
  g.applyMatrix4(xformMatrix(t));
  g.computeVertexNormals();
  const c = new THREE.Color(color);
  const n = g.getAttribute('position').count;
  const cols = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    cols[i * 3] = c.r;
    cols[i * 3 + 1] = c.g;
    cols[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.dispose();
  return g;
}

export const box = (w: number, h: number, d: number, color: THREE.ColorRepresentation, t?: Xform) =>
  part(new THREE.BoxGeometry(w, h, d), color, t);

// ---------------------------------------------------------------------------
// Character parts: chamfered boxes with a soft top-to-bottom shade baked into
// the vertex colours, so limbs read as rounded, painted toy pieces.
// ---------------------------------------------------------------------------
const bevelCache = new Map<string, THREE.BufferGeometry>();
const _corner = new THREE.Vector3();

/** A box with 45° chamfered edges and corners (26 flat faces). */
export function chamferBox(w: number, h: number, d: number, c: number): THREE.BufferGeometry {
  const key = `${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)},${c.toFixed(3)}`;
  let g = bevelCache.get(key);
  if (!g) {
    const pts: THREE.Vector3[] = [];
    const x = w / 2;
    const y = h / 2;
    const z = d / 2;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        for (const sz of [-1, 1]) {
          pts.push(_corner.set(sx * x, sy * (y - c), sz * (z - c)).clone());
          pts.push(_corner.set(sx * (x - c), sy * y, sz * (z - c)).clone());
          pts.push(_corner.set(sx * (x - c), sy * (y - c), sz * z).clone());
        }
      }
    }
    g = new ConvexGeometry(pts);
    bevelCache.set(key, g);
  }
  return g.clone();
}

/** Vertex-colour shade: darker toward the part's bottom, lighter on top. */
function shadeByHeight(g: THREE.BufferGeometry, amount: number): void {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const col = g.getAttribute('color') as THREE.BufferAttribute;
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  const span = Math.max(1e-4, bb.max.y - bb.min.y);
  for (let i = 0; i < pos.count; i++) {
    const k = 1 - amount * (1 - (pos.getY(i) - bb.min.y) / span);
    col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k);
  }
}

/** Rounded, softly shaded box for character models (falls back to a plain box when tiny). */
export function softBox(w: number, h: number, d: number, color: THREE.ColorRepresentation, t?: Xform): THREE.BufferGeometry {
  const m = Math.min(w, h, d);
  const c = Math.min(0.035, m * 0.2);
  const geo = c < 0.006 ? new THREE.BoxGeometry(w, h, d) : chamferBox(w, h, d, c);
  // Shade in local space (before the transform), then place.
  const g = part(geo, color);
  if (m > 0.03 && h > 0.05) shadeByHeight(g, 0.16);
  g.applyMatrix4(xformMatrix(t));
  g.computeVertexNormals();
  return g;
}
export const cyl = (rt: number, rb: number, h: number, seg: number, color: THREE.ColorRepresentation, t?: Xform) =>
  part(new THREE.CylinderGeometry(rt, rb, h, seg), color, t);
export const cone = (r: number, h: number, seg: number, color: THREE.ColorRepresentation, t?: Xform) =>
  part(new THREE.ConeGeometry(r, h, seg), color, t);
export const ico = (r: number, color: THREE.ColorRepresentation, t?: Xform, detail = 0) =>
  part(new THREE.IcosahedronGeometry(r, detail), color, t);
export const octa = (r: number, color: THREE.ColorRepresentation, t?: Xform) =>
  part(new THREE.OctahedronGeometry(r), color, t);
export const dodeca = (r: number, color: THREE.ColorRepresentation, t?: Xform) =>
  part(new THREE.DodecahedronGeometry(r), color, t);
export const tetra = (r: number, color: THREE.ColorRepresentation, t?: Xform) =>
  part(new THREE.TetrahedronGeometry(r), color, t);
export const torus = (r: number, tube: number, rs: number, ts: number, color: THREE.ColorRepresentation, t?: Xform, arc = Math.PI * 2) =>
  part(new THREE.TorusGeometry(r, tube, rs, ts, arc), color, t);

export function merge(parts: THREE.BufferGeometry[], withOutline = true): THREE.BufferGeometry {
  const g = parts.length === 1 ? parts[0] : mergeGeometries(parts, false)!;
  if (parts.length > 1) for (const p of parts) p.dispose();
  if (withOutline) addOutlineNormals(g);
  g.computeBoundingSphere();
  return g;
}

/** A mesh plus its outline hull as a single Group-less pair. */
export function meshWithOutline(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  outline: THREE.Material | null,
  castShadow = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  if (outline) {
    if (!geo.getAttribute('outlineNormal')) addOutlineNormals(geo);
    const o = new THREE.Mesh(geo, outline);
    o.castShadow = false;
    o.receiveShadow = false;
    o.name = 'outline';
    mesh.add(o);
  }
  return mesh;
}

/** Shared static materials for the arena & props. */
export const SHARED = {
  _toonVC: null as THREE.MeshToonMaterial | null,
  _outline: null as THREE.ShaderMaterial | null,
  get toonVC(): THREE.MeshToonMaterial {
    return (this._toonVC ||= toonMaterial(0xffffff, true));
  },
  get outline(): THREE.ShaderMaterial {
    return (this._outline ||= outlineMaterial(0x140a10, 0.035));
  },
};

export function disposeObject(obj: THREE.Object3D): void {
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    if (mat) {
      const mats = Array.isArray(mat) ? mat : [mat];
      for (const mm of mats) {
        if (mm === SHARED._toonVC || mm === SHARED._outline) continue;
        mm.dispose();
      }
    }
  });
}
