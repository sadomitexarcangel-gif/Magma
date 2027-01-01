import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const app = document.getElementById('app');
const overlay = document.getElementById('overlay');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.outputColorSpace = THREE.SRGBColorSpace;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xc4d6dd, 22, 60);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 240);
camera.position.set(11, 7.5, 13.5);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.6, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 3;
controls.maxDistance = 45;
controls.maxPolarAngle = 1.52;

/* morning sky dome (viewer only) */
{
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x5d8ecb) },
      mid: { value: new THREE.Color(0xa9c9e8) },
      horizon: { value: new THREE.Color(0xf2ddba) },
      glowDir: { value: new THREE.Vector3(0.55, 0.08, 0.35).normalize() },
      glowCol: { value: new THREE.Color(0xffdf9e) },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform vec3 top; uniform vec3 mid; uniform vec3 horizon; uniform vec3 glowDir; uniform vec3 glowCol;
      varying vec3 vDir;
      void main(){
        float h = clamp(vDir.y, -0.15, 1.0);
        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.3, h));
        col = mix(col, top, smoothstep(0.25, 0.8, h));
        float g = pow(max(dot(normalize(vec3(vDir.x, 0.0, vDir.z)), normalize(vec3(glowDir.x, 0.0, glowDir.z))), 0.0), 3.0);
        col += glowCol * g * exp(-abs(vDir.y) * 5.0) * 0.35;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), skyMat));
}
function glowTexture(inner, outer) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, inner); grad.addColorStop(0.4, outer); grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
/* soft drifting clouds (viewer only) */
const cloudGroup = new THREE.Group(); scene.add(cloudGroup);
{
  const tex = glowTexture('rgba(255,255,252,0.85)', 'rgba(245,248,255,0.35)');
  for (let i = 0; i < 7; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.5, depthWrite: false, fog: false }));
    const a = Math.random() * Math.PI * 2, r = 35 + Math.random() * 35;
    s.position.set(Math.cos(a) * r, 16 + Math.random() * 10, Math.sin(a) * r);
    s.scale.set(18 + Math.random() * 16, 5 + Math.random() * 3, 1);
    cloudGroup.add(s);
  }
}

/* ---------- lights ---------- */
scene.add(new THREE.HemisphereLight(0xbdd8ff, 0x5a6b3f, 0.85));
const sun = new THREE.DirectionalLight(0xffe3b8, 2.4);
sun.position.set(9, 13, 5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -14; sun.shadow.camera.right = 14;
sun.shadow.camera.top = 14; sun.shadow.camera.bottom = -14;
sun.shadow.camera.far = 40; sun.shadow.bias = -0.0004;
scene.add(sun);
const fill = new THREE.DirectionalLight(0xbcd4ff, 0.5);
fill.position.set(-7, 5, -6); scene.add(fill);

/* ---------- load the living terrain GLB ---------- */
const mixer = new THREE.AnimationMixer(scene);
const clips = {};
let activeAction = null;

const loader = new GLTFLoader();
loader.load('assets/models/Terrain_Wildlife_Living.glb', (gltf) => {
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    o.receiveShadow = true;
    const noCast = o.name.startsWith('GrassPatch') || o.name === 'WildlifeTerrain' ||
      o.name === 'PondWater' || o.name.startsWith('Ripple') || o.name === 'Wildflowers';
    o.castShadow = !noCast;
  });
  scene.add(gltf.scene);
  gltf.animations.forEach((c) => { clips[c.name] = c; });
  console.log('clips:', Object.keys(clips));
  playClip('grass_wind_idle');
  overlay.classList.add('hidden');
}, undefined, (err) => { overlay.textContent = 'ERROR CARGANDO EL TERRENO 🌿'; console.error(err); });

const buttons = {
  grass_wind_idle: document.getElementById('btn-wind'),
  spring_gust: document.getElementById('btn-gust'),
  wildlife_butterflies: document.getElementById('btn-dawn'),
  showcase_spin: document.getElementById('btn-spin'),
};
function playClip(name) {
  const clip = clips[name];
  if (!clip) return;
  if (activeAction) activeAction.stop();
  const a = mixer.clipAction(clip);
  a.setLoop(THREE.LoopRepeat, Infinity);
  a.enabled = true; a.play();
  activeAction = a;
  for (const [n, btn] of Object.entries(buttons)) btn.classList.toggle('active', n === name);
}
for (const [name, btn] of Object.entries(buttons))
  btn.addEventListener('pointerdown', (e) => { e.preventDefault(); playClip(name); });

const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  mixer.update(dt);
  cloudGroup.rotation.y = clock.elapsedTime * 0.004;
  controls.update();
  renderer.render(scene, camera);
}
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
