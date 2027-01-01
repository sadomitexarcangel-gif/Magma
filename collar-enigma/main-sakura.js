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
renderer.toneMappingExposure = 1.15;
renderer.outputColorSpace = THREE.SRGBColorSpace;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x2a1c38, 11, 34);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 220);
camera.position.set(7.6, 3.7, 9.2);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 2.25, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 2.5;
controls.maxDistance = 20;
controls.maxPolarAngle = 1.53;

/* ---------- mystical dusk sky dome (viewer only, not in the GLB) ---------- */
{
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x0b0e2c) },
      mid: { value: new THREE.Color(0x3a2450) },
      horizon: { value: new THREE.Color(0x8a5270) },
      glowDir: { value: new THREE.Vector3(-0.55, 0.06, -0.8).normalize() },
      glowCol: { value: new THREE.Color(0xff9a7a) },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform vec3 top; uniform vec3 mid; uniform vec3 horizon; uniform vec3 glowDir; uniform vec3 glowCol;
      varying vec3 vDir;
      void main(){
        float h = clamp(vDir.y, -0.2, 1.0);
        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.28, h));
        col = mix(col, top, smoothstep(0.22, 0.75, h));
        float g = pow(max(dot(normalize(vec3(vDir.x, 0.0, vDir.z)), normalize(vec3(glowDir.x, 0.0, glowDir.z))), 0.0), 3.0);
        col += glowCol * g * exp(-abs(vDir.y) * 6.0) * 0.55;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(90, 32, 16), skyMat));
}
/* stars */
{
  const n = 900, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, e = Math.acos(Math.random() * 0.95);
    const r = 82;
    pos[i * 3] = r * Math.sin(e) * Math.cos(a);
    pos[i * 3 + 1] = r * Math.cos(e) + 4;
    pos[i * 3 + 2] = r * Math.sin(e) * Math.sin(a);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xcfd8ff, size: 1.4, sizeAttenuation: false, transparent: true, opacity: 0.75, fog: false, depthWrite: false }));
  scene.add(stars);
}
function glowTexture(inner, outer) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, inner); grad.addColorStop(0.35, outer); grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
/* moon + halo */
{
  const moonPos = new THREE.Vector3(-26, 17, -38);
  const moon = new THREE.Mesh(new THREE.CircleGeometry(2.6, 32), new THREE.MeshBasicMaterial({ color: 0xe9edff, fog: false }));
  moon.position.copy(moonPos); moon.lookAt(0, 2, 0); scene.add(moon);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(230,235,255,0.9)', 'rgba(180,190,255,0.25)'), transparent: true, depthWrite: false, fog: false }));
  halo.position.copy(moonPos); halo.scale.setScalar(17); scene.add(halo);
}
/* drifting ground mist (viewer only) */
const mistGroup = new THREE.Group(); scene.add(mistGroup);
{
  const mistTex = glowTexture('rgba(220,200,230,0.55)', 'rgba(200,180,220,0.12)');
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(9 + Math.random() * 5, 5 + Math.random() * 3),
      new THREE.MeshBasicMaterial({ map: mistTex, transparent: true, opacity: 0.10 + Math.random() * 0.06, depthWrite: false }));
    const a = (i / 6) * Math.PI * 2 + Math.random();
    m.position.set(Math.cos(a) * (1 + Math.random() * 3), 0.3 + Math.random() * 0.5, Math.sin(a) * (1 + Math.random() * 3));
    m.rotation.x = -Math.PI / 2; m.rotation.z = Math.random() * Math.PI;
    mistGroup.add(m);
  }
}

/* ---------- lights ---------- */
scene.add(new THREE.HemisphereLight(0x8a7bd8, 0x2c2118, 0.55));
const moonLight = new THREE.DirectionalLight(0xbcc8ff, 1.35);
moonLight.position.set(-6, 9, -4);
moonLight.castShadow = true;
moonLight.shadow.mapSize.set(2048, 2048);
moonLight.shadow.camera.left = -6; moonLight.shadow.camera.right = 6;
moonLight.shadow.camera.top = 7; moonLight.shadow.camera.bottom = -4;
moonLight.shadow.camera.far = 30; moonLight.shadow.bias = -0.0004;
scene.add(moonLight);
const duskFill = new THREE.DirectionalLight(0xff9a7a, 0.35);
duskFill.position.set(-5, 1.2, -6); scene.add(duskFill);
const lanternLight = new THREE.PointLight(0xffb45e, 14, 8, 2);
lanternLight.position.set(2.05, 1.15, 1.45); scene.add(lanternLight);

/* ---------- load the sakura GLB ---------- */
const mixer = new THREE.AnimationMixer(scene);
const clips = {};
let activeAction = null;
const fireflyHaloTex = glowTexture('rgba(255,255,200,1)', 'rgba(190,255,120,0.30)');

const loader = new GLTFLoader();
loader.load('assets/models/Sakura_Mistico.glb', (gltf) => {
  const model = gltf.scene;
  model.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true; o.receiveShadow = true;
      if (o.name.startsWith('Firefly_')) {
        // viewer-side halo sprite; inherits the GLB blink scale animation
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({
          map: fireflyHaloTex, color: 0xe4ff9a, transparent: true,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        halo.scale.setScalar(0.42);
        o.add(halo);
      }
    }
  });
  scene.add(model);
  gltf.animations.forEach((c) => { clips[c.name] = c; });
  playClip('sakura_wind_idle');
  overlay.classList.add('hidden');
}, undefined, (err) => { overlay.textContent = 'ERROR CARGANDO EL SAKURA ✿'; console.error(err); });

const buttons = {
  sakura_wind_idle: document.getElementById('btn-wind'),
  spring_gust: document.getElementById('btn-gust'),
  fireflies_dusk: document.getElementById('btn-dusk'),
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
  const t = clock.elapsedTime;
  mixer.update(dt);
  lanternLight.intensity = 13 + Math.sin(t * 11) * 0.9 + Math.sin(t * 23 + 1.7) * 0.7;
  mistGroup.rotation.y = t * 0.012;
  controls.update();
  renderer.render(scene, camera);
}
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
