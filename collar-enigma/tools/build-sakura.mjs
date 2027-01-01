import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class {
    readAsArrayBuffer(blob) { blob.arrayBuffer().then((buf) => { this.result = buf; if (this.onloadend) this.onloadend(); }); }
    readAsDataURL(blob) { blob.arrayBuffer().then((buf) => { this.result = `data:${blob.type};base64,${Buffer.from(buf).toString('base64')}`; if (this.onloadend) this.onloadend(); }); }
  };
}

const here = dirname(fileURLToPath(import.meta.url));
const rootDir = join(here, '..');
const modelsDir = join(rootDir, 'assets', 'models');
mkdirSync(modelsDir, { recursive: true });

/* ================= RNG + noise (deterministic) ================= */
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20270101);
const rand = (a = 1, b) => (b === undefined ? rng() * a : a + rng() * (b - a));
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

function hash2i(x, y) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(
    lerp(hash2i(xi, yi), hash2i(xi + 1, yi), u),
    lerp(hash2i(xi, yi + 1), hash2i(xi + 1, yi + 1), u), v);
}
function vnoiseTile(x, y, px, py) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const X0 = ((xi % px) + px) % px, X1 = (X0 + 1) % px;
  const Y0 = ((yi % py) + py) % py, Y1 = (Y0 + 1) % py;
  return lerp(
    lerp(hash2i(X0, Y0), hash2i(X1, Y0), u),
    lerp(hash2i(X0, Y1), hash2i(X1, Y1), u), v);
}
function fbmTile(u, v, pu, pv, oct = 4) {
  let sum = 0, amp = 0.5, norm = 0, f = 1, px = pu, py = pv;
  for (let k = 0; k < oct; k++, f *= 2, px *= 2, py *= 2, amp *= 0.55) {
    sum += amp * vnoiseTile(u * px, v * py, px, py); norm += amp;
  }
  return sum / norm;
}
const fbm2 = (x, y, oct = 4) => {
  let s = 0, a = 0.5, n = 0;
  for (let k = 0; k < oct; k++, a *= 0.55) { s += a * vnoise(x * (1 << k), y * (1 << k)); n += a; }
  return s / n;
};

/* ================= procedural textures (PNG, injected into GLB later) ================= */
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crc]);
}
function pngEncode(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr), pngChunk('IDAT', deflateSync(raw, { level: 9 })), pngChunk('IEND', Buffer.alloc(0)),
  ]);
}
function heightToNormalPNG(w, h, height, strength = 2.2) {
  const rgba = new Uint8Array(w * h * 4);
  const H = (x, y) => height[(((y + h) % h) * w) + ((x + w) % w)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * strength;
    const dy = (H(x, y + 1) - H(x, y - 1)) * strength;
    let nx = -dx, ny = dy, nz = 1;
    const il = 1 / Math.hypot(nx, ny, nz); nx *= il; ny *= il; nz *= il;
    const i = (y * w + x) * 4;
    rgba[i] = (nx * 0.5 + 0.5) * 255; rgba[i + 1] = (ny * 0.5 + 0.5) * 255; rgba[i + 2] = (nz * 0.5 + 0.5) * 255; rgba[i + 3] = 255;
  }
  return pngEncode(w, h, rgba);
}

function barkTextures() {
  const W = 512, H = 512, rgba = new Uint8Array(W * H * 4), height = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / H;
    const nLong = fbmTile(u, v, 10, 3, 5);                    // fissures elongated along V (branch length)
    let ridged = Math.pow(1 - Math.abs(2 * nLong - 1), 1.4);
    const fine = fbmTile(u, v, 48, 48, 3);
    const streak = fbmTile(u, v, 26, 6, 4);
    const crack = sstep(0.72, 0.95, 1 - ridged * 0.85 - fine * 0.25);
    const hgt = clamp01(ridged * 0.62 + fine * 0.26 + streak * 0.18 - crack * 0.45);
    height[y * W + x] = hgt;
    let r = lerp(46, 118, ridged), g = lerp(36, 94, ridged), b = lerp(28, 66, ridged);
    const hi = sstep(0.55, 0.9, fine) * 0.5;
    r = lerp(r, 176, hi); g = lerp(g, 146, hi); b = lerp(b, 110, hi);
    const dk = crack * 0.75; r *= 1 - dk; g *= 1 - dk; b *= 1 - dk * 0.9;
    const moss = sstep(0.6, 0.78, fbmTile(u, v, 5, 5, 3)) * 0.4;
    r = lerp(r, 84, moss); g = lerp(g, 102, moss); b = lerp(b, 54, moss);
    const grain = (hash2i(x * 3 + 91, y * 3 + 47) - 0.5) * 22;
    const i = (y * W + x) * 4;
    rgba[i] = clamp01((r + grain) / 255) * 255; rgba[i + 1] = clamp01((g + grain) / 255) * 255; rgba[i + 2] = clamp01((b + grain) / 255) * 255; rgba[i + 3] = 255;
  }
  return { color: pngEncode(W, H, rgba), normal: heightToNormalPNG(W, H, height, 2.4) };
}

function groundTextures() {
  const W = 512, H = 512, rgba = new Uint8Array(W * H * 4), height = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / H;
    const patch = fbmTile(u, v, 6, 6, 5);
    const mossM = sstep(0.42, 0.62, patch);
    const fine = fbmTile(u, v, 40, 40, 3);
    height[y * W + x] = patch * 0.6 + fine * 0.4;
    let r = lerp(78, 52, mossM), g = lerp(60, 84, mossM), b = lerp(40, 38, mossM);
    const bright = sstep(0.6, 0.85, fbmTile(u + 0.37, v + 0.11, 9, 9, 4)) * mossM;
    r = lerp(r, 116, bright * 0.7); g = lerp(g, 146, bright * 0.7); b = lerp(b, 76, bright * 0.7);
    const sp = (hash2i(x * 5 + 17, y * 5 + 93) - 0.5) * 30 + (fine - 0.5) * 36;
    const i = (y * W + x) * 4;
    rgba[i] = clamp01((r + sp) / 255) * 255; rgba[i + 1] = clamp01((g + sp) / 255) * 255; rgba[i + 2] = clamp01((b + sp) / 255) * 255; rgba[i + 3] = 255;
  }
  return { color: pngEncode(W, H, rgba), normal: heightToNormalPNG(W, H, height, 1.4) };
}

function petalTexture() {
  const W = 256, H = 256, rgba = new Uint8Array(W * H * 4);
  // IMAGE CONVENTION (glTF, UV origin top-left): texture top rows (y=0) == v=0 == petal BASE.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / H; // v: 0 base -> 1 tip
    let r, g, b;
    // authentic sakura pink: near-white blush base -> soft rose tip (not candy saturated)
    if (v < 0.45) { const t = v / 0.45; r = 255; g = lerp(247, 233, t); b = lerp(243, 239, t); }
    else if (v < 0.8) { const t = (v - 0.45) / 0.35; r = 255; g = lerp(233, 205, t); b = lerp(239, 223, t); }
    else { const t = (v - 0.8) / 0.2; r = 255; g = lerp(205, 168, t); b = lerp(223, 202, t); }
    const vein = Math.exp(-Math.pow((u - 0.5) / 0.028, 2)) * (0.10 + 0.06 * v);       // midrib
    const sideVeins = Math.max(0, Math.sin((u * 22 + v * 7) * Math.PI)) * Math.max(0, Math.sin((u * 22 - v * 7) * Math.PI)) * 0.05;
    const edge = Math.pow(Math.abs(u - 0.5) * 2, 3) * 0.16 * sstep(0.3, 1, v);          // pinker edges near tip
    const dk = vein + sideVeins;
    r *= 1 - dk * 0.5; g *= 1 - dk; b *= 1 - dk * 0.6;
    r = lerp(r, 255, edge * 0.4); g = lerp(g, 165, edge); b = lerp(b, 200, edge);
    const sp = (hash2i(x * 7 + 31, y * 7 + 71) - 0.5) * 8;
    const i = (y * W + x) * 4;
    rgba[i] = clamp01((r + sp) / 255) * 255; rgba[i + 1] = clamp01((g + sp) / 255) * 255; rgba[i + 2] = clamp01((b + sp) / 255) * 255; rgba[i + 3] = 255;
  }
  return pngEncode(W, H, rgba);
}

/* ================= materials ================= */
// NOTE: maps are NOT set here (Node has no canvas for the exporter); they are
// injected into the exported GLB JSON afterwards (see injectTextures).
const matBark = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.94, metalness: 0.0 });
matBark.name = 'Sakura_Bark';
const matPetal = new THREE.MeshStandardMaterial({
  color: 0xffffff, vertexColors: true, roughness: 0.5, metalness: 0.0,
  emissive: 0xff8fb8, emissiveIntensity: 0.10, side: THREE.DoubleSide,
});
matPetal.name = 'Sakura_Petal';
const matLeaf = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.72, metalness: 0.0, emissive: 0x1d3310, emissiveIntensity: 0.25, side: THREE.DoubleSide });
matLeaf.name = 'Sakura_Leaf';
const matGround = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1.0, metalness: 0.0 });
matGround.name = 'Sakura_Ground';
const matStone = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.95, metalness: 0.0 });
matStone.name = 'Sakura_Stone';
const matLanternGlow = new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffa64d, emissiveIntensity: 2.8, roughness: 0.4, metalness: 0.0 });
matLanternGlow.name = 'Lantern_Glow';
const matFirefly = new THREE.MeshStandardMaterial({ color: 0xf4ffb0, emissive: 0xd8ff7a, emissiveIntensity: 3.4, roughness: 0.3, metalness: 0.0 });
matFirefly.name = 'Firefly_Glow';

/* ================= geometry helpers ================= */
const UP = new THREE.Vector3(0, 1, 0);
function setColors(geo, fn) {
  const pos = geo.attributes.position, n = pos.count, col = new Float32Array(n * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, i); const c = fn(v, i); col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2]; }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}
function tintGeo(geo, tint) {
  const col = geo.attributes.color;
  for (let i = 0; i < col.count; i++) { col.setXYZ(i, col.getX(i) * tint[0], col.getY(i) * tint[1], col.getZ(i) * tint[2]); }
  return geo;
}
function prepGeo(geo, colorFn) {
  if (colorFn) setColors(geo, colorFn);
  if (!geo.attributes.color) setColors(geo, () => [1, 1, 1]);
  if (!geo.attributes.uv) {
    const n = geo.attributes.position.count;
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  }
  if (!geo.attributes.normal) geo.computeVertexNormals();
  return geo;
}
const stdMatrix = (pos, quat, s) => new THREE.Matrix4().compose(pos, quat, typeof s === 'number' ? new THREE.Vector3(s, s, s) : s);

/* Tapered tube along points, parallel-transport frames, bark ridge displacement + mossy vertex colour. */
function makeTube(points, { radial = 12, radiusFn, colorFn, uvRepeatU = 2, uvWorldScale = 0.9 }) {
  const nSeg = points.length - 1;
  const tangents = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
    tangents.push(new THREE.Vector3().subVectors(b, a).normalize());
  }
  let normal = new THREE.Vector3(1, 0, 0);
  if (Math.abs(normal.dot(tangents[0])) > 0.9) normal.set(0, 0, 1);
  normal.sub(tangents[0].clone().multiplyScalar(normal.dot(tangents[0]))).normalize();
  const frames = [];
  for (let i = 0; i < points.length; i++) {
    const t = tangents[i];
    normal = normal.clone().sub(t.clone().multiplyScalar(normal.dot(t))).normalize();
    if (normal.lengthSq() < 0.5) normal.set(1, 0, 0).sub(t.clone().multiplyScalar(t.x)).normalize();
    const binormal = new THREE.Vector3().crossVectors(t, normal).normalize();
    frames.push({ t, n: normal.clone(), b: binormal });
  }
  const arc = [0];
  for (let i = 1; i < points.length; i++) arc.push(arc[i - 1] + points[i].distanceTo(points[i - 1]));
  const posArr = [], colArr = [], uvArr = [], idx = [];
  for (let i = 0; i < points.length; i++) {
    const tt = i / nSeg, { n: fn_, b: fb } = frames[i];
    for (let j = 0; j <= radial; j++) {
      const th = (j / radial) * Math.PI * 2;
      const dir = fn_.clone().multiplyScalar(Math.cos(th)).add(fb.clone().multiplyScalar(Math.sin(th)));
      const r = radiusFn(tt, th);
      const p = points[i].clone().add(dir.clone().multiplyScalar(r));
      posArr.push(p.x, p.y, p.z);
      const c = colorFn(tt, th, dir, p);
      colArr.push(c[0], c[1], c[2]);
      uvArr.push((j / radial) * uvRepeatU, arc[i] / uvWorldScale);
    }
  }
  const ring = radial + 1;
  for (let i = 0; i < nSeg; i++) for (let j = 0; j < radial; j++) {
    const a = i * ring + j, b = a + ring;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

function barkColorFn(seedOff, mossAmount) {
  return (t, th, dir, p) => {
    const streak = 0.78 + 0.22 * Math.sin(th * 9 + t * 16 + seedOff);
    const patch = fbm2(Math.cos(th) * 1.6 + seedOff, t * 5 + Math.sin(th) * 1.6, 3);
    let base = lerp(0.62, 1.0, patch) * streak;
    let r = base, g = base * 0.88, b = base * 0.74;
    // moss on upward-facing / shady patches, stronger low on the tree
    const moss = sstep(0.58, 0.8, fbm2(p.x * 1.4 + seedOff * 3, p.z * 1.4 + p.y * 0.8, 3)) * mossAmount;
    const upFace = clamp01(dir.y * 0.5 + 0.5);
    const m = moss * (0.35 + 0.65 * upFace);
    r = lerp(r, 0.42, m * 0.7); g = lerp(g, 0.55, m * 0.7); b = lerp(b, 0.30, m * 0.7);
    return [r, g, b];
  };
}

function branchCurve(dir0, length, nSeg, { sag = 0.2, curl = 0.5, wiggle = 0.05 } = {}) {
  const pts = [new THREE.Vector3(0, 0, 0)];
  const dir = dir0.clone().normalize();
  const step = length / nSeg;
  const pos = new THREE.Vector3(0, 0, 0);
  for (let i = 1; i <= nSeg; i++) {
    const t = i / nSeg;
    dir.lerp(UP, curl * 0.06 * (0.35 + t));                 // phototropic rise toward the tip
    dir.y -= sag * 0.05 * Math.sin(Math.PI * Math.min(t * 1.15, 1)); // mid-span droop of flower weight
    const axis = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).cross(dir);
    if (axis.lengthSq() > 1e-4) dir.applyAxisAngle(axis.normalize(), wiggle * rand(0.4, 1.1));
    dir.normalize();
    pos.add(dir.clone().multiplyScalar(step));
    pts.push(pos.clone());
  }
  return pts;
}
function pointAt(pts, t) {
  const f = clamp01(t) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)), u = f - i;
  return pts[i].clone().lerp(pts[i + 1], u);
}
function dirAt(pts, t) {
  const f = clamp01(t) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f));
  return pts[i + 1].clone().sub(pts[i]).normalize();
}

/* Sakura petal: length +Y, width X, cup +Z. Notched (two-lobed) tip, gradient colours. */
function makePetalGeo({ len = 0.05, width = 0.66, segU = 3, segV = 4, cup = 0.55, bend = 0.3, notch = 0.20 } = {}) {
  const posArr = [], colArr = [], uvArr = [], idx = [];
  const cBase = [1.0, 0.97, 0.96], cTip = [1.0, 0.86, 0.91], cVein = [1.0, 0.99, 0.98];
  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const prof = Math.pow(Math.sin(Math.PI * (0.06 + 0.88 * v)), 0.85) * (0.35 + 0.65 * sstep(0, 0.22, v));
    for (let iu = 0; iu <= segU; iu++) {
      const u = -1 + (2 * iu) / segU;
      const x = u * width * len * 0.5 * prof;
      let y = v * len;
      if (iv === segV) y -= notch * len * (1 - Math.abs(u));        // centre notch
      const z = cup * len * 0.30 * u * u - bend * len * 0.30 * Math.pow(v, 3) + 0.10 * len * Math.sin(v * Math.PI) * (1 - u * u);
      posArr.push(x, y, z);
      let c = [lerp(cBase[0], cTip[0], v), lerp(cBase[1], cTip[1], v), lerp(cBase[2], cTip[2], v)];
      const vein = Math.exp(-Math.pow(u / 0.3, 2)) * 0.35;
      c = [lerp(c[0], cVein[0], vein), lerp(c[1], cVein[1], vein), lerp(c[2], cVein[2], vein)];
      colArr.push(c[0], c[1], c[2]);
      uvArr.push((u + 1) / 2, v);
    }
  }
  const ring = segU + 1;
  for (let iv = 0; iv < segV; iv++) for (let iu = 0; iu < segU; iu++) {
    const a = iv * ring + iu, b = a + ring;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}
const basePetalGeo = makePetalGeo({ len: 0.05 });
const fallPetalGeo = makePetalGeo({ len: 0.062, segU: 3, segV: 5, cup: 0.9, bend: 0.45 });

function makeLeafGeo(len = 0.14, width = 0.34) {
  const segU = 2, segV = 4, posArr = [], colArr = [], uvArr = [], idx = [];
  const bronze = rng() < 0.28;
  const c0 = bronze ? [0.48, 0.30, 0.18] : [0.28, 0.42, 0.17];
  const c1 = bronze ? [0.72, 0.48, 0.26] : [0.52, 0.66, 0.30];
  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const prof = Math.pow(Math.sin(Math.PI * (0.05 + 0.9 * Math.pow(v, 0.85))), 0.8);
    for (let iu = 0; iu <= segU; iu++) {
      const u = -1 + (2 * iu) / segU;
      const x = u * width * len * 0.5 * prof;
      const y = v * len;
      const z = -Math.abs(u) * len * 0.16 * (1 - v * 0.4) + len * 0.22 * v * v;
      posArr.push(x, y, z);
      colArr.push(lerp(c0[0], c1[0], v), lerp(c0[1], c1[1], v), lerp(c0[2], c1[2], v));
      uvArr.push((u + 1) / 2, v);
    }
  }
  const ring = segU + 1;
  for (let iv = 0; iv < segV; iv++) for (let iu = 0; iu < segU; iu++) {
    const a = iv * ring + iu, b = a + ring;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}

function makeFlowerGeo() {
  const parts = [];
  const tintChoice = rng();
  const tint = tintChoice < 0.22 ? [1.05, 0.72, 0.84] : tintChoice < 0.5 ? [1.02, 0.88, 0.93] : [0.98, 0.97, 1.0];
  for (let k = 0; k < 5; k++) {
    const p = basePetalGeo.clone();
    const roll = (k / 5) * Math.PI * 2 + rand(-0.18, 0.18);
    const tilt = rand(0.15, 0.5);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, 0, roll, 'ZXY'));
    const s = rand(0.85, 1.18);
    p.applyMatrix4(stdMatrix(new THREE.Vector3(0, 0, 0), q, new THREE.Vector3(s, s * rand(0.92, 1.1), s)));
    tintGeo(p, tint);
    parts.push(p);
  }
  const centre = new THREE.SphereGeometry(0.0115, 6, 4);
  { // uv -> petal texture base (near-white) so the texture does not stain the centre
    const uv = centre.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 0.06);
  }
  setColors(centre, (v) => { const t = clamp01(0.5 + v.z * 22); return [lerp(1.0, 1.0, t), lerp(0.90, 0.82, t), lerp(0.55, 0.40, t)]; });
  parts.push(centre);
  const pistil = new THREE.ConeGeometry(0.0038, 0.02, 6);
  { const uv = pistil.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 0.06); }
  setColors(pistil, () => [0.95, 0.45, 0.62]);
  pistil.applyMatrix4(stdMatrix(new THREE.Vector3(0, 0, 0.008), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), 1));
  parts.push(pistil);
  return mergeGeometries(parts.map((g) => prepGeo(g)), false);
}

function randomDir() {
  const z = rand(-1, 1), a = rand(Math.PI * 2), r = Math.sqrt(1 - z * z);
  return new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), z);
}

/* ================= scene ================= */
const scene = new THREE.Scene();
scene.name = 'Sakura_Mistico';
const SakuraRoot = new THREE.Group(); SakuraRoot.name = 'SakuraRoot'; scene.add(SakuraRoot);

const animatedBranches = [];  // {name, depth, phase, q0, world}
const animatedClusters = [];
const animatedGrass = [];
const clusterRecords = [];    // {node, world}
let branchCounter = 0, clusterCounter = 0;

/* ---- ground height field (shared by disc, litter, rocks, lantern, landings) ---- */
const GROUND_R = 5.6;
function groundHeight(x, z) {
  const r = Math.hypot(x, z);
  let y = 0.17 * Math.cos(clamp01(r / GROUND_R) * Math.PI * 0.5);
  const und = (0.05 * Math.sin(x * 1.25 + 1.7) * Math.sin(z * 1.05 + 0.6) + 0.03 * Math.sin(x * 2.6) * Math.cos(z * 2.2)) * sstep(0.5, 2.2, r);
  y += und;
  y -= 0.38 * Math.pow(sstep(4.5, GROUND_R, r), 2);
  return y;
}
{
  const rings = 16, sectors = 48, posArr = [], colArr = [], uvArr = [], idx = [];
  for (let i = 0; i <= rings; i++) {
    const rr = GROUND_R * Math.pow(i / rings, 0.82);
    for (let j = 0; j <= sectors; j++) {
      const a = (j / sectors) * Math.PI * 2;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      posArr.push(x, groundHeight(x, z), z);
      const patch = fbm2(x * 0.45 + 9, z * 0.45 + 4, 4);
      const mossM = sstep(0.38, 0.62, patch);
      let c = [lerp(0.55, 0.38, mossM), lerp(0.44, 0.52, mossM), lerp(0.30, 0.24, mossM)];
      const rim = 1 - 0.45 * sstep(3.6, GROUND_R, rr);
      const speck = 0.9 + 0.2 * hash2i(Math.round(x * 19), Math.round(z * 19));
      colArr.push(c[0] * rim * speck, c[1] * rim * speck, c[2] * rim * speck);
      uvArr.push(x / 2.6, z / 2.6);
    }
  }
  const ring = sectors + 1;
  for (let i = 0; i < rings; i++) for (let j = 0; j < sectors; j++) {
    const a = i * ring + j, b = a + ring;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  const ground = new THREE.Mesh(g, matGround); ground.name = 'MysticGround'; SakuraRoot.add(ground);
}

/* ---- petal litter carpet (static, denser under the canopy, thinning outward) ---- */
{
  const parts = [];
  const e = new THREE.Euler();
  for (let i = 0; i < 260; i++) {
    const near = rng() < 0.72;
    const rr = near ? 3.1 * Math.sqrt(rng()) : 1.2 + rand(3.6);
    const a = rand(Math.PI * 2);
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    const p = fallPetalGeo.clone();
    e.set(-Math.PI / 2 + rand(-0.25, 0.25), rand(Math.PI * 2), rand(-0.15, 0.15), 'YXZ');
    const q = new THREE.Quaternion().setFromEuler(e);
    p.applyMatrix4(stdMatrix(new THREE.Vector3(x, groundHeight(x, z) + 0.018 + rand(0.012), z), q, rand(0.75, 1.25)));
    const fade = lerp(1.0, 0.82, rng() * 0.5);
    tintGeo(p, [fade, fade * rand(0.88, 1.0), fade * rand(0.9, 1.0)]);
    parts.push(p);
  }
  const litter = new THREE.Mesh(mergeGeometries(parts.map((g) => prepGeo(g)), false), matPetal);
  litter.name = 'PetalLitter'; SakuraRoot.add(litter);
}

/* ---- rocks ---- */
function makeRock(name, x, z, r, seed) {
  const g = new THREE.IcosahedronGeometry(r, 1);
  const pos = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const key = `${Math.round(v.x * 997)}_${Math.round(v.y * 997)}_${Math.round(v.z * 997)}`;
    const h = hash2i(parseInt(key.split('_')[0]) + seed * 131, parseInt(key.split('_')[1]) + parseInt(key.split('_')[2]) * 7);
    const d = 0.78 + h * 0.45;
    pos.setXYZ(i, v.x * d * rand(0.96, 1.04), v.y * d * 0.62, v.z * d);
  }
  g.computeVertexNormals();
  setColors(g, (p) => {
    const t = 0.42 + 0.3 * fbm2(p.x * 2 + seed, p.z * 2, 3);
    const moss = sstep(0.55, 0.8, fbm2(p.x * 1.5 - seed, p.y * 2 + p.z, 3)) * 0.35;
    return [lerp(t, 0.35, moss), lerp(t * 0.98, 0.48, moss), lerp(t * 0.94, 0.26, moss)];
  });
  const m = new THREE.Mesh(g, matStone); m.name = name;
  m.position.set(x, groundHeight(x, z) + r * 0.22, z);
  m.rotation.y = rand(Math.PI * 2);
  SakuraRoot.add(m);
}
makeRock('Rock_0', -1.7, 0.9, 0.34, 3); makeRock('Rock_1', 2.9, -1.4, 0.46, 7);
makeRock('Rock_2', -2.6, -2.0, 0.28, 11); makeRock('Rock_3', 1.1, 2.8, 0.22, 17);
makeRock('Rock_4', -3.4, 1.8, 0.52, 23);

/* ---- grass tufts ---- */
function makeBladeGeo() {
  const segU = 1, segV = 3, posArr = [], colArr = [], uvArr = [], idx = [];
  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV, wdt = 0.016 * (1 - v * 0.85);
    for (let iu = 0; iu <= segU; iu++) {
      const u = -1 + (2 * iu) / segU;
      posArr.push(u * wdt, v * 0.34, v * v * 0.13);
      const c = [lerp(0.20, 0.48, v), lerp(0.32, 0.58, v), lerp(0.12, 0.24, v)];
      colArr.push(c[0], c[1], c[2]); uvArr.push((u + 1) / 2, v);
    }
  }
  const ring = segU + 1;
  for (let iv = 0; iv < segV; iv++) for (let iu = 0; iu < segU; iu++) {
    const a = iv * ring + iu, b = a + ring; idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const bladeGeo = makeBladeGeo();
for (let i = 0; i < 9; i++) {
  const grp = new THREE.Group(); grp.name = `GrassTuft_${i}`;
  const a = rand(Math.PI * 2), rr = rand(0.75, 3.9);
  const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
  grp.position.set(x, groundHeight(x, z) - 0.01, z);
  grp.rotation.y = rand(Math.PI * 2);
  const parts = [];
  for (let b = 0; b < 13; b++) {
    const blade = bladeGeo.clone();
    blade.applyMatrix4(stdMatrix(
      new THREE.Vector3(rand(-0.05, 0.05), 0, rand(-0.05, 0.05)),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(-0.35, 0.35), rand(Math.PI * 2), rand(-0.35, 0.35))),
      rand(0.7, 1.35)));
    parts.push(blade);
  }
  const mesh = new THREE.Mesh(mergeGeometries(parts.map((g) => prepGeo(g)), false), matLeaf);
  mesh.name = `GrassTuft_${i}_Blades`; grp.add(mesh); SakuraRoot.add(grp);
  animatedGrass.push({ name: grp.name, node: grp, q0: grp.quaternion.clone(), phase: rand(Math.PI * 2) });
}

/* ---- stone lantern (toro) ---- */
let lanternGlowNode = null;
{
  const grp = new THREE.Group(); grp.name = 'StoneLantern';
  const lx = 2.05, lz = 1.45;
  grp.position.set(lx, groundHeight(lx, lz), lz); grp.rotation.y = -0.55;
  const stoneParts = [];
  const stoneCol = (base) => (v) => {
    const t = base * (0.85 + 0.3 * fbm2(v.x * 6 + v.y * 4, v.z * 6, 2));
    const moss = sstep(0.6, 0.82, fbm2(v.x * 3 - 5, v.z * 3 + v.y * 2, 3)) * 0.3;
    return [lerp(t, 0.34, moss), lerp(t * 0.99, 0.46, moss), lerp(t * 0.95, 0.25, moss)];
  };
  const addPart = (geo, mat4, shade) => { const g = prepGeo(geo, stoneCol(shade)); g.applyMatrix4(mat4); stoneParts.push(g); };
  const M = (x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => stdMatrix(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), s);
  addPart(new THREE.BoxGeometry(0.54, 0.16, 0.54), M(0, 0.08, 0), 0.52);
  addPart(new THREE.CylinderGeometry(0.09, 0.13, 0.58, 10), M(0, 0.45, 0), 0.56);
  addPart(new THREE.BoxGeometry(0.46, 0.09, 0.46), M(0, 0.78, 0), 0.54);
  for (const [px, pz] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]])
    addPart(new THREE.BoxGeometry(0.07, 0.3, 0.07), M(px, 0.98, pz), 0.5);
  addPart(new THREE.BoxGeometry(0.4, 0.06, 0.4), M(0, 0.845, 0), 0.52);
  addPart(new THREE.BoxGeometry(0.4, 0.06, 0.4), M(0, 1.16, 0), 0.52);
  addPart(new THREE.ConeGeometry(0.52, 0.24, 4), M(0, 1.31, 0, 0, Math.PI / 4, 0), 0.48);
  addPart(new THREE.CylinderGeometry(0.035, 0.05, 0.09, 8), M(0, 1.47, 0), 0.5);
  addPart(new THREE.SphereGeometry(0.065, 8, 6), M(0, 1.57, 0), 0.55);
  const stone = new THREE.Mesh(mergeGeometries(stoneParts, false), matStone);
  stone.name = 'Lantern_Stone'; grp.add(stone);
  const glow = new THREE.Mesh(prepGeo(new THREE.BoxGeometry(0.21, 0.2, 0.21)), matLanternGlow);
  glow.name = 'LanternGlow'; glow.position.set(0, 1.0, 0); grp.add(glow);
  lanternGlowNode = glow;
  SakuraRoot.add(grp);
}

/* ================= tree: recursive branches ================= */
function buildCluster(twigGrp, originLocal, twigDirLocal) {
  const id = clusterCounter++;
  const grp = new THREE.Group();
  grp.name = `Cluster_${id}`;
  grp.position.copy(originLocal);
  twigGrp.add(grp);

  const flowerParts = [], leafParts = [];
  const centreOff = twigDirLocal.clone().multiplyScalar(0.16);
  // shadowed inner blossom puffs (dense volume under the open flowers)
  for (let k = 0; k < 3; k++) {
    const puff = new THREE.SphereGeometry(1, 7, 5);
    { const uv = puff.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 0.06); }
    setColors(puff, (v) => {
      const top = clamp01(0.5 + v.y * 0.6);
      return [lerp(0.52, 0.85, top) * rand(0.92, 1.05), lerp(0.26, 0.52, top), lerp(0.38, 0.66, top)];
    });
    const d = randomDir();
    const p = centreOff.clone().add(d.multiplyScalar(rand(0.05, 0.2)));
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(3), rand(3), rand(3)));
    puff.applyMatrix4(stdMatrix(p, q, new THREE.Vector3(rand(0.24, 0.34), rand(0.16, 0.24), rand(0.24, 0.34))));
    flowerParts.push(puff);
  }
  const nFlowers = 13;
  for (let k = 0; k < nFlowers; k++) {
    const d = randomDir().multiplyScalar(0.65).add(twigDirLocal.clone().multiplyScalar(0.95)).add(UP.clone().multiplyScalar(0.3)).normalize();
    const pos = centreOff.clone().add(d.clone().multiplyScalar(0.42 * (0.35 + 0.65 * Math.pow(rng(), 0.6))));
    pos.y *= 0.85;
    const qAlign = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d);
    const q = qAlign.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rand(Math.PI * 2)));
    const f = makeFlowerGeo();
    f.applyMatrix4(stdMatrix(pos, q, rand(0.9, 1.45)));
    flowerParts.push(f);
  }
  for (let k = 0; k < 8; k++) {
    const d = randomDir().multiplyScalar(0.8).add(twigDirLocal.clone().multiplyScalar(0.7)).normalize();
    const pos = centreOff.clone().add(d.clone().multiplyScalar(rand(0.1, 0.32)));
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
    const leaf = makeLeafGeo(rand(0.11, 0.18), rand(0.3, 0.4));
    leaf.applyMatrix4(stdMatrix(pos, q, 1));
    leafParts.push(leaf);
  }
  const flowers = new THREE.Mesh(mergeGeometries(flowerParts.map((g) => prepGeo(g)), false), matPetal);
  flowers.name = `Cluster_${id}_Flowers`; grp.add(flowers);
  const leaves = new THREE.Mesh(mergeGeometries(leafParts.map((g) => prepGeo(g)), false), matLeaf);
  leaves.name = `Cluster_${id}_Leaves`; grp.add(leaves);
  animatedClusters.push({ name: grp.name, node: grp, q0: grp.quaternion.clone(), phase: rand(Math.PI * 2) });
  clusterRecords.push({ node: grp, world: new THREE.Vector3(), twigDir: twigDirLocal.clone() });
}

function buildBranch(parentGrp, originLocal, dirLocal, length, r0, r1, depth, opts) {
  const id = branchCounter++;
  const name = depth === 3 ? `Twig_${id}` : `Branch_${id}`;
  const grp = new THREE.Group(); grp.name = name;
  grp.position.copy(originLocal);
  parentGrp.add(grp);

  const nSeg = depth === 1 ? 12 : depth === 2 ? 10 : 8;
  const pts = branchCurve(dirLocal, length, nSeg, opts);
  const radial = depth === 1 ? 12 : depth === 2 ? 9 : 7;
  const uvRep = Math.max(1, r0 * 2 * Math.PI / 0.8);
  const burlT = rand(0.2, 0.8), burlTh = rand(Math.PI * 2);
  const tube = makeTube(pts, {
    radial, uvRepeatU: uvRep,
    radiusFn: (t, th) => {
      let r = lerp(r0, r1, Math.pow(t, 1.25));
      r *= 1 + 0.07 * Math.sin(th * 7 + t * 18 + id) + 0.04 * Math.sin(th * 13 - t * 26);
      const ad = Math.atan2(Math.sin(th - burlTh), Math.cos(th - burlTh));
      r *= 1 + 0.16 * Math.exp(-(Math.pow(t - burlT, 2) / 0.006 + (ad * ad) / 0.5));
      if (t < 0.06) r *= 1 + (0.06 - t) * 3.0; // root flare at the joint
      return r;
    },
    colorFn: barkColorFn(id * 1.7, depth === 1 ? 0.7 : 0.45),
  });
  const wood = new THREE.Mesh(tube, matBark); wood.name = `${name}_Wood`; grp.add(wood);
  animatedBranches.push({ name, depth, node: grp, q0: grp.quaternion.clone(), phase: rand(Math.PI * 2), world: new THREE.Vector3() });

  if (depth < 3) {
    const nChild = depth === 1 ? (rng() < 0.5 ? 2 : 3) : (rng() < 0.5 ? 2 : 3);
    const childTs = nChild === 2 ? [0.55, 0.97] : [0.42, 0.7, 0.97];
    const childLen = depth === 1 ? rand(1.15, 1.55) : rand(0.68, 0.95);
    const childR0 = depth === 1 ? rand(0.06, 0.08) : rand(0.026, 0.034);
    const childR1 = depth === 1 ? rand(0.02, 0.028) : rand(0.008, 0.013);
    for (const ct of childTs) {
      const baseDir = dirAt(pts, ct);
      let axis = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).cross(baseDir);
      if (axis.lengthSq() < 1e-4) axis.set(1, 0, 0); else axis.normalize();
      const nd = baseDir.clone().applyAxisAngle(axis, rand(0.5, 0.9));
      if (nd.y < -0.22) nd.lerp(UP, 0.5).normalize();
      buildBranch(grp, pointAt(pts, ct), nd, childLen * rand(0.85, 1.15), childR0, childR1, depth + 1,
        depth === 1 ? { sag: 0.15, curl: 0.65, wiggle: 0.055 } : { sag: 0.04, curl: 0.8, wiggle: 0.06 });
    }
  } else {
    const tipT = 0.82, tip = pointAt(pts, tipT);
    const tipDir = dirAt(pts, tipT);
    const marker = new THREE.Object3D(); marker.name = `TipMarker_${id}`;
    marker.position.copy(pointAt(pts, 1)); grp.add(marker);
    buildCluster(grp, tip, tipDir);
  }
  return grp;
}

/* trunk + roots */
const trunkGrp = new THREE.Group(); trunkGrp.name = 'Trunk'; SakuraRoot.add(trunkGrp);
const trunkPts = branchCurve(new THREE.Vector3(0.10, 1, 0.05).normalize(), 2.55, 26, { sag: 0.02, curl: 0.12, wiggle: 0.035 });
{
  const tube = makeTube(trunkPts, {
    radial: 18, uvRepeatU: 4.4,
    radiusFn: (t, th) => {
      let r = lerp(0.30, 0.185, Math.pow(t, 0.8));
      r *= 1 + 0.55 * Math.exp(-t * 7.5);                                    // root flare
      r *= 1 + 0.10 * Math.sin(th * 7 + t * 24) + 0.05 * Math.sin(th * 15 - t * 34);
      const ad1 = Math.atan2(Math.sin(th - 1.2), Math.cos(th - 1.2));
      r *= 1 + 0.20 * Math.exp(-(Math.pow(t - 0.30, 2) / 0.005 + (ad1 * ad1) / 0.45)); // burls
      const ad2 = Math.atan2(Math.sin(th - 4.4), Math.cos(th - 4.4));
      r *= 1 + 0.15 * Math.exp(-(Math.pow(t - 0.55, 2) / 0.005 + (ad2 * ad2) / 0.45));
      return r;
    },
    colorFn: barkColorFn(4.2, 0.95),
  });
  const wood = new THREE.Mesh(tube, matBark); wood.name = 'Trunk_Wood'; trunkGrp.add(wood);
  animatedBranches.push({ name: 'Trunk', depth: 0, node: trunkGrp, q0: trunkGrp.quaternion.clone(), phase: 0.7, world: new THREE.Vector3(0, 1, 0) });
  for (let i = 0; i < 5; i++) {
    const az = (i / 5) * Math.PI * 2 + rand(-0.4, 0.4);
    const dir = new THREE.Vector3(Math.cos(az) * 0.92, -0.38, Math.sin(az) * 0.92).normalize();
    const rpts = branchCurve(dir, rand(0.75, 1.05), 8, { sag: 0, curl: -0.4, wiggle: 0.08 });
    const rootTube = makeTube(rpts, {
      radial: 9, uvRepeatU: 2,
      radiusFn: (t, th) => lerp(0.17, 0.03, t) * (1 + 0.08 * Math.sin(th * 6 + t * 14)),
      colorFn: barkColorFn(i * 2.3, 1.0),
    });
    const root = new THREE.Mesh(rootTube, matBark); root.name = `Root_${i}`;
    root.position.set(0, 0.38, 0); trunkGrp.add(root);
  }
}
/* primary limbs */
{
  const limbTs = [0.56, 0.66, 0.75, 0.83, 0.90, 0.96, 1.0];
  limbTs.forEach((lt, i) => {
    const az = i * 2.399 + rand(-0.35, 0.35);
    const el = lerp(0.42, 1.02, i / (limbTs.length - 1)) + rand(-0.08, 0.08);
    const dir = new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
    const len = lerp(2.45, 1.75, i / (limbTs.length - 1)) * rand(0.9, 1.08);
    buildBranch(trunkGrp, pointAt(trunkPts, lt), dir, len, rand(0.145, 0.17), rand(0.04, 0.052), 1,
      { sag: 0.38, curl: 0.5, wiggle: 0.05 });
  });
}

/* ================= falling petals + fireflies ================= */
scene.updateMatrixWorld(true);
for (const b of animatedBranches) b.node.getWorldPosition(b.world);
for (const c of animatedClusters) { c.world = new THREE.Vector3(); c.node.getWorldPosition(c.world); }
const clusterWorlds = clusterRecords.map((c) => c.world);

const PETAL_COUNT = 56, FIREFLY_COUNT = 30;
const WIND_DIR = new THREE.Vector3(1, 0, 0.34).normalize();
const petalParams = [];
for (let i = 0; i < PETAL_COUNT; i++) {
  const cw = clusterWorlds[Math.floor(rng() * clusterWorlds.length)];
  const spawn = cw.clone().add(new THREE.Vector3(rand(-0.3, 0.3), rand(-0.15, 0.25), rand(-0.3, 0.3)));
  spawn.y = Math.max(spawn.y, 1.7);
  const p = {
    spawn,
    fallRatio: rand(0.55, 0.78),
    cyclePick: Math.floor(rng() * 3),
    offsetFrac: rng(),
    driftDist: rand(0.5, 1.35),
    swayAmp1: rand(0.10, 0.26), swayAmp2: rand(0.04, 0.12),
    f1: rand(0.9, 1.9), f2: rand(1.7, 2.8), ph1: rand(Math.PI * 2), ph2: rand(Math.PI * 2),
    bobAmp: rand(0.03, 0.09), fBob: rand(1.4, 2.4), phBob: rand(Math.PI * 2),
    yawTurns: rand(0.8, 2.6) * (rng() < 0.5 ? -1 : 1),
    rockAmp: rand(0.7, 1.3), rockPh: rand(Math.PI * 2),
    scaleBase: rand(0.85, 1.3),
    landQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2 + rand(-0.3, 0.3), rand(Math.PI * 2), rand(-0.2, 0.2), 'YXZ')),
  };
  let land = spawn.clone().add(WIND_DIR.clone().multiplyScalar(p.driftDist));
  const lr = Math.hypot(land.x, land.z);
  if (lr > 4.9) { land.x *= 4.9 / lr; land.z *= 4.9 / lr; }
  p.driftVec = new THREE.Vector3(land.x - spawn.x, 0, land.z - spawn.z);
  p.landY = groundHeight(land.x, land.z) + 0.025;
  p.landPos = new THREE.Vector3(land.x, p.landY, land.z);
  petalParams.push(p);
  const mesh = new THREE.Mesh(fallPetalGeo, matPetal);
  mesh.name = `PetalFall_${i}`;
  mesh.position.copy(p.spawn); mesh.scale.setScalar(0.001);
  SakuraRoot.add(mesh);
}

const fireflyParams = [];
for (let i = 0; i < FIREFLY_COUNT; i++) {
  const a = rand(Math.PI * 2), rr = rand(1.1, 4.3);
  const home = new THREE.Vector3(Math.cos(a) * rr, rand(0.4, 3.3), Math.sin(a) * rr);
  const f = {
    home,
    ax1: rand(0.25, 0.7), ax2: rand(0.08, 0.3), ay1: rand(0.12, 0.4), ay2: rand(0.05, 0.18), az1: rand(0.25, 0.7), az2: rand(0.08, 0.3),
    rx1: rand(0.05, 0.12), rx2: rand(0.12, 0.25), ry1: rand(0.07, 0.16), ry2: rand(0.14, 0.3), rz1: rand(0.05, 0.12), rz2: rand(0.12, 0.25),
    p1: rand(Math.PI * 2), p2: rand(Math.PI * 2), p3: rand(Math.PI * 2), p4: rand(Math.PI * 2), p5: rand(Math.PI * 2), p6: rand(Math.PI * 2),
    blinkRate: rand(0.16, 0.34), blinkPh: rand(Math.PI * 2), blinkPh2: rand(Math.PI * 2), blinkSharp: rand(3.2, 5.5),
  };
  fireflyParams.push(f);
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.023, 8, 6), matFirefly);
  mesh.name = `Firefly_${i}`;
  mesh.position.copy(home);
  SakuraRoot.add(mesh);
}
animatedGrass.forEach((g) => g.node.getWorldPosition(g.worldPos = new THREE.Vector3()));

/* ================= animation ================= */
const clampv = (v) => Math.max(0, Math.min(1, v));
function gustAt(t, D) {
  const w = (2 * Math.PI * t) / D;
  return clampv(0.5 + 0.30 * Math.sin(3 * w + 1.3) + 0.14 * Math.sin(7 * w + 0.5) + 0.06 * Math.sin(13 * w + 2.1));
}
function gustEnvelope(t, D) { return 0.25 + 0.75 * (0.5 - 0.5 * Math.cos((2 * Math.PI * t) / D)); }

function track(name, path, D, fps, fn) {
  const n = Math.max(1, Math.round(D * fps));
  const times = [], vals = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / fps);
    times.push(+Math.min(t, D).toFixed(4));
    const v = fn(Math.min(t, D));
    if (Array.isArray(v)) vals.push(v[0], v[1], v[2], v[3] !== undefined ? v[3] : 0);
    else vals.push(v.x, v.y, v.z, v.w);
  }
  const isQuat = path.endsWith('.quaternion');
  const out = isQuat ? vals : vals.filter((_, i) => true);
  // VectorKeyframeTrack consumes 3 components; rebuild correctly below when needed.
  if (!isQuat) {
    const v3 = [];
    for (let i = 0; i <= n; i++) { const v = fn(Math.min(i / fps, D)); v3.push(v.x ?? v[0], v.y ?? v[1], v.z ?? v[2]); }
    return new THREE.VectorKeyframeTrack(path, times, v3);
  }
  return new THREE.QuaternionKeyframeTrack(path, times, out);
}

function swayQuat(rec, D, ampScale, mode) {
  const ampByDepth = { 0: 0.005, 1: 0.010, 2: 0.017, 3: 0.024 };
  return (t) => {
    const w = (2 * Math.PI * t) / D;
    const wp = rec.world || { x: 0, z: 0 };
    const travel = wp.x * 0.55 - wp.z * 0.35;
    const gEnv = mode === 'gust' ? gustEnvelope(t, D) : 0.45 + 0.75 * gustAt(t, D);
    const amp = (ampByDepth[rec.depth] ?? 0.02) * ampScale * gEnv;
    const ax = amp * (0.55 * Math.sin(3 * w - travel + rec.phase) + 0.45 * Math.sin(7 * w + rec.phase * 1.7));
    const az = amp * 0.85 * (0.5 * Math.sin(3 * w - travel * 0.7 + rec.phase + 2.0) + 0.5 * Math.sin(5 * w - rec.phase));
    const ay = amp * 0.3 * Math.sin(2 * w + travel + rec.phase * 0.6);
    const dq = new THREE.Quaternion().setFromEuler(new THREE.Euler(ax, ay, az));
    return rec.q0.clone().multiply(dq);
  };
}
function clusterQuat(rec, D, ampScale, mode) {
  return (t) => {
    const w = (2 * Math.PI * t) / D;
    const wp = rec.world || { x: 0, z: 0 };
    const travel = wp.x * 0.55 - wp.z * 0.35;
    const gEnv = mode === 'gust' ? gustEnvelope(t, D) : 0.45 + 0.75 * gustAt(t, D);
    const amp = 0.05 * ampScale * gEnv;
    const ax = amp * Math.sin(3 * w - travel + rec.phase) + 0.022 * ampScale * gEnv * Math.sin(11 * w + rec.phase * 3);
    const az = amp * 0.8 * Math.sin(5 * w - travel * 0.6 + rec.phase + 1.4) + 0.018 * ampScale * gEnv * Math.sin(13 * w - rec.phase * 2);
    const ay = amp * 0.35 * Math.sin(2 * w + travel);
    const dq = new THREE.Quaternion().setFromEuler(new THREE.Euler(ax, ay, az));
    return rec.q0.clone().multiply(dq);
  };
}
function grassQuat(rec, D, ampScale, mode) {
  return (t) => {
    const w = (2 * Math.PI * t) / D;
    const wp = rec.worldPos || { x: 0, z: 0 };
    const travel = wp.x * 0.55 - wp.z * 0.35;
    const gEnv = mode === 'gust' ? gustEnvelope(t, D) : 0.45 + 0.75 * gustAt(t, D);
    const ax = 0.055 * ampScale * gEnv * Math.sin(3 * w - travel + rec.phase);
    const az = 0.085 * ampScale * gEnv * Math.sin(5 * w - travel * 0.6 + rec.phase + 1.1);
    return rec.q0.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(ax, 0, az)));
  };
}
function lanternScale(D, mode) {
  return (t) => {
    const w = (2 * Math.PI * t) / D;
    let s;
    if (mode === 'dusk') s = 1 + 0.12 * Math.sin(2 * w + 0.8) + 0.035 * Math.sin(17 * w) + 0.02 * Math.sin(29 * w + 2);
    else if (mode === 'gust') s = 1 + 0.07 * Math.sin(13 * w) + 0.06 * gustEnvelope(t, D) * Math.sin(23 * w + 1);
    else s = 1 + 0.045 * Math.sin(13 * w + 1) + 0.03 * Math.sin(23 * w + 2);
    return new THREE.Vector3(s, s, s);
  };
}

function cycleChoices(D) {
  if (D === 24) return [6, 8, 12];
  if (D === 8) return [4, 8];
  return [4, 8, 16];
}
function petalTrajectory(p, D, mode) {
  const choices = cycleChoices(D);
  const C = choices[p.cyclePick % choices.length];
  const fallT = C * p.fallRatio;
  const shrinkT = 0.3;
  const restT = Math.max(0.4, C - fallT - shrinkT);
  const off = p.offsetFrac * C;
  const gustAmp = mode === 'gust' ? 0.55 : mode === 'dusk' ? 0.07 : 0.20;
  const land = p.landPos;
  return (t) => {
    const u = (((t + off) % C) + C) % C;
    const out = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), scale: 1 };
    if (u < fallT) {
      const s = u / fallT;
      const fp = 0.35 * s + 0.65 * (1 - Math.exp(-3 * s)) / (1 - Math.exp(-3));
      const env = Math.pow(Math.sin(Math.PI * Math.min(s * 1.08, 1)), 0.7);
      const gust = gustAt(t, D) - 0.5;
      const swayX = (p.swayAmp1 * Math.sin(2 * Math.PI * p.f1 * u + p.ph1) + p.swayAmp2 * Math.sin(2 * Math.PI * p.f2 * u + p.ph2)) * env;
      const swayZ = (p.swayAmp1 * 0.8 * Math.sin(2 * Math.PI * p.f2 * u + p.ph2 + 1.3) + p.swayAmp2 * Math.sin(2 * Math.PI * p.f1 * u + p.ph1 + 0.7)) * env;
      out.pos.set(
        p.spawn.x + p.driftVec.x * (u / fallT) + swayX + WIND_DIR.x * gustAmp * gust * Math.sin(Math.PI * s),
        lerp(p.spawn.y, land.y, fp) + p.bobAmp * Math.sin(2 * Math.PI * p.fBob * u + p.phBob) * Math.sin(Math.PI * s),
        p.spawn.z + p.driftVec.z * (u / fallT) + swayZ + WIND_DIR.z * gustAmp * gust * Math.sin(Math.PI * s));
      const yaw = (p.yawTurns * Math.PI * 2 * u) / fallT;
      const e = new THREE.Euler(
        p.rockAmp * Math.sin(2 * Math.PI * p.f1 * u + p.rockPh) + 0.5 * Math.sin(2 * Math.PI * p.fBob * u + p.phBob),
        yaw,
        0.9 * Math.sin(2 * Math.PI * p.f2 * u + p.ph2 + 1.0), 'YXZ');
      out.quat.setFromEuler(e);
      const blend = sstep(0.80, 1.0, s);
      if (blend > 0) out.quat.slerp(p.landQuat, blend);
      out.scale = p.scaleBase * Math.max(0.001, sstep(0, 0.12, u));
    } else if (u < fallT + restT) {
      out.pos.copy(land); out.quat.copy(p.landQuat); out.scale = p.scaleBase;
    } else {
      const w = clamp01((u - fallT - restT) / shrinkT);
      out.pos.copy(land); out.quat.copy(p.landQuat);
      out.scale = p.scaleBase * Math.max(0.001, 1 - w * w);
    }
    return out;
  };
}
function addPetalTracks(tracks, D, mode, fps) {
  petalParams.forEach((p, i) => {
    const fn = petalTrajectory(p, D, mode);
    const name = `PetalFall_${i}`;
    const n = Math.round(D * fps);
    const times = [], pp = [], qq = [], ss = [];
    for (let k = 0; k <= n; k++) {
      const t = Math.min(k / fps, D);
      times.push(+t.toFixed(4));
      const o = fn(t);
      pp.push(o.pos.x, o.pos.y, o.pos.z);
      qq.push(o.quat.x, o.quat.y, o.quat.z, o.quat.w);
      ss.push(o.scale, o.scale, o.scale);
    }
    tracks.push(new THREE.VectorKeyframeTrack(`${name}.position`, times, pp));
    tracks.push(new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, qq));
    tracks.push(new THREE.VectorKeyframeTrack(`${name}.scale`, times, ss));
  });
}
function fireflyTrajectories(f, D, mode) {
  const cyc = (rate) => Math.max(1, Math.round(rate * D));
  const mb = cyc(f.blinkRate);
  return (t) => {
    const w = (2 * Math.PI * t) / D;
    const gust = gustAt(t, D) - 0.5;
    const drift = mode === 'gust' ? 0.35 : mode === 'dusk' ? 0.05 : 0.16;
    const pos = new THREE.Vector3(
      f.home.x + f.ax1 * Math.sin(cyc(f.rx1) * w + f.p1) + f.ax2 * Math.sin(cyc(f.rx2) * w + f.p2) + WIND_DIR.x * drift * gust,
      f.home.y + f.ay1 * Math.sin(cyc(f.ry1) * w + f.p3) + f.ay2 * Math.sin(cyc(f.ry2) * w + f.p4),
      f.home.z + f.az1 * Math.sin(cyc(f.rz1) * w + f.p5) + f.az2 * Math.sin(cyc(f.rz2) * w + f.p6) + WIND_DIR.z * drift * gust);
    const b1 = Math.pow(0.5 + 0.5 * Math.sin(mb * w + f.blinkPh), f.blinkSharp);
    const b2 = Math.pow(0.5 + 0.5 * Math.sin((mb + 2) * w + f.blinkPh2), 8);
    const b = clamp01(b1 * 0.85 + b2 * 0.5);
    const s = mode === 'dusk' ? 0.06 + 1.1 * b : 0.10 + 0.95 * b;
    return { pos, scale: s };
  };
}
function addFireflyTracks(tracks, D, mode) {
  fireflyParams.forEach((f, i) => {
    const name = `Firefly_${i}`;
    const fn = fireflyTrajectories(f, D, mode);
    tracks.push(track(name, `${name}.position`, D, 10, (t) => fn(t).pos));
    tracks.push(track(name, `${name}.scale`, D, 20, (t) => { const s = fn(t).scale; return new THREE.Vector3(s, s, s); }));
  });
}
function addWindTracks(tracks, D, mode, branchAmp, clusterAmp, fpsBranch) {
  for (const b of animatedBranches)
    tracks.push(track(b.name, `${b.name}.quaternion`, D, fpsBranch, swayQuat(b, D, branchAmp, mode)));
  for (const c of animatedClusters)
    tracks.push(track(c.name, `${c.name}.quaternion`, D, fpsBranch, clusterQuat(c, D, clusterAmp, mode)));
  for (const g of animatedGrass)
    tracks.push(track(g.name, `${g.name}.quaternion`, D, fpsBranch, grassQuat(g, D, branchAmp, mode)));
  tracks.push(track('LanternGlow', 'LanternGlow.scale', D, 20, lanternScale(D, mode)));
}

function buildWindClip() {
  const D = 24, tracks = [];
  addWindTracks(tracks, D, 'wind', 1.0, 1.0, 10);
  addPetalTracks(tracks, D, 'wind', 20);
  addFireflyTracks(tracks, D, 'wind');
  return new THREE.AnimationClip('sakura_wind_idle', D, tracks);
}
function buildGustClip() {
  const D = 8, tracks = [];
  addWindTracks(tracks, D, 'gust', 2.7, 2.4, 16);
  addPetalTracks(tracks, D, 'gust', 20);
  addFireflyTracks(tracks, D, 'gust');
  return new THREE.AnimationClip('spring_gust', D, tracks);
}
function buildDuskClip() {
  const D = 16, tracks = [];
  addWindTracks(tracks, D, 'dusk', 0.45, 0.5, 10);
  addPetalTracks(tracks, D, 'dusk', 20);
  addFireflyTracks(tracks, D, 'dusk');
  return new THREE.AnimationClip('fireflies_dusk', D, tracks);
}
function buildSpinClip() {
  const D = 10, tracks = [];
  tracks.push(track('SakuraRoot', 'SakuraRoot.quaternion', D, 10, (t) => new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (2 * Math.PI * t) / D, 0))));
  petalParams.forEach((p, i) => {
    tracks.push(track(`PetalFall_${i}`, `PetalFall_${i}.scale`, D, 2, () => new THREE.Vector3(0.001, 0.001, 0.001)));
  });
  return new THREE.AnimationClip('showcase_spin', D, tracks);
}
const clips = [buildWindClip(), buildGustClip(), buildDuskClip(), buildSpinClip()];

/* ================= GLB export + texture injection ================= */
function injectTextures(glbBuf, entries) {
  const jsonLen = glbBuf.readUInt32LE(12);
  const json = JSON.parse(glbBuf.slice(20, 20 + jsonLen).toString('utf8'));
  const binLen = glbBuf.readUInt32LE(20 + jsonLen); // BIN chunk length field (type follows it)
  let bin = Buffer.from(glbBuf.slice(20 + jsonLen + 8, 20 + jsonLen + 8 + binLen));
  json.images = json.images || []; json.textures = json.textures || []; json.samplers = json.samplers || [];
  json.bufferViews = json.bufferViews || [];
  const samplerIdx = json.samplers.length;
  json.samplers.push({ wrapS: 10497, wrapT: 10497, minFilter: 9987, magFilter: 9729 });
  for (const e of entries) {
    while (bin.length % 4) bin = Buffer.concat([bin, Buffer.from([0])]);
    const bvIdx = json.bufferViews.length;
    json.bufferViews.push({ buffer: 0, byteOffset: bin.length, byteLength: e.png.length });
    bin = Buffer.concat([bin, e.png]);
    const imgIdx = json.images.length;
    json.images.push({ mimeType: 'image/png', bufferView: bvIdx, name: e.texName });
    const texIdx = json.textures.length;
    json.textures.push({ source: imgIdx, sampler: samplerIdx, name: e.texName });
    const mat = (json.materials || []).find((m) => m.name === e.materialName);
    if (!mat) { console.warn(`inject: material ${e.materialName} not found`); continue; }
    if (e.slot === 'normal') mat.normalTexture = { index: texIdx, scale: e.scale ?? 1.0 };
    else { mat.pbrMetallicRoughness = mat.pbrMetallicRoughness || {}; mat.pbrMetallicRoughness.baseColorTexture = { index: texIdx, texCoord: 0 }; }
  }
  while (bin.length % 4) bin = Buffer.concat([bin, Buffer.from([0])]);
  json.buffers[0].byteLength = bin.length;
  let jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
  while (jsonBuf.length % 4) jsonBuf = Buffer.concat([jsonBuf, Buffer.from(' ')]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4);
  const total = 12 + 8 + jsonBuf.length + 8 + bin.length;
  header.writeUInt32LE(total, 8);
  const jHead = Buffer.alloc(8); jHead.writeUInt32LE(jsonBuf.length, 0); jHead.writeUInt32LE(0x4e4f534a, 4);
  const bHead = Buffer.alloc(8); bHead.writeUInt32LE(bin.length, 0); bHead.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, jHead, jsonBuf, bHead, bin]);
}

const triCount = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
let totalTris = 0, totalVerts = 0, meshCount = 0;
scene.traverse((o) => {
  if (o.isMesh) { meshCount++; totalTris += triCount(o.geometry); totalVerts += o.geometry.attributes.position.count; }
});

const exporter = new GLTFExporter();
const rawGlb = await new Promise((resolve, reject) => exporter.parse(scene, resolve, reject, { binary: true, animations: clips }));
const bark = barkTextures(), groundTex = groundTextures();
const glbBuf = injectTextures(Buffer.from(rawGlb), [
  { png: bark.color, materialName: 'Sakura_Bark', slot: 'baseColor', texName: 'BarkColor' },
  { png: bark.normal, materialName: 'Sakura_Bark', slot: 'normal', texName: 'BarkNormal', scale: 0.9 },
  { png: groundTex.color, materialName: 'Sakura_Ground', slot: 'baseColor', texName: 'GroundColor' },
  { png: groundTex.normal, materialName: 'Sakura_Ground', slot: 'normal', texName: 'GroundNormal', scale: 0.5 },
  { png: petalTexture(), materialName: 'Sakura_Petal', slot: 'baseColor', texName: 'PetalColor' },
]);
const glbPath = join(modelsDir, 'Sakura_Mistico.glb');
writeFileSync(glbPath, glbBuf);

const jsonLen = glbBuf.readUInt32LE(12);
const gltfJson = JSON.parse(glbBuf.slice(20, 20 + jsonLen).toString('utf8'));
console.log('=== SAKURA MISTICO build ===');
console.log(`clusters=${clusterRecords.length} petals=${PETAL_COUNT} fireflies=${FIREFLY_COUNT} branches=${animatedBranches.length}`);
console.log(`TOTAL verts=${totalVerts} tris=${Math.round(totalTris)} meshes=${meshCount}`);
console.log(`GLB: ${glbPath} (${(glbBuf.length / 1024).toFixed(1)} KB)`);
console.log(`nodes=${gltfJson.nodes.length} meshes=${gltfJson.meshes.length} materials=${gltfJson.materials.length} images=${(gltfJson.images || []).length} textures=${(gltfJson.textures || []).length}`);
console.log(`Animations: ${gltfJson.animations.map((a) => `${a.name}(${a.channels.length}ch)`).join(', ')}`);
for (const m of gltfJson.materials) console.log(`material ${m.name}: pbr=${JSON.stringify(m.pbrMetallicRoughness || {})} normal=${m.normalTexture ? m.normalTexture.index : '-'} doubleSide=${m.doubleSided || false}`);
