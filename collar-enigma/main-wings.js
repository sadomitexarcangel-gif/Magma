import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const app = document.getElementById('app');
const overlay = document.getElementById('overlay');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050508);
scene.fog = new THREE.Fog(0x050508, 8, 18);
scene.environment = new RoomEnvironment(renderer).texture;

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 1.4, 4.2);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

const lightKey = new THREE.DirectionalLight(0xfffaf0, 1.2);
lightKey.position.set(3, 5, 4);
scene.add(lightKey);
const lightRim = new THREE.DirectionalLight(0x5a2cff, 0.6);
lightRim.position.set(-3, -2, -3);
scene.add(lightRim);

const mixer = new THREE.AnimationMixer(scene);
const clips = {};
let activeAction = null;
let currentName = 'idle_hover';

const loader = new GLTFLoader();
loader.load('assets/models/Wings_Evil_Ethereal.glb', (gltf) => {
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
    if (c.name === 'idle_hover') {
      currentName = c.name;
    }
  });

  for (const name of Object.keys(clips)) {
    const a = mixer.clipAction(clips[name]);
    a.setLoop(THREE.LoopRepeat, Infinity);
    if (name === currentName) {
      a.play();
      activeAction = a;
    }
  }
});

const btnIdle = document.getElementById('btn-idle');
const btnFlap = document.getElementById('btn-flap');
const btnPulse = document.getElementById('btn-pulse');
const btnSpread = document.getElementById('btn-spread');
const btnSpin = document.getElementById('btn-spin');

function playClip(name) {
  if (activeAction) {
    activeAction.stop();
    activeAction = null;
  }
  const clip = clips[name];
  if (!clip) return;
  const a = mixer.clipAction(clip);
  a.setLoop(THREE.LoopRepeat, Infinity);
  a.play();
  activeAction = a;
  currentName = name;
}

btnIdle.addEventListener('pointerdown', (e) => { e.preventDefault(); playClip('idle_hover'); });
btnFlap.addEventListener('pointerdown', (e) => { e.preventDefault(); playClip('wing_flap'); });
btnPulse.addEventListener('pointerdown', (e) => { e.preventDefault(); playClip('ethereal_pulse'); });
btnSpread.addEventListener('pointerdown', (e) => { e.preventDefault(); playClip('legendary_spread'); });
btnSpin.addEventListener('pointerdown', (e) => { e.preventDefault(); playClip('showcase_spin'); });

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  mixer.update(0.016);
  renderer.render(scene, camera);
}
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
