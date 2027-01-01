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

/* ================= RNG + noise ================= */
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20270202);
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
function fbm2(x, y, oct = 4) {
  let s = 0, a = 0.5, n = 0;
  for (let k = 0; k < oct; k++, a *= 0.55) { s += a * vnoise(x * (1 << k), y * (1 << k)); n += a; }
  return s / n;
}
function fbmTile(u, v, pu, pv, oct = 4) {
  let sum = 0, amp = 0.5, norm = 0, px = pu, py = pv;
  for (let k = 0; k < oct; k++, px *= 2, py *= 2, amp *= 0.55) {
    sum += amp * vnoiseTile(u * px, v * py, px, py); norm += amp;
  }
  return sum / norm;
}

/* ================= PNG textures (injected after export) ================= */
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; }
  return t;
})();
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crc]);
}
function pngEncode(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pngChunk('IHDR', ihdr), pngChunk('IDAT', deflateSync(raw, { level: 9 })), pngChunk('IEND', Buffer.alloc(0))]);
}
function heightToNormalPNG(w, h, height, strength = 1.6) {
  const rgba = new Uint8Array(w * h * 4);
  const H = (x, y) => height[(((y + h) % h) * w) + ((x + w) % w)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let nx = -(H(x + 1, y) - H(x - 1, y)) * strength;
    let ny = (H(x, y + 1) - H(x, y - 1)) * strength;
    let nz = 1; const il = 1 / Math.hypot(nx, ny, nz); nx *= il; ny *= il; nz *= il;
    const i = (y * w + x) * 4;
    rgba[i] = (nx * 0.5 + 0.5) * 255; rgba[i + 1] = (ny * 0.5 + 0.5) * 255; rgba[i + 2] = (nz * 0.5 + 0.5) * 255; rgba[i + 3] = 255;
  }
  return pngEncode(w, h, rgba);
}
function groundTextures() {
  const W = 512, H = 512, rgba = new Uint8Array(W * H * 4), height = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / H;
    const fine = fbmTile(u, v, 44, 44, 3);
    const blotch = fbmTile(u, v, 7, 7, 4);
    height[y * W + x] = fine * 0.7 + blotch * 0.3;
    // near-neutral warm detail: the macro colour comes from terrain vertex colours
    let lum = 150 + (fine - 0.5) * 70 + (blotch - 0.5) * 34;
    lum += (hash2i(x * 3 + 51, y * 3 + 9) - 0.5) * 34;            // grit / soil speckle
    if (hash2i(x, y * 17 + 3) > 0.985) lum += 46;                    // tiny pale stones
    const i = (y * W + x) * 4;
    rgba[i] = clamp01(lum * 1.03 / 255) * 255;
    rgba[i + 1] = clamp01(lum * 0.99 / 255) * 255;
    rgba[i + 2] = clamp01(lum * 0.88 / 255) * 255;
    rgba[i + 3] = 255;
  }
  return { color: pngEncode(W, H, rgba), normal: heightToNormalPNG(W, H, height, 1.5) };
}

/* ================= materials ================= */
const matTerrain = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1.0, metalness: 0.0 });
matTerrain.name = 'Terrain_Ground';
const matGrass = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.85, metalness: 0.0, emissive: 0x16240c, emissiveIntensity: 0.35, side: THREE.DoubleSide });
matGrass.name = 'Living_Grass';
const matWater = new THREE.MeshStandardMaterial({ color: 0x4d94b8, vertexColors: true, roughness: 0.12, metalness: 0.05, emissive: 0x1b4054, emissiveIntensity: 0.4, transparent: true, opacity: 0.82 });
matWater.name = 'Pond_Water';
const matRipple = new THREE.MeshBasicMaterial({ color: 0xdff4ff, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide });
matRipple.name = 'Pond_Ripple';
const matRock = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.96, metalness: 0.0 });
matRock.name = 'Terrain_Rock';
const matLeaf = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.8, metalness: 0.0, side: THREE.DoubleSide, emissive: 0x12200a, emissiveIntensity: 0.3 });
matLeaf.name = 'Terrain_Leaf';
const matLog = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.95, metalness: 0.0 });
matLog.name = 'Fallen_Log';
const matMisc = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.75, metalness: 0.0, side: THREE.DoubleSide });
matMisc.name = 'Terrain_Misc';
const matWing = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.55, metalness: 0.0, side: THREE.DoubleSide, emissive: 0x331a08, emissiveIntensity: 0.35 });
matWing.name = 'Butterfly_Wing';

/* ================= helpers ================= */
function setColors(geo, fn) {
  const pos = geo.attributes.position, n = pos.count, col = new Float32Array(n * 3), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, i); const c = fn(v, i); col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2]; }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}
function prepGeo(geo, colorFn) {
  if (colorFn) setColors(geo, colorFn);
  if (!geo.attributes.color) setColors(geo, () => [1, 1, 1]);
  if (!geo.attributes.uv) { const n = geo.attributes.position.count; geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); }
  if (!geo.attributes.normal) geo.computeVertexNormals();
  return geo;
}
const stdMatrix = (pos, quat, s) => new THREE.Matrix4().compose(pos, quat, typeof s === 'number' ? new THREE.Vector3(s, s, s) : s);
const qEuler = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));

/* ================= terrain field ================= */
const SIZE = 25, HALF = SIZE / 2;
const POND = { x: -4.8, z: 3.6, rx: 2.5, rz: 1.9 };
const pathX = (z) => 1.6 * Math.sin(z * 0.32) + 0.7 * Math.sin(z * 0.85 + 1.3);
const gauss2 = (dx, dz) => Math.exp(-(dx * dx + dz * dz));
function pondDist(x, z) { const dx = (x - POND.x) / POND.rx, dz = (z - POND.z) / POND.rz; return Math.sqrt(dx * dx + dz * dz); }
function groundHeight(x, z) {
  const r = Math.hypot(x, z);
  const pd = Math.abs(x - pathX(z));
  const flat = 0.3 + 0.7 * sstep(0.7, 2.2, pd);                       // path is worn smooth
  let h = 1.6 * (fbm2(x * 0.075 + 7, z * 0.075 + 3, 4) - 0.5) * flat; // rolling meadow
  h += 1.15 * gauss2((x - 6.5) / 4.2, (z + 5) / 3.8);                 // NE hill
  h += 0.75 * gauss2((x + 7) / 3.4, (z - 6.5) / 3.0);                 // NW rise
  h += 0.5 * gauss2((x - 2) / 5.5, (z - 7.5) / 4.5);
  const d = pondDist(x, z);
  h -= 1.35 * (1 - sstep(0.5, 1.3, d));                               // pond bowl
  h -= 0.07 * (1 - sstep(0.8, 1.7, pd));                              // path hollow
  h -= 2.8 * Math.pow(sstep(10.2, 12.4, r), 2);                       // island edge falls away
  return h;
}
const WATER_Y = groundHeight(POND.x, POND.z) + 0.52;

const scene = new THREE.Scene();
scene.name = 'Terrain_Wildlife_Living';
const TerrainRoot = new THREE.Group(); TerrainRoot.name = 'TerrainRoot'; scene.add(TerrainRoot);

/* terrain mesh with macro zones painted per-vertex */
{
  const SEG = 112;
  const posArr = [], uvArr = [], idx = [];
  for (let iz = 0; iz <= SEG; iz++) for (let ix = 0; ix <= SEG; ix++) {
    const x = -HALF + (ix / SEG) * SIZE, z = -HALF + (iz / SEG) * SIZE;
    posArr.push(x, groundHeight(x, z), z);
    uvArr.push(x / 3, z / 3);
  }
  const ring = SEG + 1;
  for (let iz = 0; iz < SEG; iz++) for (let ix = 0; ix < SEG; ix++) {
    const a = iz * ring + ix, b = a + 1, c = a + ring, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const pos = g.attributes.position, nor = g.attributes.normal, col = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3(), nv = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i); nv.fromBufferAttribute(nor, i);
    const { x, y, z } = v;
    const moisture = fbm2(x * 0.16 + 31, z * 0.16 + 17, 4);
    // lush grass <-> dry meadow
    let c = [
      lerp(0.52, 0.24, moisture),
      lerp(0.52, 0.46, moisture),
      lerp(0.24, 0.16, moisture),
    ];
    const dryTop = sstep(0.9, 1.9, y) * 0.35;
    c = [lerp(c[0], 0.56, dryTop), lerp(c[1], 0.52, dryTop), lerp(c[2], 0.26, dryTop)];
    // dirt path
    const pd = Math.abs(x - pathX(z));
    const pathM = 1 - sstep(0.75, 1.55, pd);
    c = [lerp(c[0], 0.60, pathM), lerp(c[1], 0.46, pathM), lerp(c[2], 0.31, pathM)];
    // pond shore sand -> underwater mud
    const shore = sstep(WATER_Y + 0.34, WATER_Y + 0.05, y);
    c = [lerp(c[0], 0.64, shore * 0.8), lerp(c[1], 0.56, shore * 0.8), lerp(c[2], 0.40, shore * 0.8)];
    const deep = sstep(WATER_Y + 0.02, WATER_Y - 0.35, y);
    c = [lerp(c[0], 0.36, deep), lerp(c[1], 0.34, deep), lerp(c[2], 0.24, deep)];
    // exposed rock on steep slopes
    const rockM = sstep(0.86, 0.68, nv.y);
    c = [lerp(c[0], 0.48, rockM), lerp(c[1], 0.45, rockM), lerp(c[2], 0.39, rockM)];
    // soil strata on the island skirt
    if (y < -0.4) {
      const band = 0.82 + 0.18 * Math.sin(y * 9);
      c = [0.44 * band, 0.32 * band, 0.20 * band];
    }
    const speck = 0.9 + 0.2 * hash2i(Math.round(x * 13), Math.round(z * 13));
    col[i * 3] = c[0] * speck; col[i * 3 + 1] = c[1] * speck; col[i * 3 + 2] = c[2] * speck;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  const terrain = new THREE.Mesh(g, matTerrain); terrain.name = 'WildlifeTerrain'; TerrainRoot.add(terrain);
}

/* pond water + ripples */
let waterNode = null;
const rippleRecords = [];
{
  const g = new THREE.CircleGeometry(1, 44);
  g.rotateX(-Math.PI / 2);
  setColors(g, (v) => {
    const r = Math.hypot(v.x, v.z);
    const edge = sstep(0.55, 1.0, r);
    return [lerp(0.16, 0.34, edge), lerp(0.34, 0.52, edge), lerp(0.46, 0.60, edge)];
  });
  const water = new THREE.Mesh(g, matWater);
  water.name = 'PondWater';
  water.scale.set(POND.rx * 1.02, 1, POND.rz * 1.06);
  water.position.set(POND.x, WATER_Y, POND.z);
  TerrainRoot.add(water); waterNode = water;

  for (let i = 0; i < 5; i++) {
    const rg = new THREE.RingGeometry(0.42, 0.5, 28);
    rg.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(rg, matRipple);
    ring.name = `Ripple_${i}`;
    const a = rand(Math.PI * 2), rr = rand(0.25, 0.7);
    ring.position.set(POND.x + Math.cos(a) * rr * POND.rx, WATER_Y + 0.012 + i * 0.002, POND.z + Math.sin(a) * rr * POND.rz);
    TerrainRoot.add(ring);
    rippleRecords.push({ name: ring.name, cyclePick: i % 3, offsetFrac: rng(), maxScale: rand(1.6, 2.6) });
  }
  // lily pads
  const pads = [];
  for (let i = 0; i < 5; i++) {
    const pad = new THREE.CircleGeometry(rand(0.16, 0.3), 12);
    pad.rotateX(-Math.PI / 2);
    setColors(pad, () => { const t = rand(0.8, 1.1); return [0.20 * t, 0.42 * t, 0.18 * t]; });
    const a = rand(Math.PI * 2), rr = rand(0.3, 0.75);
    pad.translate(POND.x + Math.cos(a) * rr * POND.rx, WATER_Y + 0.015, POND.z + Math.sin(a) * rr * POND.rz);
    pads.push(pad);
    if (i === 1) { // one lotus flower
      const lotus = new THREE.ConeGeometry(0.07, 0.12, 8);
      setColors(lotus, () => [0.98, 0.55, 0.68]);
      lotus.translate(POND.x + Math.cos(a) * rr * POND.rx, WATER_Y + 0.08, POND.z + Math.sin(a) * rr * POND.rz);
      pads.push(lotus);
    }
  }
  const lily = new THREE.Mesh(mergeGeometries(pads.map((p) => prepGeo(p)), false), matMisc);
  lily.name = 'LilyPads'; TerrainRoot.add(lily);
}

/* ================= living grass (morph-target patches) ================= */
const WIND_DIR = new THREE.Vector3(0.85, 0, 0.42).normalize();
const PATCHES = 8, CELL = SIZE / PATCHES;
const patchData = new Map();
function patchKey(x, z) {
  const px = Math.min(PATCHES - 1, Math.max(0, Math.floor((x + HALF) / CELL)));
  const pz = Math.min(PATCHES - 1, Math.max(0, Math.floor((z + HALF) / CELL)));
  return pz * PATCHES + px;
}
let bladeCount = 0;
{
  let attempts = 0;
  while (bladeCount < 23000 && attempts < 120000) {
    attempts++;
    const a = rand(Math.PI * 2), rr = Math.sqrt(rng()) * 11.4;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    const y = groundHeight(x, z);
    if (y < WATER_Y + 0.06) continue;
    const pd = Math.abs(x - pathX(z));
    if (pd < 0.85 && rng() > 0.04) continue;
    if (pd < 1.4 && rng() > 0.3) continue;
    const e = 0.16;
    const gx = (groundHeight(x + e, z) - groundHeight(x - e, z)) / (2 * e);
    const gz = (groundHeight(x, z + e) - groundHeight(x, z - e)) / (2 * e);
    if (Math.hypot(gx, gz) > 1.15) continue;
    const moisture = fbm2(x * 0.16 + 31, z * 0.16 + 17, 4);
    let accept = 0.4 + 0.6 * sstep(0.34, 0.64, moisture);
    if (pondDist(x, z) < 1.7) accept *= 1.25;
    if (y > 1.3) accept *= 0.7;
    if (rng() > accept) continue;

    const key = patchKey(x, z);
    if (!patchData.has(key)) patchData.set(key, { pos: [], col: [], uv: [], idx: [], bendA: [], bendB: [] });
    const P = patchData.get(key);
    const baseOff = P.pos.length / 3;

    const lush = sstep(0.35, 0.65, moisture);
    const seedHead = rng() < 0.05;
    let H = lerp(0.22, 0.5, lush) * rand(0.8, 1.25);
    if (pondDist(x, z) < 1.6) H *= 1.25;
    if (seedHead) H *= 1.3;
    const W = rand(0.018, 0.032);
    const yaw = rand(Math.PI * 2);
    const widthDir = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw));
    const la = rand(Math.PI * 2);
    const leanDir = new THREE.Vector3(Math.cos(la), 0, Math.sin(la));
    const leanAmt = rand(0.12, 0.45);
    const bendAmt = rand(0.05, 0.115) * (H / 0.35);
    const flutterDir = new THREE.Vector3(rand(-1, 1), 0, rand(-1, 1)).normalize();
    const flutterAmt = rand(0.015, 0.04);
    const cBase = [lerp(0.30, 0.15, lush), lerp(0.33, 0.30, lush), lerp(0.12, 0.10, lush)];
    let cTip = [lerp(0.62, 0.40, lush), lerp(0.62, 0.62, lush), lerp(0.29, 0.23, lush)];
    if (seedHead) cTip = [0.78, 0.68, 0.40];
    const jt = [rand(0.85, 1.12), rand(0.88, 1.1), rand(0.85, 1.1)];

    const stages = [[0, 1], [0.45, 0.6], [1, 0]];
    const vertPos = [];
    for (const [v, wf] of stages) {
      const cx = x + leanDir.x * leanAmt * H * 0.5 * v * v;
      const cz = z + leanDir.z * leanAmt * H * 0.5 * v * v;
      const cy = y + H * v * (1 - 0.16 * leanAmt * v * v);
      if (wf === 0) vertPos.push([cx, cy, cz, v]);
      else {
        vertPos.push([cx - widthDir.x * W * wf * 0.5, cy, cz - widthDir.z * W * wf * 0.5, v]);
        vertPos.push([cx + widthDir.x * W * wf * 0.5, cy, cz + widthDir.z * W * wf * 0.5, v]);
      }
    }
    // vertPos order: BL BR ML MR TIP
    for (const [vx, vy, vz, v] of vertPos) {
      P.pos.push(vx, vy, vz);
      const cc = [lerp(cBase[0], cTip[0], v) * jt[0], lerp(cBase[1], cTip[1], v) * jt[1], lerp(cBase[2], cTip[2], v) * jt[2]];
      P.col.push(cc[0], cc[1], cc[2]);
      P.uv.push(v === 1 ? 0.5 : (P.pos.length % 6 === 0 ? 0 : 1), v);
      const bf = v * v * bendAmt;
      P.bendA.push(WIND_DIR.x * bf, -bf * 0.32, WIND_DIR.z * bf);
      P.bendB.push(flutterDir.x * v * v * flutterAmt, v * v * rand(-0.008, 0.008), flutterDir.z * v * v * flutterAmt);
    }
    P.idx.push(baseOff, baseOff + 2, baseOff + 1, baseOff + 1, baseOff + 2, baseOff + 3, baseOff + 2, baseOff + 4, baseOff + 3);
    bladeCount++;
  }
}
const grassPatches = [];
for (const [key, P] of [...patchData.entries()].sort((a, b) => a[0] - b[0])) {
  if (P.idx.length === 0) continue;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P.pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(P.col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(P.uv, 2));
  g.setIndex(P.idx);
  g.computeVertexNormals();
  const mA = new THREE.Float32BufferAttribute(P.bendA, 3); mA.name = 'WindBend';
  const mB = new THREE.Float32BufferAttribute(P.bendB, 3); mB.name = 'Flutter';
  g.morphAttributes.position = [mA, mB];
  g.morphTargetsRelative = true;
  g.computeBoundingSphere();
  const name = `GrassPatch_${grassPatches.length}`;
  const mesh = new THREE.Mesh(g, matGrass);
  mesh.name = name;
  TerrainRoot.add(mesh);
  const px = key % PATCHES, pz = Math.floor(key / PATCHES);
  grassPatches.push({
    name,
    cx: -HALF + (px + 0.5) * CELL,
    cz: -HALF + (pz + 0.5) * CELL,
    phase: rand(Math.PI * 2),
  });
}

/* ================= rocks, stepping stones, log, shrubs, reeds, wildflowers ================= */
function makeRock(name, x, z, r, seed, parent = TerrainRoot) {
  const g = new THREE.IcosahedronGeometry(r, 1);
  const pos = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const h = hash2i(Math.round(v.x * 997) + seed * 131, Math.round(v.y * 997) + Math.round(v.z * 997) * 7);
    const d = 0.78 + h * 0.45;
    pos.setXYZ(i, v.x * d, v.y * d * 0.62, v.z * d);
  }
  g.computeVertexNormals();
  setColors(g, (p) => {
    const t = 0.42 + 0.3 * fbm2(p.x * 2 + seed, p.z * 2, 3);
    const moss = sstep(0.55, 0.8, fbm2(p.x * 1.5 - seed, p.y * 3 + p.z, 3)) * 0.4;
    return [lerp(t, 0.34, moss), lerp(t * 0.98, 0.48, moss), lerp(t * 0.94, 0.26, moss)];
  });
  const m = new THREE.Mesh(g, matRock); m.name = name;
  m.position.set(x, groundHeight(x, z) + r * 0.2, z);
  m.rotation.y = rand(Math.PI * 2);
  parent.add(m);
  return m;
}
makeRock('Rock_0', -1.9, 1.2, 0.4, 3); makeRock('Rock_1', 3.2, -1.8, 0.55, 7);
makeRock('Rock_2', -6.8, -2.4, 0.34, 11); makeRock('Rock_3', 1.4, 3.4, 0.26, 17);
makeRock('Rock_4', -3.1, 5.6, 0.48, 23); makeRock('Rock_5', 6.2, 4.6, 0.3, 29);
makeRock('PondRock_0', POND.x - POND.rx * 0.95, POND.z + 0.6, 0.42, 31);
makeRock('PondRock_1', POND.x + POND.rx * 0.8, POND.z - POND.rz * 0.7, 0.3, 37);
{ // stepping stones along the path
  const parts = [];
  for (const z of [-6.5, -3.2, 0.2, 3.4, 6.6]) {
    const x = pathX(z) + rand(-0.2, 0.2);
    const s = new THREE.CylinderGeometry(rand(0.3, 0.42), rand(0.36, 0.48), 0.09, 9);
    setColors(s, () => { const t = rand(0.45, 0.6); return [t, t * 0.97, t * 0.9]; });
    s.translate(x, groundHeight(x, z) + 0.03, z);
    parts.push(s);
  }
  const stones = new THREE.Mesh(mergeGeometries(parts.map((p) => prepGeo(p)), false), matRock);
  stones.name = 'SteppingStones'; TerrainRoot.add(stones);
}
{ // fallen log + mushrooms
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.2, groundHeight(-2.2, -3.4) + 0.16, -3.4),
    new THREE.Vector3(-0.8, groundHeight(-0.8, -4.1) + 0.2, -4.1),
    new THREE.Vector3(0.7, groundHeight(0.7, -4.6) + 0.16, -4.6),
  ]);
  const logGeo = new THREE.TubeGeometry(curve, 14, 0.17, 10);
  setColors(logGeo, (v) => {
    const moss = sstep(0.25, 0.2, v.y - groundHeight(v.x, v.z) - 0.2) * 0.5;
    const streak = 0.8 + 0.2 * Math.sin(v.x * 22 + v.z * 17);
    let c = [0.5 * streak, 0.38 * streak, 0.27 * streak];
    c = [lerp(c[0], 0.34, moss), lerp(c[1], 0.46, moss), lerp(c[2], 0.24, moss)];
    return c;
  });
  const log = new THREE.Mesh(logGeo, matLog); log.name = 'FallenLog'; TerrainRoot.add(log);
  const shrooms = [];
  for (let i = 0; i < 6; i++) {
    const t = rand(0.15, 0.85), pt = curve.getPoint(t);
    const stem = new THREE.CylinderGeometry(0.016, 0.024, 0.07, 6);
    setColors(stem, () => [0.92, 0.85, 0.72]);
    stem.translate(pt.x + rand(-0.05, 0.05), pt.y + 0.17, pt.z + rand(-0.05, 0.05));
    const cap = new THREE.SphereGeometry(rand(0.035, 0.06), 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const warm = rng() < 0.5;
    setColors(cap, () => warm ? [0.85, 0.42, 0.18] : [0.78, 0.62, 0.4]);
    cap.translate(pt.x, pt.y + 0.19, pt.z);
    shrooms.push(stem, cap);
  }
  const shroomMesh = new THREE.Mesh(mergeGeometries(shrooms.map((s) => prepGeo(s.index ? s.toNonIndexed() : s)), false), matMisc);
  shroomMesh.name = 'Mushrooms'; TerrainRoot.add(shroomMesh);
}

const animatedSway = []; // reeds + shrubs: {name,node,q0,phase,world,amp}
function staticBladeGeo(len, width, cBase, cTip) {
  const g = new THREE.PlaneGeometry(width, len, 1, 3);
  g.translate(0, len / 2, 0);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i), v = y / len;
    pos.setX(i, pos.getX(i) * (1 - v * 0.8) + v * v * len * 0.18);
  }
  g.computeVertexNormals();
  setColors(g, (p) => { const v = clamp01(p.y / len); return [lerp(cBase[0], cTip[0], v), lerp(cBase[1], cTip[1], v), lerp(cBase[2], cTip[2], v)]; });
  return g;
}
{ // reed clusters around the pond shore
  for (let c = 0; c < 6; c++) {
    const grp = new THREE.Group(); grp.name = `ReedCluster_${c}`;
    const ang = (c / 6) * Math.PI * 2 + rand(-0.3, 0.3);
    const x = POND.x + Math.cos(ang) * POND.rx * rand(0.98, 1.12);
    const z = POND.z + Math.sin(ang) * POND.rz * rand(0.98, 1.12);
    grp.position.set(x, Math.min(groundHeight(x, z), WATER_Y - 0.05), z);
    const parts = [];
    for (let s = 0; s < 8; s++) {
      const h = rand(0.7, 1.25);
      const stem = new THREE.CylinderGeometry(0.006, 0.015, h, 5);
      setColors(stem, () => [0.3, 0.45, 0.2]);
      const m = stdMatrix(new THREE.Vector3(rand(-0.16, 0.16), h / 2, rand(-0.16, 0.16)), qEuler(rand(-0.12, 0.12), rand(Math.PI), rand(-0.12, 0.12)), 1);
      stem.applyMatrix4(m); parts.push(stem);
      if (s < 2) { // cattail head
        const head = new THREE.CylinderGeometry(0.02, 0.02, 0.18, 7);
        setColors(head, () => [0.36, 0.22, 0.12]);
        head.translate(rand(-0.1, 0.1), h - 0.12, rand(-0.1, 0.1));
        parts.push(head);
      }
    }
    for (let s = 0; s < 7; s++) {
      const leaf = staticBladeGeo(rand(0.6, 1.05), 0.045, [0.2, 0.36, 0.14], [0.45, 0.6, 0.26]);
      leaf.applyMatrix4(stdMatrix(new THREE.Vector3(rand(-0.18, 0.18), 0, rand(-0.18, 0.18)), qEuler(rand(-0.25, 0.25), rand(Math.PI), rand(-0.25, 0.25)), 1));
      parts.push(leaf);
    }
    const mesh = new THREE.Mesh(mergeGeometries(parts.map((p) => prepGeo(p.index ? p.toNonIndexed() : p)), false), matLeaf);
    mesh.name = `ReedCluster_${c}_Reeds`; grp.add(mesh); TerrainRoot.add(grp);
    animatedSway.push({ name: grp.name, node: grp, q0: grp.quaternion.clone(), phase: rand(Math.PI * 2), world: new THREE.Vector3(x, 1, z), amp: 0.045 });
  }
}
{ // shrubs with berries
  const shrubSpots = [[6.5, -4.2], [-7.2, -3.0], [3.9, 6.9], [-2.6, -7.6]];
  shrubSpots.forEach(([x, z], si) => {
    const grp = new THREE.Group(); grp.name = `Shrub_${si}`;
    grp.position.set(x, groundHeight(x, z) - 0.05, z);
    const parts = [];
    for (let b = 0; b < 4; b++) {
      const r = rand(0.55, 0.95);
      const sph = new THREE.SphereGeometry(r, 10, 7);
      const posA = sph.attributes.position, vv = new THREE.Vector3();
      for (let i = 0; i < posA.count; i++) {
        vv.fromBufferAttribute(posA, i);
        const d = 0.85 + 0.3 * fbm2(vv.x * 3 + si * 7 + b, vv.z * 3 + vv.y * 2, 3);
        posA.setXYZ(i, vv.x * d, vv.y * d * 0.68, vv.z * d);
      }
      sph.computeVertexNormals();
      setColors(sph, (p) => {
        const t = 0.7 + 0.5 * fbm2(p.x * 3 + si, p.z * 3 + p.y, 2);
        const top = clamp01(0.5 + p.y * 0.9);
        return [lerp(0.16, 0.34, top) * t, lerp(0.3, 0.5, top) * t, lerp(0.12, 0.2, top) * t];
      });
      sph.translate(rand(-0.4, 0.4), r * 0.55 + rand(0.15), rand(-0.4, 0.4));
      parts.push(sph);
      for (let be = 0; be < 3; be++) {
        const berry = new THREE.SphereGeometry(0.032, 6, 5);
        setColors(berry, () => rng() < 0.5 ? [0.8, 0.2, 0.3] : [0.95, 0.6, 0.2]);
        const th = rand(Math.PI * 2), ph2 = rand(0.5, 2.2);
        berry.translate(Math.cos(th) * Math.sin(ph2) * r, r * 0.6 + Math.cos(ph2) * r * 0.4, Math.sin(th) * Math.sin(ph2) * r);
        parts.push(berry);
      }
    }
    const mesh = new THREE.Mesh(mergeGeometries(parts.map((p) => prepGeo(p)), false), matLeaf);
    mesh.name = `Shrub_${si}_Foliage`; grp.add(mesh); TerrainRoot.add(grp);
    animatedSway.push({ name: grp.name, node: grp, q0: grp.quaternion.clone(), phase: rand(Math.PI * 2), world: new THREE.Vector3(x, 1, z), amp: 0.014 });
  });
}
{ // wildflowers (static merged; bob unreadable at this size, grass carries the motion)
  const palette = [[0.97, 0.95, 0.9], [0.98, 0.8, 0.2], [0.62, 0.45, 0.9], [0.97, 0.6, 0.75], [0.98, 0.55, 0.25]];
  const parts = [];
  let placed = 0, tries = 0;
  while (placed < 220 && tries < 6000) {
    tries++;
    const a = rand(Math.PI * 2), rr = Math.sqrt(rng()) * 10.8;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    const y = groundHeight(x, z);
    if (y < WATER_Y + 0.08) continue;
    if (Math.abs(x - pathX(z)) < 1.1) continue;
    const stem = new THREE.PlaneGeometry(0.014, 0.24, 1, 1);
    stem.translate(0, 0.12, 0);
    setColors(stem, () => [0.25, 0.42, 0.18]);
    stem.applyMatrix4(stdMatrix(new THREE.Vector3(x, y, z), qEuler(0, rand(Math.PI), 0), 1));
    parts.push(stem.index ? stem.toNonIndexed() : stem);
    const head = new THREE.OctahedronGeometry(0.03, 0);
    const pc = palette[Math.floor(rng() * palette.length)];
    setColors(head, () => pc);
    head.scale(1, 0.65, 1);
    head.translate(x, y + 0.26, z);
    parts.push(head);
    placed++;
  }
  const flowers = new THREE.Mesh(mergeGeometries(parts.map((p) => prepGeo(p)), false), matMisc);
  flowers.name = 'Wildflowers'; TerrainRoot.add(flowers);
}

/* ================= butterflies ================= */
function makeWingGeo(side, cInner, cOuter) {
  const segX = 4, segZ = 3, L = 0.17, posArr = [], colArr = [], uvArr = [], idx = [];
  for (let ix = 0; ix <= segX; ix++) {
    const u = ix / segX;
    const wProf = Math.sin(Math.PI * (0.12 + 0.76 * u)) * 0.105;
    for (let iz = 0; iz <= segZ; iz++) {
      const v = iz / segZ, zz = (v - 0.5) * 2 * wProf;
      const x = side * u * L;
      const y = 0.012 * Math.sin(u * Math.PI) + 0.01 * Math.abs(v - 0.5);
      posArr.push(x, y, zz);
      let c = [lerp(cInner[0], cOuter[0], u), lerp(cInner[1], cOuter[1], u), lerp(cInner[2], cOuter[2], u)];
      const tipDark = sstep(0.78, 1.0, u) * 0.75;
      c = [lerp(c[0], 0.12, tipDark), lerp(c[1], 0.09, tipDark), lerp(c[2], 0.08, tipDark)];
      if (hash2i(ix * 7 + (side > 0 ? 31 : 57), iz * 11) > 0.82) c = [0.97, 0.95, 0.88]; // light spots
      colArr.push(c[0], c[1], c[2]);
      uvArr.push(u, v);
    }
  }
  const ring = segZ + 1;
  for (let ix = 0; ix < segX; ix++) for (let iz = 0; iz < segZ; iz++) {
    const a = ix * ring + iz, b = a + ring;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}
const butterflies = [];
{
  const schemes = [
    [[1.0, 0.55, 0.15], [0.95, 0.35, 0.1]],   // orange
    [[0.45, 0.65, 1.0], [0.3, 0.4, 0.95]],    // blue
    [[0.97, 0.95, 0.88], [0.9, 0.85, 0.7]],   // white
    [[0.75, 0.55, 1.0], [0.6, 0.4, 0.95]],    // violet
    [[1.0, 0.75, 0.3], [0.98, 0.6, 0.2]],     // yellow
    [[0.98, 0.6, 0.75], [0.95, 0.45, 0.65]],  // pink
  ];
  const centres = [[-3, 4.5], [2.5, 1.5], [5, -3], [-6, -4], [0.5, 6.5], [4, 5]];
  for (let i = 0; i < 6; i++) {
    const grp = new THREE.Group(); grp.name = `Butterfly_${i}`;
    const [cx, cz] = centres[i];
    const cy = groundHeight(cx, cz) + rand(1.1, 1.7);
    grp.position.set(cx, cy, cz);
    const [cIn, cOut] = schemes[i];
    const wingR = new THREE.Group(); wingR.name = `Butterfly_${i}_WingR`;
    const wr = new THREE.Mesh(makeWingGeo(1, cIn, cOut), matWing); wr.name = `Butterfly_${i}_WingRMesh`; wingR.add(wr); grp.add(wingR);
    const wingL = new THREE.Group(); wingL.name = `Butterfly_${i}_WingL`;
    const wl = new THREE.Mesh(makeWingGeo(-1, cIn, cOut), matWing); wl.name = `Butterfly_${i}_WingLMesh`; wingL.add(wl); grp.add(wingL);
    const bodyParts = [];
    const body = new THREE.CylinderGeometry(0.011, 0.017, 0.1, 6);
    setColors(body, () => [0.16, 0.12, 0.1]);
    body.rotateX(Math.PI / 2); bodyParts.push(body);
    const head = new THREE.SphereGeometry(0.02, 8, 6);
    setColors(head, () => [0.12, 0.1, 0.09]);
    head.translate(0, 0.005, 0.055); bodyParts.push(head);
    const bodyMesh = new THREE.Mesh(mergeGeometries(bodyParts.map((p) => prepGeo(p)), false), matMisc);
    bodyMesh.name = `Butterfly_${i}_Body`; grp.add(bodyMesh);
    TerrainRoot.add(grp);
    butterflies.push({
      name: grp.name, wingL: wingL.name, wingR: wingR.name,
      centre: new THREE.Vector3(cx, cy, cz),
      ax1: rand(1.2, 2.6), ax2: rand(0.3, 0.8), az1: rand(1.2, 2.4), az2: rand(0.3, 0.8), ay1: rand(0.25, 0.5), ay2: rand(0.08, 0.2),
      rx1: rand(0.05, 0.1), rx2: rand(0.14, 0.26), rz1: rand(0.05, 0.11), rz2: rand(0.13, 0.24), ry1: rand(0.08, 0.15), ry2: rand(0.18, 0.3),
      p1: rand(Math.PI * 2), p2: rand(Math.PI * 2), p3: rand(Math.PI * 2), p4: rand(Math.PI * 2), p5: rand(Math.PI * 2), p6: rand(Math.PI * 2),
      flapRate: rand(3.2, 4.8), gateRate: rand(0.14, 0.3), flapPh: rand(Math.PI * 2), gatePh: rand(Math.PI * 2),
    });
  }
}

/* ================= animation ================= */
const clampv = (v) => Math.max(0, Math.min(1, v));
function track(name, path, D, fps, fn, isQuat = false) {
  const n = Math.max(1, Math.round(D * fps));
  const times = [], vals = [];
  for (let i = 0; i <= n; i++) {
    const t = Math.min(i / fps, D);
    times.push(+t.toFixed(4));
    const v = fn(t);
    vals.push(v.x, v.y, v.z, ...(isQuat ? [v.w] : []));
  }
  return isQuat
    ? new THREE.QuaternionKeyframeTrack(path, times, vals)
    : new THREE.VectorKeyframeTrack(path, times, vals);
}
function gustAt(t, D) {
  const w = (2 * Math.PI * t) / D;
  return clampv(0.5 + 0.3 * Math.sin(3 * w + 1.3) + 0.14 * Math.sin(7 * w + 0.5) + 0.06 * Math.sin(13 * w + 2.1));
}

function morphWeights(patch, D, mode) {
  const travel = (patch.cx * WIND_DIR.x + patch.cz * WIND_DIR.z) * 0.65;
  return (t) => {
    const w = (2 * Math.PI * t) / D;
    let wa, wb;
    if (mode === 'gust') {
      const env = 0.5 - 0.5 * Math.cos(w);
      wa = clampv(0.06 + 0.94 * env * (0.55 + 0.45 * Math.sin(w - travel + patch.phase)) + 0.08 * Math.sin(6 * w - travel));
      wb = clamp01(0.1 + 0.55 * env * (0.5 + 0.5 * Math.sin(3 * w + patch.phase * 2 - travel)));
    } else if (mode === 'dawn') {
      wa = clampv(0.2 + 0.34 * (0.5 + 0.5 * Math.sin(2 * w - travel + patch.phase)) + 0.1 * Math.sin(3 * w - travel * 0.5));
      wb = clamp01(0.1 + 0.22 * (0.5 + 0.5 * Math.sin(5 * w + patch.phase * 2.7 - travel * 1.3)));
    } else {
      wa = clampv(0.3 + 0.48 * (0.5 + 0.5 * Math.sin(2 * w - travel + patch.phase)) + 0.16 * Math.sin(3 * w - travel * 0.5 + patch.phase));
      wb = clamp01(0.16 + 0.34 * (0.5 + 0.5 * Math.sin(5 * w + patch.phase * 2.7 - travel * 1.3)));
    }
    return [wa, wb];
  };
}
function addMorphTracks(tracks, D, mode, fps = 10) {
  for (const patch of grassPatches) {
    const fn = morphWeights(patch, D, mode);
    const n = Math.round(D * fps);
    const times = [], vA = [], vB = [];
    for (let i = 0; i <= n; i++) {
      const t = Math.min(i / fps, D);
      times.push(+t.toFixed(4));
      const [wa, wb] = fn(t);
      vA.push(wa); vB.push(wb);
    }
    tracks.push(new THREE.NumberKeyframeTrack(`${patch.name}.morphTargetInfluences[WindBend]`, times, vA));
    tracks.push(new THREE.NumberKeyframeTrack(`${patch.name}.morphTargetInfluences[Flutter]`, times, vB));
  }
}
function addSwayTracks(tracks, D, mode, ampScale, fps = 12) {
  for (const rec of animatedSway) {
    tracks.push(track(rec.name, `${rec.name}.quaternion`, D, fps, (t) => {
      const w = (2 * Math.PI * t) / D;
      const travel = (rec.world.x * WIND_DIR.x + rec.world.z * WIND_DIR.z) * 0.65;
      const gEnv = mode === 'gust' ? (0.3 + 1.5 * (0.5 - 0.5 * Math.cos(w))) : (0.45 + 0.75 * gustAt(t, D));
      const amp = rec.amp * ampScale * gEnv;
      const dq = new THREE.Quaternion().setFromEuler(new THREE.Euler(
        amp * Math.sin(2 * w - travel + rec.phase) + amp * 0.4 * Math.sin(5 * w + rec.phase * 1.7),
        0,
        amp * 0.85 * Math.sin(3 * w - travel * 0.7 + rec.phase + 2.0)));
      return rec.q0.clone().multiply(dq);
    }, true));
  }
}
function addWaterTracks(tracks, D, mode, fps = 12) {
  tracks.push(track('PondWater', 'PondWater.position', D, fps, (t) => {
    const w = (2 * Math.PI * t) / D;
    return new THREE.Vector3(POND.x, WATER_Y + 0.012 * Math.sin(2 * w + 0.6) + 0.006 * Math.sin(5 * w), POND.z);
  }));
  const choices = D === 16 ? [4, 8, 16] : D === 8 ? [4, 8] : [4, 6, 12];
  for (const rp of rippleRecords) {
    const C = choices[rp.cyclePick % choices.length];
    const off = rp.offsetFrac * C;
    tracks.push(track(rp.name, `${rp.name}.scale`, D, fps, (t) => {
      const u = ((((t + off) % C) + C) % C) / C;
      let s = 0.15 + rp.maxScale * u;
      if (u > 0.92) s = lerp(s, 0.15, (u - 0.92) / 0.08);
      return new THREE.Vector3(s, 1, s);
    }));
  }
}
function butterflyPosFn(bf, D, speedMul) {
  const cyc = (r) => Math.max(1, Math.round(r * speedMul * D));
  const c = { x1: cyc(bf.rx1), x2: cyc(bf.rx2), y1: cyc(bf.ry1), y2: cyc(bf.ry2), z1: cyc(bf.rz1), z2: cyc(bf.rz2) };
  return (t) => {
    const w = (2 * Math.PI * t) / D;
    return new THREE.Vector3(
      bf.centre.x + bf.ax1 * Math.sin(c.x1 * w + bf.p1) + bf.ax2 * Math.sin(c.x2 * w + bf.p2),
      bf.centre.y + bf.ay1 * Math.sin(c.y1 * w + bf.p3) + bf.ay2 * Math.sin(c.y2 * w + bf.p4),
      bf.centre.z + bf.az1 * Math.sin(c.z1 * w + bf.p5) + bf.az2 * Math.sin(c.z2 * w + bf.p6));
  };
}
function addButterflyTracks(tracks, D, mode) {
  const speedMul = mode === 'gust' ? 1.5 : mode === 'dawn' ? 0.85 : 1.0;
  for (const bf of butterflies) {
    const posFn = butterflyPosFn(bf, D, speedMul);
    tracks.push(track(bf.name, `${bf.name}.position`, D, 20, (t) => posFn(t)));
    tracks.push(track(bf.name, `${bf.name}.quaternion`, D, 20, (t) => {
      const dt = 0.06;
      const vel = posFn(t + dt).sub(posFn(t - dt)); // periodic posFn: centered derivative also at the loop seam
      const w = (2 * Math.PI * t) / D;
      let yaw = 0, pitch = 0;
      if (vel.lengthSq() > 1e-8) {
        yaw = Math.atan2(vel.x, vel.z);
        pitch = -Math.asin(clamp01(vel.y / vel.length()) * (vel.y >= 0 ? 1 : -1)) * 0.7;
      }
      const roll = 0.28 * Math.sin(2 * w + bf.p1);
      return new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));
    }, true));
    const flapC = Math.max(4, Math.round(bf.flapRate * D));
    const gateC = Math.max(1, Math.round(bf.gateRate * D));
    const flapFn = (sign) => (t) => {
      const w = (2 * Math.PI * t) / D;
      const gate = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(gateC * w + bf.gatePh), 2);
      const ang = -0.08 + 0.38 * (1 - gate) + gate * 0.88 * Math.sin(flapC * w + bf.flapPh);
      return new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, sign * ang));
    };
    tracks.push(track(bf.wingR, `${bf.wingR}.quaternion`, D, 24, flapFn(1), true));
    tracks.push(track(bf.wingL, `${bf.wingL}.quaternion`, D, 24, flapFn(-1), true));
  }
}

function buildWindClip() {
  const D = 16, tracks = [];
  addMorphTracks(tracks, D, 'wind', 10);
  addSwayTracks(tracks, D, 'wind', 1.0);
  addWaterTracks(tracks, D, 'wind');
  addButterflyTracks(tracks, D, 'wind');
  return new THREE.AnimationClip('grass_wind_idle', D, tracks);
}
function buildGustClip() {
  const D = 8, tracks = [];
  addMorphTracks(tracks, D, 'gust', 16);
  addSwayTracks(tracks, D, 'gust', 2.2);
  addWaterTracks(tracks, D, 'gust');
  addButterflyTracks(tracks, D, 'gust');
  return new THREE.AnimationClip('spring_gust', D, tracks);
}
function buildDawnClip() {
  const D = 12, tracks = [];
  addMorphTracks(tracks, D, 'dawn', 10);
  addSwayTracks(tracks, D, 'dawn', 0.55);
  addWaterTracks(tracks, D, 'dawn');
  addButterflyTracks(tracks, D, 'dawn');
  return new THREE.AnimationClip('wildlife_butterflies', D, tracks);
}
function buildSpinClip() {
  const D = 10, tracks = [];
  tracks.push(track('TerrainRoot', 'TerrainRoot.quaternion', D, 10, (t) => qEuler(0, (2 * Math.PI * t) / D, 0), true));
  for (const patch of grassPatches) {
    for (const [idx, val] of [[0, 0.45], [1, 0.2]]) {
      const tName = idx === 0 ? 'WindBend' : 'Flutter';
      tracks.push(new THREE.NumberKeyframeTrack(`${patch.name}.morphTargetInfluences[${tName}]`, [0, D], [val, val]));
    }
  }
  for (const bf of butterflies)
    tracks.push(track(bf.name, `${bf.name}.scale`, D, 2, () => new THREE.Vector3(0.001, 0.001, 0.001)));
  return new THREE.AnimationClip('showcase_spin', D, tracks);
}
const clips = [buildWindClip(), buildGustClip(), buildDawnClip(), buildSpinClip()];

/* ================= export + texture injection ================= */
function injectTextures(glbBuf, entries) {
  const jsonLen = glbBuf.readUInt32LE(12);
  const json = JSON.parse(glbBuf.slice(20, 20 + jsonLen).toString('utf8'));
  const binLen = glbBuf.readUInt32LE(20 + jsonLen);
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
  header.writeUInt32LE(12 + 8 + jsonBuf.length + 8 + bin.length, 8);
  const jHead = Buffer.alloc(8); jHead.writeUInt32LE(jsonBuf.length, 0); jHead.writeUInt32LE(0x4e4f534a, 4);
  const bHead = Buffer.alloc(8); bHead.writeUInt32LE(bin.length, 0); bHead.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, jHead, jsonBuf, bHead, bin]);
}

const triCount = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
let totalTris = 0, totalVerts = 0, meshCount = 0;
scene.traverse((o) => { if (o.isMesh) { meshCount++; totalTris += triCount(o.geometry); totalVerts += o.geometry.attributes.position.count; } });

const exporter = new GLTFExporter();
const rawGlb = await new Promise((resolve, reject) => exporter.parse(scene, resolve, reject, { binary: true, animations: clips }));
const gTex = groundTextures();
const glbBuf = injectTextures(Buffer.from(rawGlb), [
  { png: gTex.color, materialName: 'Terrain_Ground', slot: 'baseColor', texName: 'GroundDetail' },
  { png: gTex.normal, materialName: 'Terrain_Ground', slot: 'normal', texName: 'GroundNormal', scale: 0.45 },
]);
const glbPath = join(modelsDir, 'Terrain_Wildlife_Living.glb');
writeFileSync(glbPath, glbBuf);

const jsonLen = glbBuf.readUInt32LE(12);
const gltfJson = JSON.parse(glbBuf.slice(20, 20 + jsonLen).toString('utf8'));
const morphMeshes = gltfJson.meshes.filter((m) => m.primitives.some((p) => p.targets && p.targets.length));
console.log('=== TERRAIN WILDLIFE LIVING build ===');
console.log(`blades=${bladeCount} grassPatches=${grassPatches.length} waterY=${WATER_Y.toFixed(2)}`);
console.log(`TOTAL verts=${totalVerts} tris=${Math.round(totalTris)} meshes=${meshCount}`);
console.log(`GLB: ${glbPath} (${(glbBuf.length / 1024).toFixed(1)} KB)`);
console.log(`nodes=${gltfJson.nodes.length} meshes=${gltfJson.meshes.length} materials=${gltfJson.materials.length} images=${(gltfJson.images || []).length}`);
console.log(`morph meshes=${morphMeshes.length} targetsPerMesh=${morphMeshes[0] ? morphMeshes[0].primitives[0].targets.length : 0} targetNames=${JSON.stringify(morphMeshes[0] ? morphMeshes[0].extras?.targetNames : null)}`);
for (const a of gltfJson.animations) {
  const weights = a.channels.filter((c) => c.target.path === 'weights').length;
  console.log(`animation ${a.name}: ${a.channels.length}ch (weights=${weights})`);
}
