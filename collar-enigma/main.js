import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const app = document.getElementById('app');
const overlay = document.getElementById('overlay');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050508);
scene.fog = new THREE.Fog(0x050508, 8, 18);
scene.environment = new RoomEnvironment(renderer).texture;

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 1.2, 3.5);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

const lightKey = new THREE.DirectionalLight(0xfffaf0, 1.2);
lightKey.position.set(3, 5, 4);
lightKey.castShadow = true;
scene.add(lightKey);

const lightRim = new THREE.DirectionalLight(0x5a2cff, 0.6);
lightRim.position.set(-3, -2, -3);
scene.add(lightRim);

const lightGem = new THREE.PointLight(0xff2a50, 0.9, 6);
lightGem.position.set(0, -1.0, 0);
scene.add(lightGem);

const mixer = new THREE.AnimationMixer(scene);
const clips = {};
let idleAction = null;
let laughStoppedIdle = false;

const loader = new GLTFLoader();
loader.load('assets/models/Pendant.glb', (gltf) => {
  const model = gltf.scene;
  model.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  scene.add(model);

  gltf.animations.forEach((c) => {
    clips[c.name] = c;
    if (c.name === 'idle_sway') {
      idleAction = mixer.clipAction(c);
      idleAction.setLoop(THREE.LoopRepeat, Infinity);
      idleAction.play();
    }
  });

  mixer.addEventListener('finished', (e) => {
    const clip = e.action.getClip();
    if (clip && clip.name === 'evil_laugh') {
      laughStoppedIdle = true;
    }
  });
});

const laughAudio = new Audio('assets/audio/evil_laugh.wav');

function playLaugh() {
  laughAudio.currentTime = 0;
  laughAudio.play().catch(() => {});
  if (idleAction) {
    idleAction.stop();
    idleAction = null;
  }
  const clip = clips['evil_laugh'];
  if (clip) {
    const a = mixer.clipAction(clip);
    a.reset();
    a.setLoop(THREE.LoopOnce, 1);
    a.clampWhenFinished = true;
    a.play();
  }
  laughStoppedIdle = false;
}

function playPuzzle(name) {
  const clip = clips[name];
  if (clip) {
    const a = mixer.clipAction(clip);
    a.reset();
    a.setLoop(THREE.LoopOnce, 1);
    a.clampWhenFinished = true;
    a.play();
  }
}

function playClaspOpen() {
  const clip = clips['clasp_open'];
  if (clip) {
    const a = mixer.clipAction(clip);
    a.reset();
    a.setLoop(THREE.LoopOnce, 1);
    a.clampWhenFinished = true;
    a.play();
  }
}

function playClaspClose() {
  const clip = clips['clasp_close'];
  if (clip) {
    const a = mixer.clipAction(clip);
    a.reset();
    a.setLoop(THREE.LoopOnce, 1);
    a.clampWhenFinished = true;
    a.play();
  }
}

function playClaspCycle() {
  const clip = clips['clasp_open_close'];
  if (clip) {
    const a = mixer.clipAction(clip);
    a.reset();
    a.setLoop(THREE.LoopRepeat, 1);
    a.clampWhenFinished = true;
    a.play();
  }
}

function playEthereal() {
  const clip = clips['ethereal_legendary'];
  if (clip) {
    const a = mixer.clipAction(clip);
    a.reset();
    a.setLoop(THREE.LoopRepeat, 1);
    a.clampWhenFinished = true;
    a.play();
  }
}

function playLegendarySpin() {
  const clip = clips['legendary_spin'];
  if (clip) {
    const a = mixer.clipAction(clip);
    a.reset();
    a.setLoop(THREE.LoopRepeat, 1);
    a.clampWhenFinished = true;
    a.play();
  }
}

function update() {
  if (laughStoppedIdle && idleAction === null) {
    const clip = clips['idle_sway'];
    if (clip) {
      idleAction = mixer.clipAction(clip);
      idleAction.setLoop(THREE.LoopRepeat, Infinity);
      idleAction.play();
    }
    laughStoppedIdle = false;
  }
}

document.getElementById('btn-laugh').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  playLaugh();
});
document.getElementById('btn-open').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  playClaspOpen();
});
document.getElementById('btn-close').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  playClaspClose();
});
document.getElementById('btn-cycle').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  playClaspCycle();
});
document.getElementById('btn-legendary').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  playEthereal();
  playLegendarySpin();
});
renderer.domElement.addEventListener('pointerdown', () => {
  playLaugh();
});

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  mixer.update(0.016);
  update();
  renderer.render(scene, camera);
}
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});