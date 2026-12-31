import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mkdirSync, writeFileSync } from 'node:fs';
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

/* ---------------- materials ---------------- */

const matBone = new THREE.MeshStandardMaterial({ color: 0x0d0d10, metalness: 1.0, roughness: 0.3 });
matBone.name = 'Wing_Bone_DarkChrome';
const matMembrane = new THREE.MeshStandardMaterial({
  color: 0x160310,
  metalness: 0.55,
  roughness: 0.28,
  emissive: 0x6d0f26,
  emissiveIntensity: 1.5,
  transparent: true,
  opacity: 0.8,
  side: THREE.DoubleSide,
});
matMembrane.name = 'Wing_Membrane_Ethereal';
const matCore = new THREE.MeshStandardMaterial({
  color: 0x9fe8ff,
  metalness: 0.4,
  roughness: 0.12,
  emissive: 0x39d0ff,
  emissiveIntensity: 3.4,
});
matCore.name = 'Wing_Core_Glow';
const matSpark = new THREE.MeshStandardMaterial({
  color: 0xffb3ff,
  metalness: 0.1,
  roughness: 0.2,
  emissive: 0xff5fd0,
  emissiveIntensity: 2.2,
});
matSpark.name = 'Wing_Spark_Glow';

/* ---------------- helpers ---------------- */

function catmullRom(points, closed = false) {
  return new THREE.CatmullRomCurve3(points, closed, 'catmullrom', 0.5);
}
function smooth01(t) {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
}
function lerpV(a, b, t) {
  return new THREE.Vector3().lerpVectors(a, b, t);
}
function eulerQ(x, y, z) {
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
}

const ORIGIN = new THREE.Vector3(0, 0, 0);
const THUMB_TIP = new THREE.Vector3(-0.08, 0.22, 0.3);

/* ---------------- scene ---------------- */

const scene = new THREE.Scene();
scene.name = 'Wings_Evil_Ethereal';

const WingsRoot = new THREE.Group();
WingsRoot.name = 'WingsRoot';
WingsRoot.position.set(0, 1.2, 0);
scene.add(WingsRoot);

function buildSide(prefix, s) {
  const wing = new THREE.Group();
  wing.name = `${prefix}Wing`;
  WingsRoot.add(wing);

  // shoulder joint
  const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 12), matBone);
  shoulder.name = `${prefix}Shoulder`;
  wing.add(shoulder);

  // spine (body -> down)
  const spine = catmullRom([ORIGIN.clone(), new THREE.Vector3(0, -0.55, 0)]);
  const spineSamples = spine.getPoints(14);
  const spineMesh = new THREE.Mesh(new THREE.TubeGeometry(spine, 14, 0.02, 8), matBone);
  spineMesh.name = `${prefix}Spine`;
  wing.add(spineMesh);

  // finger bones (4)
  const TIPS = [
    new THREE.Vector3(s * 0.34, 0.86, 0),
    new THREE.Vector3(s * 0.68, 0.74, 0),
    new THREE.Vector3(s * 1.02, 0.42, 0),
    new THREE.Vector3(s * 1.20, 0.06, 0),
  ];
  const fingerCurves = TIPS.map((tip) => {
    const pts = [ORIGIN.clone(), lerpV(ORIGIN, tip, 0.45), lerpV(ORIGIN, tip, 0.8), tip];
    return catmullRom(pts);
  });
  const fingerSamples = fingerCurves.map((c) => c.getPoints(26));
  fingerCurves.forEach((c, i) => {
    const m = new THREE.Mesh(new THREE.TubeGeometry(c, 26, 0.022, 8), matBone);
    m.name = `${prefix}Bone_${i}`;
    wing.add(m);
  });

  // thumb
  const thumb = catmullRom([ORIGIN.clone(), lerpV(ORIGIN, THUMB_TIP, 0.5), THUMB_TIP]);
  const thumbMesh = new THREE.Mesh(new THREE.TubeGeometry(thumb, 12, 0.018, 8), matBone);
  thumbMesh.name = `${prefix}Thumb`;
  wing.add(thumbMesh);

  // membrane panels: inner (spine <-> finger0), between fingers, outer (finger3 <-> spine)
  const panelPairs = [
    [spineSamples, fingerSamples[0]],
    [fingerSamples[0], fingerSamples[1]],
    [fingerSamples[1], fingerSamples[2]],
    [fingerSamples[2], fingerSamples[3]],
    [fingerSamples[3], spineSamples],
  ];
  panelPairs.forEach((pair, i) => {
    const m = buildPanel(`${prefix}Panel_${i}`, pair[0], pair[1], matMembrane);
    wing.add(m);
  });

  // core
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), matCore);
  core.name = `${prefix}Core`;
  wing.add(core);

  // aura ring
  const aura = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.008, 8, 48), matSpark);
  aura.name = `${prefix}Aura`;
  aura.position.set(0, 0.12, 0);
  wing.add(aura);

  // sparks
  for (let k = 0; k < 12; k++) {
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.032, 0), matSpark);
    m.name = `${prefix}Spark_${k}`;
    m.position.set(0, 0, 0);
    wing.add(m);
  }
}

function buildPanel(name, A, B, mat) {
  const n = Math.min(A.length, B.length) - 1;
  if (n < 1) return null;
  const pos = [];
  for (let i = 0; i <= n; i++) {
    pos.push(A[i].x, A[i].y, A[i].z, B[i].x, B[i].y, B[i].z);
  }
  const idx = [];
  for (let i = 0; i < n; i++) {
    idx.push(i * 2, i * 2 + 1, (i + 1) * 2 + 1, i * 2, (i + 1) * 2 + 1, (i + 1) * 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.name = name;
  return m;
}

const sideSign = [-1, 1];
for (let i = 0; i < 2; i++) {
  const prefix = i === 0 ? 'Left' : 'Right';
  const s = sideSign[i];
  buildSide(prefix, s);
  const wing = scene.getObjectByName(`${prefix}Wing`);
  wing.position.set(s * 1.2, 0, 0);
}

/* ---------------- animation tracks ---------------- */

const FPS = 30;

function rotTrack(path, fn, dur) {
  const n = Math.round(dur * FPS);
  const times = [];
  const vals = [];
  for (let i = 0; i <= n; i++) {
    times.push(+(i / FPS).toFixed(4));
    const e = fn(i / FPS);
    vals.push(e.x, e.y, e.z, e.w);
  }
  return new THREE.QuaternionKeyframeTrack(path, times, vals);
}
function posTrack(path, fn, dur) {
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
function scaleTrack(path, fn, dur) {
  return posTrack(path, fn, dur);
}

function wingXY(side) {
  return side === 'Left' ? -1.2 : 1.2;
}

function buildIdleHover() {
  const dur = 6;
  const tracks = [];
  for (const side of ['Left', 'Right']) {
    const ph = side === 'Left' ? 0 : 2.1;
    tracks.push(
      posTrack(`${side}Wing.position`, (t) => {
        const w = (2 * Math.PI * t) / dur;
        return [0, 0.55 + 0.12 * Math.sin(w * 2 + ph), 0.05 * Math.sin(w * 1.1)];
      }, dur)
    );
    tracks.push(
      rotTrack(`${side}Wing.quaternion`, (t) => {
        const w = (2 * Math.PI * t) / dur;
        return eulerQ(0.05 * Math.sin(w * 1.3), 0, 0.06 * Math.sin(w * 0.9));
      }, dur)
    );
    tracks.push(
      scaleTrack(`${side}Core.scale`, (t) => {
        const p = 1 + 0.05 * Math.sin((2 * Math.PI * 2 * t) / dur);
        return [p, p, p];
      }, dur)
    );
    for (let k = 0; k < 12; k++) {
      tracks.push(
        posTrack(`${side}Spark_${k}.position`, (t) => {
          const w = (2 * Math.PI * t) / dur;
          const ang = w * 1.5 + k * 0.5;
          const r = 0.95 + 0.2 * Math.sin(w * 2 + k * 0.9);
          return [wingXY(side) + Math.cos(ang) * r, 0.5 + Math.sin(ang) * r * 0.7 + 0.1 * Math.sin(w * 2), 0.15 * Math.sin(w * 1.7 + k) + 0.05 * Math.sin(w * 3)];
        }, dur)
      );
    }
  }
  return new THREE.AnimationClip('idle_hover', dur, tracks);
}

function foldAmount(tt) {
  const s = Math.sin(Math.PI * tt);
  return 0.9 * s * s;
}

function buildWingFlap() {
  const dur = 1.1;
  const tracks = [];
  for (const side of ['Left', 'Right']) {
    const ph = side === 'Left' ? 0 : 0.6;
    tracks.push(
      rotTrack(`${side}Wing.quaternion`, (t) => {
        let tt = (t + ph) % 1;
        return eulerQ(0.08 * Math.sin(2 * Math.PI * tt * 2), 0, foldAmount(tt));
      }, dur)
    );
  }
  return new THREE.AnimationClip('wing_flap', dur, tracks);
}

function buildEtherealPulse() {
  const dur = 4;
  const tracks = [];
  for (const side of ['Left', 'Right']) {
    const ph = side === 'Left' ? 0 : 2;
    tracks.push(
      scaleTrack(`${side}Core.scale`, (t) => {
        const p = 1 + 0.4 * Math.sin((2 * Math.PI * 2 * t) / dur + ph);
        return [p, p, p];
      }, dur)
    );
    tracks.push(
      scaleTrack(`${side}Aura.scale`, (t) => {
        const p = 1 + 0.25 * Math.sin((2 * Math.PI * 2 * t) / dur + ph * 1.7);
        return [p, p, p];
      }, dur)
    );
    tracks.push(
      posTrack(`${side}Wing.position`, (t) => {
        const w = (2 * Math.PI * t) / dur;
        return [0, 0.55 + 0.1 * Math.sin(w * 2 + ph), 0.04 * Math.sin(w * 1.5)];
      }, dur)
    );
    for (let k = 0; k < 12; k++) {
      tracks.push(
        posTrack(`${side}Spark_${k}.position`, (t) => {
          const w = (2 * Math.PI * t) / dur;
          const ang = w * 2 + k * 0.5;
          const r = 1.15 + 0.3 * Math.sin(w * 2 + k * 0.9);
          return [wingXY(side) + Math.cos(ang) * r, 0.55 + Math.sin(ang) * r * 0.7, 0.1 * Math.cos(w * 1.5 + k)];
        }, dur)
      );
    }
  }
  return new THREE.AnimationClip('ethereal_pulse', dur, tracks);
}

function spreadC(t) {
  if (t < 0.4) return smooth01(t / 0.4);
  if (t < 0.8) return 1;
  return smooth01((1 - t) / 0.4);
}

function buildLegendarySpread() {
  const dur = 3;
  const tracks = [];
  for (const side of ['Left', 'Right']) {
    tracks.push(
      rotTrack(`${side}Wing.quaternion`, (t) => eulerQ(0, 0, 0.9 * (1 - spreadC(t))), dur)
    );
    tracks.push(
      scaleTrack(`${side}Core.scale`, (t) => {
        const p = 1 + 0.5 * Math.sin((2 * Math.PI * 2 * t) / dur + (side === 'Left' ? 0 : 1.3));
        return [p, p, p];
      }, dur)
    );
  }
  return new THREE.AnimationClip('legendary_spread', dur, tracks);
}

function buildShowcaseSpin() {
  const dur = 4;
  const tracks = [
    rotTrack('WingsRoot.quaternion', (t) => {
      const w = (2 * Math.PI * t) / dur;
      return eulerQ(0, w, 0);
    }, dur),
  ];
  return new THREE.AnimationClip('showcase_spin', dur, tracks);
}

const clips = [
  buildIdleHover(),
  buildWingFlap(),
  buildEtherealPulse(),
  buildLegendarySpread(),
  buildShowcaseSpin(),
];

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
const glbPath = join(modelsDir, 'Wings_Evil_Ethereal.glb');
writeFileSync(glbPath, glbBuf);

const jsonLen = glbBuf.readUInt32LE(12);
const gltfJson = JSON.parse(glbBuf.slice(20, 20 + jsonLen).toString('utf8'));

console.log('=== WINGS — evil ethereal build ===');
for (const s of stats) console.log(`${s.name.padEnd(24)} verts=${String(s.verts).padStart(6)} tris=${String(s.tris).padStart(6)}`);
console.log(`TOTAL                  verts=${String(totalVerts).padStart(6)} tris=${String(totalTris).padStart(6)}`);
console.log(`GLB: ${glbPath} (${(glbBuf.length / 1024).toFixed(1)} KB)`);
console.log(`GLB nodes: ${gltfJson.nodes.length} | meshes: ${gltfJson.meshes.length} | materials: ${gltfJson.materials.length}`);
console.log(`Animations: ${gltfJson.animations.map((a) => a.name).join(', ')}`);
