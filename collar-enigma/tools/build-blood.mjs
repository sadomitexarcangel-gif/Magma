import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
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
mkdirSync(modelsDir, { recursive: true });

/* ---------------- load extracted red contours ---------------- */

const loops = JSON.parse(readFileSync(join(here, 'data', 'blood_contours.json'), 'utf8'));

function makeShape(loop) {
  const s = new THREE.Shape();
  loop.forEach(([x, y], i) => {
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  });
  s.closePath();
  return s;
}

const shape = makeShape(loops[0]);
for (let i = 1; i < loops.length; i++) {
  const hole = new THREE.Path();
  loops[i].forEach(([x, y], j) => {
    if (j === 0) hole.moveTo(x, y);
    else hole.lineTo(x, y);
  });
  hole.closePath();
  shape.holes.push(hole);
}

/* ---------------- materials (blood) ---------------- */

const matBlood = new THREE.MeshStandardMaterial({
  color: 0x8a0a14,
  metalness: 0.35,
  roughness: 0.18,
  emissive: 0x5c0610,
  emissiveIntensity: 1.2,
});
matBlood.name = 'Blood_Liquid_Metal';

const matBloodCore = new THREE.MeshStandardMaterial({
  color: 0xff5a5f,
  metalness: 0.4,
  roughness: 0.08,
  emissive: 0xff1e2e,
  emissiveIntensity: 3.0,
});
matBloodCore.name = 'Blood_Core_Glow';

const matEthereal = new THREE.MeshStandardMaterial({
  color: 0xb9c6ff,
  metalness: 1.0,
  roughness: 0.16,
  emissive: 0x6a4cff,
  emissiveIntensity: 1.1,
});
matEthereal.name = 'Ethereal_Metal';

const matEtherealGlow = new THREE.MeshStandardMaterial({
  color: 0x9fe8ff,
  metalness: 0.4,
  roughness: 0.1,
  emissive: 0x39d0ff,
  emissiveIntensity: 2.4,
});
matEtherealGlow.name = 'Ethereal_Glow';

/* ---------------- scene ---------------- */

const scene = new THREE.Scene();
scene.name = 'Blood_Glyph_Ethereal';

const root = new THREE.Group();
root.name = 'BloodGlyphRoot';
scene.add(root);

const glyphGroup = new THREE.Group();
glyphGroup.name = 'GlyphRoot';
root.add(glyphGroup);

const extrude = {
  depth: 0.24,
  bevelEnabled: true,
  bevelThickness: 0.05,
  bevelSize: 0.04,
  bevelSegments: 3,
  curveSegments: 12,
};
const glyphGeo = new THREE.ExtrudeGeometry(shape, extrude);
glyphGeo.translate(0, 0, -extrude.depth * 0.5);
glyphGeo.computeVertexNormals();

const glyph = new THREE.Mesh(glyphGeo, matBlood);
glyph.name = 'Blood_Glyph';
glyphGroup.add(glyph);

/* ethereal core gem */
const gem = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 1), matBloodCore);
gem.name = 'Blood_Gem';
gem.position.set(0, 0, 0.2);
glyphGroup.add(gem);

/* aura ring */
const aura = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.014, 8, 64), matEtherealGlow);
aura.name = 'Aura_Ring';
aura.position.set(0, 0, 0.02);
root.add(aura);

/* orbiting ethereal sparks */
for (let i = 0; i < 5; i++) {
  const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.05, 0), matEtherealGlow);
  s.name = `Spark_${i}`;
  root.add(s);
}

/* floating blood droplets orbiting the glyph */
for (let i = 0; i < 4; i++) {
  const d = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), matBloodCore);
  d.name = `Blood_Drop_${i}`;
  d.scale.set(1, 1.6, 1);
  root.add(d);
}

/* ---------------- animation tracks ---------------- */

const FPS = 30;

function eulerQ(x, y, z) {
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
}
function rotTrack(path, fn, dur) {
  const n = Math.round(dur * FPS);
  const times = [];
  const vals = [];
  for (let i = 0; i <= n; i++) {
    times.push(+(i / FPS).toFixed(4));
    const q = fn(i / FPS);
    vals.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.QuaternionKeyframeTrack(path, times, vals);
}
function vecTrack(path, fn, dur) {
  const n = Math.round(dur * FPS);
  const times = [];
  const vals = [];
  for (let i = 0; i <= n; i++) {
    times.push(+(i / FPS).toFixed(4));
    const v = fn(i / FPS);
    vals.push(v[0], v[1], v[2]);
  }
  return new THREE.VectorKeyframeTrack(path, times, vals);
}

function buildEtherealLegendary() {
  const dur = 4;
  const tracks = [];

  // gem pulse + spin
  tracks.push(
    vecTrack('Blood_Gem.scale', (t) => {
      const w = (2 * Math.PI * t) / dur;
      const p = 1 + 0.22 * Math.sin(w * 2);
      return [p, p, p];
    }, dur)
  );
  tracks.push(
    rotTrack('Blood_Gem.quaternion', (t) => {
      const w = (2 * Math.PI * t) / dur;
      return eulerQ(0.1 * Math.sin(w), w, 0.15 * Math.cos(w));
    }, dur)
  );

  // glyph gentle pulse and sway
  tracks.push(
    vecTrack('GlyphRoot.scale', (t) => {
      const w = (2 * Math.PI * t) / dur;
      const s = 1 + 0.035 * Math.sin(w * 2);
      return [s, s, s];
    }, dur)
  );
  tracks.push(
    rotTrack('GlyphRoot.quaternion', (t) => {
      const w = (2 * Math.PI * t) / dur;
      return eulerQ(0.02 * Math.sin(w), 0.05 * Math.sin(w), 0.03 * Math.sin(w * 2));
    }, dur)
  );

  // aura ring spins two turns and pulses
  tracks.push(
    rotTrack('Aura_Ring.quaternion', (t) => {
      const w = (2 * Math.PI * t) / dur;
      return eulerQ(0, 0, w * 2);
    }, dur)
  );
  tracks.push(
    vecTrack('Aura_Ring.scale', (t) => {
      const w = (2 * Math.PI * t) / dur;
      const s = 1 + 0.12 * Math.sin(w * 2 + 0.6);
      return [s, s, s];
    }, dur)
  );

  // sparks orbit
  for (let i = 0; i < 5; i++) {
    tracks.push(
      vecTrack(`Spark_${i}.position`, (t) => {
        const w = (2 * Math.PI * t) / dur;
        const ang = w + (i * Math.PI * 2) / 5;
        const r = 1.15 + 0.14 * Math.sin(w * 2 + i);
        return [Math.cos(ang) * r, Math.sin(ang) * r * 0.72, 0.16 + 0.1 * Math.sin(w + i * 1.6)];
      }, dur)
    );
  }

  // blood droplets orbit opposite side
  for (let i = 0; i < 4; i++) {
    tracks.push(
      vecTrack(`Blood_Drop_${i}.position`, (t) => {
        const w = (2 * Math.PI * t) / dur;
        const ang = -w * 1.5 + (i * Math.PI * 2) / 4;
        const r = 0.95 + 0.1 * Math.sin(w * 2 + i * 1.3);
        return [Math.cos(ang) * r, Math.sin(ang) * r * 0.85, 0.22 + 0.14 * Math.sin(w + i * 2)];
      }, dur)
    );
  }

  return new THREE.AnimationClip('ethereal_legendary', dur, tracks);
}

function buildBloodPulse() {
  const dur = 2.6;
  const tracks = [];
  tracks.push(
    vecTrack('Blood_Glyph.scale', (t) => {
      const w = (2 * Math.PI * t) / dur;
      const s = 1 + 0.05 * Math.sin(w * 2);
      return [s, s, s];
    }, dur)
  );
  tracks.push(
    vecTrack('Blood_Gem.scale', (t) => {
      const w = (2 * Math.PI * t) / dur;
      const p = 1 + 0.35 * Math.sin(w * 2 + 0.9);
      return [p, p, p];
    }, dur)
  );
  return new THREE.AnimationClip('blood_pulse', dur, tracks);
}

function buildShowcaseSpin() {
  const dur = 4;
  const tracks = [
    rotTrack('BloodGlyphRoot.quaternion', (t) => {
      const w = (2 * Math.PI * t) / dur;
      return eulerQ(0.12 * Math.sin(w), w, 0);
    }, dur),
  ];
  return new THREE.AnimationClip('legendary_spin', dur, tracks);
}

const clips = [buildEtherealLegendary(), buildBloodPulse(), buildShowcaseSpin()];

/* ---------------- export ---------------- */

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
const glbPath = join(modelsDir, 'Blood_Glyph_Ethereal.glb');
writeFileSync(glbPath, glbBuf);

const jsonLen = glbBuf.readUInt32LE(12);
const gltfJson = JSON.parse(glbBuf.slice(20, 20 + jsonLen).toString('utf8'));

console.log('=== BLOOD GLYPH — ethereal legendary build ===');
for (const s of stats) console.log(`${s.name.padEnd(22)} verts=${String(s.verts).padStart(6)} tris=${String(s.tris).padStart(6)}`);
console.log(`TOTAL                  verts=${String(totalVerts).padStart(6)} tris=${String(totalTris).padStart(6)}`);
console.log(`GLB: ${glbPath} (${(glbBuf.length / 1024).toFixed(1)} KB)`);
console.log(`GLB nodes: ${gltfJson.nodes.length} | meshes: ${gltfJson.meshes.length} | materials: ${gltfJson.materials.length}`);
console.log(`Animations: ${gltfJson.animations.map((a) => a.name).join(', ')}`);
