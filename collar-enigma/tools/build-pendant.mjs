import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((buf) => { this.result = buf; if (this.onloadend) this.onloadend(); });
    }
    readAsDataURL(blob) {
      blob.arrayBuffer().then((buf) => { this.result = `data:${blob.type};base64,${Buffer.from(buf).toString('base64')}`; if (this.onloadend) this.onloadend(); });
    }
  };
}

const here = dirname(fileURLToPath(import.meta.url));
const rootDir = join(here, '..');
const modelsDir = join(rootDir, 'assets', 'models');
mkdirSync(modelsDir, { recursive: true });

const EXTRUDE = {
  depth: 0.14,
  bevelEnabled: true,
  bevelThickness: 0.03,
  bevelSize: 0.028,
  bevelSegments: 2,
  curveSegments: 10,
};

const matDarkChrome = new THREE.MeshStandardMaterial({ color: 0x23262e, metalness: 1.0, roughness: 0.38 });
const matEthereal = new THREE.MeshStandardMaterial({ color: 0xb9c6ff, metalness: 1.0, roughness: 0.16, emissive: 0x6a4cff, emissiveIntensity: 1.1 });
const matEtherealGlow = new THREE.MeshStandardMaterial({ color: 0x9fe8ff, metalness: 0.4, roughness: 0.1, emissive: 0x39d0ff, emissiveIntensity: 2.4 });
const matEtherealCore = new THREE.MeshStandardMaterial({ color: 0x9fe8ff, metalness: 0.5, roughness: 0.08, emissive: 0x39d0ff, emissiveIntensity: 3.0 });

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

function nonIndexed(g) { return g.index ? g.toNonIndexed() : g; }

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
    const basis = new THREE.Matrix4().makeBasis(T, i % 2 === 0 ? N : B, i % 2 === 0 ? B : N.clone().negate());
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

/* ---------- Clasp (eslabón que se abre y cierra) ---------- */

const CLASP_R = 0.16;
const CLASP_TUBE = 0.038;
const CLASP_GAP = THREE.MathUtils.degToRad(70);

function buildClaspBody() {
  const arc = Math.PI * 2 - CLASP_GAP * 2;
  const g = new THREE.TorusGeometry(CLASP_R, CLASP_TUBE, 10, 28, arc);
  g.rotateZ(CLASP_GAP);
  return g;
}

function buildClaspGateGeometry(pivot) {
  const x = CLASP_R * Math.cos(CLASP_GAP);
  const y = CLASP_R * Math.sin(CLASP_GAP);
  const len = y * 2;
  const g = new THREE.CylinderGeometry(0.032, 0.032, len, 8);
  g.translate(x, 0, 0);
  const nub = new THREE.SphereGeometry(0.045, 8, 6);
  nub.translate(x + 0.04, -y, 0);
  const merged = mergeGeometries([nonIndexed(g), nonIndexed(nub)], false);
  merged.translate(-pivot.x, -pivot.y, 0);
  return merged;
}

const PENDANT_Y = chainY(0) - 0.07;

const scene = new THREE.Scene();
scene.name = 'Pendant';

const chain = new THREE.Mesh(buildChain(), matDarkChrome);
chain.name = 'ChainLinks';
scene.add(chain);

/* Clasp on the left chain end */
const p0 = chainPoint(0);
const p1 = chainPoint(0.01);
const inward = p1.clone().sub(p0).normalize();
const outward = inward.clone().negate();
const claspRoot = new THREE.Group();
claspRoot.name = 'ClaspRoot';
claspRoot.position.copy(p0).add(outward.clone().multiplyScalar(0.08));
claspRoot.rotation.z = Math.atan2(outward.y, outward.x);
scene.add(claspRoot);

const claspBody = new THREE.Mesh(buildClaspBody(), matDarkChrome);
claspBody.name = 'Clasp_Body';
claspRoot.add(claspBody);

const gatePivot = new THREE.Vector3(CLASP_R * Math.cos(CLASP_GAP), CLASP_R * Math.sin(CLASP_GAP), 0);
const claspGate = new THREE.Mesh(buildClaspGateGeometry(gatePivot), matDarkChrome);
claspGate.name = 'Clasp_Gate';
claspGate.position.copy(gatePivot);
claspRoot.add(claspGate);

const hookRing = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.022, 8, 16), matDarkChrome);
hookRing.name = 'Clasp_Hook';
hookRing.position.set(-CLASP_R - 0.06, 0, 0);
claspRoot.add(hookRing);

/* ---------- Pendant / emblem ---------- */

const pendant = new THREE.Group();
pendant.name = 'PendantRoot';
pendant.position.set(0, PENDANT_Y, 0);
scene.add(pendant);

const bail = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.022, 8, 20), matDarkChrome);
bail.name = 'Bail';
pendant.add(bail);

const GLYPH_OFFSET = new THREE.Vector3(0, -0.85, 0);

const glyphRoot = new THREE.Group();
glyphRoot.name = 'GlyphRoot';
glyphRoot.position.copy(GLYPH_OFFSET);
pendant.add(glyphRoot);

function addPiece(name, geo, mat, center) {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.position.copy(center);
  glyphRoot.add(m);
  return m;
}

addPiece('Glyph_S_Arc', buildSArc(), matEthereal, new THREE.Vector3(0, 0.35, 0));
addPiece('Glyph_Loop_Spiked', buildLoop(), matEthereal, new THREE.Vector3(0, -0.3, 0));
addPiece('Glyph_Bar_Right', buildBar(0.34, 0.92, -0.52, 0.21), matEthereal, new THREE.Vector3(0.34, 0.21, 0));
addPiece('Glyph_Bar_Left', buildBar(-0.38, 0.82, -0.28, 0.27), matEthereal, new THREE.Vector3(-0.38, 0.27, 0));

const gem = new THREE.Mesh(new THREE.IcosahedronGeometry(0.15, 0), matEtherealCore);
gem.name = 'Ethereal_Gem';
gem.position.copy(new THREE.Vector3(0, -0.3, 0.06));
glyphRoot.add(gem);

/* Aura ring */
const aura = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.012, 8, 48), matEtherealGlow);
aura.name = 'Aura_Ring';
aura.position.set(0, -0.85, 0.02);
pendant.add(aura);

/* Orbiting sparks */
for (let i = 0; i < 3; i++) {
  const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.045, 0), matEtherealGlow);
  s.name = `Spark_${i}`;
  s.position.set(0, -0.85, 0.2);
  pendant.add(s);
}

/* ---------- Animations ---------- */

const IDENT = new THREE.Quaternion();
const smooth = (t) => t * t * (3 - 2 * t);
const eulerQ = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
const zQ = (a) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), a);
const yQ = (a) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a);

function buildIdle() {
  const dur = 5;
  const fps = 30;
  const n = dur * fps;
  const times = [];
  const vals = [];
  for (let i = 0; i <= n; i++) {
    const t = i / fps;
    const w = (i / n) * Math.PI * 2;
    const rz = 0.06 * Math.sin(w) + 0.02 * Math.sin(2 * w);
    const rx = 0.035 * Math.sin(w + Math.PI * 0.5) + 0.015 * Math.sin(2 * w + 1);
    const q = eulerQ(rx, 0, rz);
    times.push(+t.toFixed(4));
    vals.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.AnimationClip('idle_sway', dur, [
    new THREE.QuaternionKeyframeTrack('PendantRoot.quaternion', times, vals),
  ]);
}

const GATE_OPEN = 1.9;

function buildClaspClip(name, dur, keys) {
  const steps = 24;
  const times = [];
  const vals = [];
  for (let k = 0; k < keys.length - 1; k++) {
    const [t0, a0] = keys[k];
    const [t1, a1] = keys[k + 1];
    for (let s = 0; s < steps; s++) {
      const raw = s / steps;
      const e = smooth(raw);
      const t = t0 + (t1 - t0) * raw;
      const a = a0 + (a1 - a0) * e;
      const q = zQ(a);
      times.push(+t.toFixed(4));
      vals.push(q.x, q.y, q.z, q.w);
    }
  }
  // last keyframe endpoint
  { const [t, a] = keys[keys.length - 1]; const q = zQ(a); times.push(+t.toFixed(4)); vals.push(q.x, q.y, q.z, q.w); }
  return new THREE.AnimationClip(name, dur, [
    new THREE.QuaternionKeyframeTrack('Clasp_Gate.quaternion', times, vals),
  ]);
}

const claspOpen = buildClaspClip('clasp_open', 1.1, [[0, 0], [1.1, GATE_OPEN]]);
const claspClose = buildClaspClip('clasp_close', 1.1, [[0, GATE_OPEN], [1.1, 0]]);
const claspCycle = buildClaspClip('clasp_open_close', 3.0, [
  [0, 0], [0.25, 0], [1.35, GATE_OPEN], [1.65, GATE_OPEN], [2.75, 0], [3.0, 0],
]);

/* ---------- Legendary ethereal animation ---------- */

function buildEtherealLegendary() {
  const dur = 4;
  const fps = 30;
  const n = dur * fps;
  const times = [];
  const tQGem = [];
  const tAuraQ = [];
  const tAuraS = [];
  const tGemS = [];
  const tGemQ = [];
  const tGlyphS = [];
  const tSparkPos = [[], [], []];

  for (let i = 0; i <= n; i++) {
    const t = i / fps;
    const w = (i / n) * Math.PI * 2;
    times.push(+t.toFixed(4));

    // gem pulse + slow spin
    const pulse = 1 + 0.22 * Math.sin(w * 2);
    tGemS.push(pulse, pulse, pulse);
    const gq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1 * Math.sin(w), w, 0.15 * Math.cos(w)));
    tGemQ.push(gq.x, gq.y, gq.z, gq.w);

    // aura ring: two turns + scale pulse
    const aq = zQ(w * 2);
    tAuraQ.push(aq.x, aq.y, aq.z, aq.w);
    const as = 1 + 0.12 * Math.sin(w * 2 + 0.6);
    tAuraS.push(as, as, as);

    // glyph root gentle pulse
    const gs = 1 + 0.035 * Math.sin(w * 2);
    tGlyphS.push(gs, gs, gs);

    // sparks orbit with slight vertical jitter
    for (let s = 0; s < 3; s++) {
      const ang = w + (s * Math.PI * 2) / 3;
      const radius = 0.95 + 0.11 * Math.sin(w * 2 + s);
      const x = Math.cos(ang) * radius;
      const y = -0.85 + Math.sin(ang) * radius * 0.55;
      const z = 0.13 + 0.08 * Math.sin(w + s * 1.6);
      tSparkPos[s].push(x, y, z);
    }
  }

  const tracks = [
    new THREE.QuaternionKeyframeTrack('Aura_Ring.quaternion', times, tAuraQ),
    new THREE.VectorKeyframeTrack('Aura_Ring.scale', times, tAuraS),
    new THREE.VectorKeyframeTrack('Ethereal_Gem.scale', times, tGemS),
    new THREE.QuaternionKeyframeTrack('Ethereal_Gem.quaternion', times, tGemQ),
    new THREE.VectorKeyframeTrack('GlyphRoot.scale', times, tGlyphS),
  ];
  for (let s = 0; s < 3; s++) {
    tracks.push(new THREE.VectorKeyframeTrack(`Spark_${s}.position`, times, tSparkPos[s]));
  }
  return new THREE.AnimationClip('ethereal_legendary', dur, tracks);
}

function buildShowcaseSpin() {
  const dur = 4;
  const fps = 30;
  const n = dur * fps;
  const times = [];
  const vals = [];
  for (let i = 0; i <= n; i++) {
    const t = i / fps;
    const w = (i / n) * Math.PI * 2;
    const q = eulerQ(0.15 * Math.sin(w), w, 0);
    times.push(+t.toFixed(4));
    vals.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.AnimationClip('legendary_spin', dur, [
    new THREE.QuaternionKeyframeTrack('PendantRoot.quaternion', times, vals),
  ]);
}

const clips = [
  buildIdle(),
  claspOpen,
  claspClose,
  claspCycle,
  buildEtherealLegendary(),
  buildShowcaseSpin(),
];

/* ---------- Export ---------- */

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

const exporter = new GLTFExporter();
const glb = await new Promise((resolve, reject) => {
  exporter.parse(scene, resolve, reject, { binary: true, animations: clips });
});
const glbBuf = Buffer.from(glb);
const glbPath = join(modelsDir, 'Pendant.glb');
writeFileSync(glbPath, glbBuf);

const jsonLen = glbBuf.readUInt32LE(12);
const gltfJson = JSON.parse(glbBuf.slice(20, 20 + jsonLen).toString('utf8'));

console.log('=== PENDANT — game asset build ===');
for (const s of stats) console.log(`${s.name.padEnd(22)} verts=${String(s.verts).padStart(6)} tris=${String(s.tris).padStart(6)}`);
console.log(`TOTAL                  verts=${String(totalVerts).padStart(6)} tris=${String(totalTris).padStart(6)}`);
console.log(`GLB: ${glbPath} (${(glbBuf.length / 1024).toFixed(1)} KB)`);
console.log(`GLB nodes: ${gltfJson.nodes.length} | meshes: ${gltfJson.meshes.length} | materials: ${gltfJson.materials.length}`);
console.log(`Animations: ${gltfJson.animations.map((a) => a.name).join(', ')}`);