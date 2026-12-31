import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((buf) => {
        this.result = buf;
        if (this.onloadend) this.onloadend();
      });
    }
    readAsDataURL(blob) {
      blob.arrayBuffer().then((buf) => {
        this.result = `data:${blob.type};base64,${Buffer.from(buf).toString('base64')}`;
        if (this.onloadend) this.onloadend();
      });
    }
  };
}

const here = dirname(fileURLToPath(import.meta.url));
const rootDir = join(here, '..');
const modelsDir = join(rootDir, 'assets', 'models');
const audioDir = join(rootDir, 'assets', 'audio');
mkdirSync(modelsDir, { recursive: true });
mkdirSync(audioDir, { recursive: true });

const EXTRUDE = {
  depth: 0.14,
  bevelEnabled: true,
  bevelThickness: 0.03,
  bevelSize: 0.028,
  bevelSegments: 2,
  curveSegments: 10,
};

const matDarkChrome = new THREE.MeshStandardMaterial({ color: 0x23262e, metalness: 1.0, roughness: 0.38 });
const matBoneSteel = new THREE.MeshStandardMaterial({ color: 0xb9bec7, metalness: 1.0, roughness: 0.22 });
const matEvilGem = new THREE.MeshStandardMaterial({
  color: 0x14060c,
  metalness: 0.25,
  roughness: 0.15,
  emissive: 0xd40f2e,
  emissiveIntensity: 1.6,
});

function capsuleShape(x1, y1, x2, y2, r) {
  const th = Math.atan2(y2 - y1, x2 - x1);
  const s = new THREE.Shape();
  s.absarc(x1, y1, r, th + Math.PI * 0.5, th + Math.PI * 1.5, false);
  s.absarc(x2, y2, r, th - Math.PI * 0.5, th + Math.PI * 0.5, false);
  s.closePath();
  return s;
}

function extrudeCentered(shape) {
  const g = new THREE.ExtrudeGeometry(shape, EXTRUDE);
  g.translate(0, 0, -EXTRUDE.depth * 0.5);
  return g;
}

function nonIndexed(g) {
  return g.index ? g.toNonIndexed() : g;
}

function mergePiece(geoms, center) {
  const merged = mergeGeometries(geoms.map(nonIndexed), false);
  merged.translate(-center.x, -center.y, -center.z);
  return merged;
}

function buildSArc() {
  const ctrl = [
    new THREE.Vector3(0.40, 0.68, 0),
    new THREE.Vector3(-0.34, 0.48, 0),
    new THREE.Vector3(-0.10, 0.24, 0),
    new THREE.Vector3(0.30, 0.10, 0),
    new THREE.Vector3(0.02, 0.02, 0),
  ];
  const curve = new THREE.CatmullRomCurve3(ctrl, false, 'catmullrom', 0.5);
  const pts = curve.getPoints(8);
  const geoms = [];
  for (let i = 0; i < pts.length - 1; i++) {
    geoms.push(extrudeCentered(capsuleShape(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, 0.085)));
  }
  return mergePiece(geoms, new THREE.Vector3(0, 0.35, 0));
}

function buildLoop() {
  const ring = new THREE.Shape();
  ring.absarc(0, 0, 0.32, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, 0.14, 0, Math.PI * 2, true);
  ring.holes.push(hole);
  const geoms = [extrudeCentered(ring)];

  for (let k = 0; k < 10; k++) {
    const a = THREE.MathUtils.degToRad(18 + k * 36);
    if (Math.abs(a - Math.PI * 0.5) < 0.3) continue;
    const len = 0.26;
    const sp = new THREE.CylinderGeometry(0.006, 0.05, len, 6);
    sp.translate(0, len * 0.5, 0);
    sp.applyMatrix4(new THREE.Matrix4().makeRotationZ(a - Math.PI * 0.5));
    sp.translate(Math.cos(a) * 0.3, -0.3 + Math.sin(a) * 0.3, 0);
    geoms.push(sp);
  }

  for (const aDeg of [45, 135, 225, 315]) {
    const a = THREE.MathUtils.degToRad(aDeg);
    const base = new THREE.Vector3(Math.cos(a) * 0.21, -0.3 + Math.sin(a) * 0.21, 0.02);
    const tip = new THREE.Vector3(Math.cos(a) * 0.09, -0.3 + Math.sin(a) * 0.09, 0.17);
    const dir = tip.clone().sub(base);
    const len = dir.length();
    const pg = new THREE.CylinderGeometry(0.006, 0.035, len, 6);
    pg.translate(0, len * 0.5, 0);
    pg.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
    pg.translate(base.x, base.y, base.z);
    geoms.push(pg);
  }

  return mergePiece(geoms, new THREE.Vector3(0, -0.3, 0));
}

function buildBar(x, y1, y2, cy) {
  const g = [extrudeCentered(capsuleShape(x, y1, x, y2, 0.085))];
  return mergePiece(g, new THREE.Vector3(x, cy, 0));
}

const CHAIN_A = 2.4;
const CHAIN_HALF = 2.35;
const CHAIN_END_Y = 0.9;
const chainY = (x) => CHAIN_A * Math.cosh(x / CHAIN_A) - CHAIN_A * Math.cosh(CHAIN_HALF / CHAIN_A) + CHAIN_END_Y;
function chainPoint(t) {
  const x = -CHAIN_HALF + 2 * CHAIN_HALF * t;
  return new THREE.Vector3(x, chainY(x), 0);
}

function buildChain() {
  const arc = 2 * CHAIN_A * Math.sinh(CHAIN_HALF / CHAIN_A);
  const count = Math.round(arc / 0.105);
  const linkGeo = new THREE.TorusGeometry(0.075, 0.02, 8, 14);
  const geoms = [];
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const p = chainPoint(t);
    const eps = 0.02 / count;
    const T = chainPoint(Math.min(t + eps, 1)).sub(chainPoint(Math.max(t - eps, 0))).normalize();
    const N = new THREE.Vector3(T.y, -T.x, 0);
    const B = new THREE.Vector3(0, 0, 1);
    const basis = new THREE.Matrix4().makeBasis(
      T,
      i % 2 === 0 ? N : B,
      i % 2 === 0 ? B : N.clone().negate()
    );
    basis.setPosition(p);
    const g = linkGeo.clone();
    g.applyMatrix4(basis);
    geoms.push(g);
  }
  for (const t of [0, 1]) {
    const s = new THREE.SphereGeometry(0.05, 10, 8);
    const p = chainPoint(t);
    s.translate(p.x, p.y, 0);
    geoms.push(s);
  }
  return mergeGeometries(geoms, false);
}

const scene = new THREE.Scene();
scene.name = 'CollarEnigma';

const chain = new THREE.Mesh(buildChain(), matDarkChrome);
chain.name = 'ChainLinks';
scene.add(chain);

const pendant = new THREE.Group();
pendant.name = 'PendantRoot';
pendant.position.set(0, chainY(0) - 0.07, 0);
scene.add(pendant);

const bail = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.022, 8, 20), matDarkChrome);
bail.name = 'Bail';
pendant.add(bail);

const GLYPH_OFFSET = new THREE.Vector3(0, -0.85, 0);

function addPiece(name, geo, mat, center) {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.position.copy(center).add(GLYPH_OFFSET);
  pendant.add(m);
  return m;
}

addPiece('Glyph_S_Arc', buildSArc(), matBoneSteel, new THREE.Vector3(0, 0.35, 0));
addPiece('Glyph_Loop_Spiked', buildLoop(), matBoneSteel, new THREE.Vector3(0, -0.3, 0));
addPiece('Glyph_Bar_Left', buildBar(-0.38, 0.82, -0.28, 0.27), matBoneSteel, new THREE.Vector3(-0.38, 0.27, 0));
addPiece('Glyph_Bar_Right', buildBar(0.34, 0.92, -0.52, 0.21), matBoneSteel, new THREE.Vector3(0.34, 0.21, 0));

const gem = new THREE.Mesh(new THREE.IcosahedronGeometry(0.15, 0), matEvilGem);
gem.name = 'Evil_Gem';
gem.position.copy(new THREE.Vector3(0, -0.3, 0.06)).add(GLYPH_OFFSET);
pendant.add(gem);

const IDENT = new THREE.Quaternion();
const smooth = (t) => t * t * (3 - 2 * t);
const eulerQ = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));

const PUZZLE = {
  Glyph_Bar_Left: { t0: 0.1, pos: [-0.6, 0.05, 0], rot: [-1.05, 0.3, -0.35] },
  Glyph_Bar_Right: { t0: 0.28, pos: [0.65, -0.1, 0], rot: [1.15, -0.2, 0.4] },
  Glyph_S_Arc: { t0: 0.48, pos: [0, 0.6, 0.18], rot: [-0.5, 0.9, 0.65] },
  Glyph_Loop_Spiked: { t0: 0.68, pos: [0, -0.12, 0.3], rot: [1.35, 0.25, -0.5] },
  Evil_Gem: { t0: 0.92, pos: [0, -0.45, 0.55], rot: [0, 0.6, 0], scale: [1.35, 1.35, 1.35] },
};
const PUZZLE_DUR = 2.8;
const PUZZLE_SPAN = 1.35;

function reverseInterleaved(arr, stride) {
  const out = new Array(arr.length);
  const n = arr.length / stride;
  for (let i = 0; i < n; i++) {
    const src = n - 1 - i;
    for (let j = 0; j < stride; j++) out[i * stride + j] = arr[src * stride + j];
  }
  return out;
}

function puzzleTracks(reverse) {
  const tracks = [];
  for (const [name, cfg] of Object.entries(PUZZLE)) {
    const node = pendant.getObjectByName(name);
    const base = node.position;
    const baseS = node.scale;
    const targetQ = eulerQ(cfg.rot[0], cfg.rot[1], cfg.rot[2]);
    const steps = 22;
    const times = [];
    const valsP = [];
    const valsQ = [];
    const valsS = [];
    for (let i = 0; i <= steps; i++) {
      const raw = i / steps;
      const e = smooth(raw);
      const t = cfg.t0 + PUZZLE_SPAN * raw;
      times.push(+t.toFixed(4));
      valsP.push(base.x + cfg.pos[0] * e, base.y + cfg.pos[1] * e, base.z + cfg.pos[2] * e);
      const q = new THREE.Quaternion().slerpQuaternions(IDENT, targetQ, e);
      valsQ.push(q.x, q.y, q.z, q.w);
      if (cfg.scale) {
        valsS.push(
          baseS.x + (cfg.scale[0] - baseS.x) * e,
          baseS.y + (cfg.scale[1] - baseS.y) * e,
          baseS.z + (cfg.scale[2] - baseS.z) * e
        );
      }
    }
    let tt = times;
    let vp = valsP;
    let vq = valsQ;
    let vs = valsS;
    if (reverse) {
      tt = times.map((t) => +(PUZZLE_DUR - t).toFixed(4)).reverse();
      vp = reverseInterleaved(valsP, 3);
      vq = reverseInterleaved(valsQ, 4);
      if (valsS.length) vs = reverseInterleaved(valsS, 3);
    }
    tracks.push(new THREE.VectorKeyframeTrack(`${name}.position`, tt, vp));
    tracks.push(new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, tt, vq));
    if (cfg.scale) tracks.push(new THREE.VectorKeyframeTrack(`${name}.scale`, tt, vs));
  }
  return tracks;
}

function buildIdle() {
  const dur = 5;
  const fps = 30;
  const n = dur * fps;
  const times = [];
  const vals = [];
  for (let i = 0; i <= n; i++) {
    const t = i / fps;
    const w = (i / n) * Math.PI * 2;
    const rz = 0.11 * Math.sin(w) + 0.03 * Math.sin(2 * w);
    const rx = 0.05 * Math.sin(w + Math.PI * 0.5) + 0.02 * Math.sin(2 * w + 1);
    const q = eulerQ(rx, 0, rz);
    times.push(+t.toFixed(4));
    vals.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.AnimationClip('idle_sway', dur, [
    new THREE.QuaternionKeyframeTrack('PendantRoot.rotation', times, vals),
  ]);
}

function buildLaugh() {
  const dur = 1.9;
  const fps = 30;
  const n = Math.round(dur * fps);
  const baseY = pendant.position.y;
  const times = [];
  const valsQ = [];
  const valsP = [];
  for (let i = 0; i <= n; i++) {
    const t = i / fps;
    const fade = 1 - smooth(Math.min(Math.max((t - 1.55) / 0.35, 0), 1));
    const env = Math.exp(-t / 0.85) * (t < 0.04 ? t / 0.04 : 1) * fade;
    const rz = 0.15 * Math.sin(2 * Math.PI * 12.5 * t) * env;
    const rx = 0.09 * Math.sin(2 * Math.PI * 17 * t + 1.2) * env;
    const py = 0.035 * Math.abs(Math.sin(2 * Math.PI * 12.5 * t)) * env;
    const q = eulerQ(rx, 0, rz);
    times.push(+t.toFixed(4));
    valsQ.push(q.x, q.y, q.z, q.w);
    valsP.push(0, baseY + py, 0);
  }
  return new THREE.AnimationClip('evil_laugh', dur, [
    new THREE.QuaternionKeyframeTrack('PendantRoot.rotation', times, valsQ),
    new THREE.VectorKeyframeTrack('PendantRoot.position', times, valsP),
  ]);
}

const clips = [
  buildIdle(),
  new THREE.AnimationClip('puzzle_open', PUZZLE_DUR, puzzleTracks(false)),
  new THREE.AnimationClip('puzzle_close', PUZZLE_DUR, puzzleTracks(true)),
  buildLaugh(),
];

const triCount = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const stats = [];
let totalTris = 0;
let totalVerts = 0;
scene.updateMatrixWorld(true);
scene.traverse((o) => {
  if (o.isMesh) {
    const tris = triCount(o.geometry);
    const verts = o.geometry.attributes.position.count;
    totalTris += tris;
    totalVerts += verts;
    stats.push({ name: o.name, verts, tris: Math.round(tris) });
  }
});

function synthEvilLaugh() {
  const sr = 44100;
  const dur = 4.2;
  const n = Math.floor(sr * dur);
  const buf = new Float32Array(n);
  const sylls = [
    { t: 0.15, d: 0.42, f0a: 95, f0b: 150, amp: 0.9, noise: 0.25 },
    { t: 0.68, d: 0.2, f0a: 150, f0b: 132, amp: 0.8, noise: 0.35 },
    { t: 0.96, d: 0.19, f0a: 132, f0b: 116, amp: 0.72, noise: 0.35 },
    { t: 1.23, d: 0.18, f0a: 116, f0b: 102, amp: 0.62, noise: 0.35 },
    { t: 1.48, d: 0.17, f0a: 102, f0b: 90, amp: 0.52, noise: 0.35 },
    { t: 1.72, d: 0.16, f0a: 90, f0b: 80, amp: 0.42, noise: 0.35 },
  ];
  for (const s of sylls) {
    const i0 = Math.floor(s.t * sr);
    const len = Math.floor(s.d * sr);
    let phase = 0;
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const tt = i / sr;
      const k = i / len;
      const env = Math.min(1, k / 0.06) * Math.exp(-3.2 * k);
      const f0 = s.f0a + (s.f0b - s.f0a) * (1 - Math.exp(-4 * k));
      phase += f0 / sr;
      let v = 0;
      for (let h = 1; h <= 8; h++) {
        v += Math.sin(2 * Math.PI * phase * h + 0.35 * Math.sin(2 * Math.PI * tt * 5 * h)) / h;
      }
      v *= 0.45;
      v *= 1 + 0.35 * Math.sin(2 * Math.PI * 730 * tt);
      const noise = Math.random() * 2 - 1;
      lp += 0.22 * (noise - lp);
      const idx = i0 + i;
      if (idx < n) buf[idx] += (v + lp * 2.2 * s.noise) * env * s.amp;
    }
  }
  const d0 = Math.floor(0.13 * sr);
  const g = 0.42;
  for (let i = d0; i < n; i++) buf[i] += buf[i - d0] * g;
  for (let i = d0 * 2; i < n; i++) buf[i] += buf[i - d0 * 2] * g * 0.6;
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(buf[i]));
  const norm = peak > 0 ? 0.85 / peak : 1;
  const fadeLen = Math.floor(0.3 * sr);
  for (let i = 0; i < n; i++) buf[i] *= norm;
  for (let i = 0; i < fadeLen; i++) buf[n - 1 - i] *= i / fadeLen;
  return buf;
}

function writeWav(path, samples, sr) {
  const n = samples.length;
  const buffer = Buffer.alloc(44 + n * 2);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + n * 2, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sr, 24);
  buffer.writeUInt32LE(sr * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    buffer.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  writeFileSync(path, buffer);
}

const exporter = new GLTFExporter();
const glb = await new Promise((resolve, reject) => {
  exporter.parse(scene, resolve, reject, { binary: true, animations: clips });
});
const glbBuf = Buffer.from(glb);
const glbPath = join(modelsDir, 'collar_enigma.glb');
writeFileSync(glbPath, glbBuf);

const wavPath = join(audioDir, 'evil_laugh.wav');
writeWav(wavPath, synthEvilLaugh(), 44100);

const jsonLen = glbBuf.readUInt32LE(12);
const gltfJson = JSON.parse(glbBuf.slice(20, 20 + jsonLen).toString('utf8'));

console.log('=== COLLAR ENIGMA — game asset build ===');
for (const s of stats) console.log(`${s.name.padEnd(22)} verts=${String(s.verts).padStart(6)} tris=${String(s.tris).padStart(6)}`);
console.log(`TOTAL                  verts=${String(totalVerts).padStart(6)} tris=${String(totalTris).padStart(6)}`);
console.log(`GLB: ${glbPath} (${(glbBuf.length / 1024).toFixed(1)} KB)`);
console.log(`WAV: ${wavPath} (${(statSync(wavPath).size / 1024).toFixed(1)} KB)`);
console.log(`GLB nodes: ${gltfJson.nodes.length} | meshes: ${gltfJson.meshes.length} | materials: ${gltfJson.materials.length}`);
console.log(`Animations: ${gltfJson.animations.map((a) => a.name).join(', ')}`);
