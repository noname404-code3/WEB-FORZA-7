import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { maps, createSky, createPost, createAudio, grain } from './fx.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const canvas = document.querySelector('#world');
const minimap = document.querySelector('#minimap');
const mapCtx = minimap.getContext('2d');
const $ = (selector) => document.querySelector(selector);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

const carCatalog = [
  {
    id: 'ferrari', name: 'Ferrari 458 Italia', short: 'FERRARI 458', tag: 'DETAILED 3D MODEL', paint: 0x9b0508,
    url: 'https://raw.githubusercontent.com/mrdoob/three.js/r170/examples/models/gltf/ferrari.glb',
    maxSpeed: 90.3, acceleration: 10.5, steering: 1.15, width: 1.94, length: 4.53, cabin: 1.4, roof: 1.6, spoiler: false
  },
  {
    id: 'corvette', name: '2026 Chevrolet Corvette Stingray', short: 'CORVETTE STINGRAY', tag: 'MID-ENGINE COUPE', paint: 0xe94e45,
    maxSpeed: 86.7, acceleration: 11, steering: 1.05, width: 2.02, length: 4.55, cabin: 1.45, roof: 1.69, spoiler: true
  },
  {
    id: 'supra', name: '2026 Toyota GR Supra', short: 'GR SUPRA', tag: 'SPORTS COUPE', paint: 0xff8a32,
    maxSpeed: 69.4, acceleration: 8.4, steering: 1.18, width: 1.94, length: 4.38, cabin: 1.48, roof: 1.75, spoiler: false
  },
  {
    id: 'z4', name: '2026 BMW Z4', short: 'BMW Z4', tag: 'ROADSTER', paint: 0x3d9fe0,
    maxSpeed: 69.4, acceleration: 7.9, steering: 1.22, width: 1.91, length: 4.28, cabin: 1.32, roof: 1.53, spoiler: false
  }
];

const state = {
  running: false,
  paused: false,
  selected: 0,
  speed: 0,
  yaw: Math.PI / 2,
  timeOfDay: 0.34,
  cyclePaused: false,
  cameraMode: 0,
  boost: 0,
  elapsed: 0,
};
const input = { throttle: false, brake: false, left: false, right: false, boost: false, handbrake: false };

// ---------- Renderer and scene ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
const daySky = new THREE.Color(0x83c4df);
const nightSky = new THREE.Color(0x071323);
scene.background = daySky.clone();
scene.fog = new THREE.FogExp2(daySky.clone(), 0.00075);
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 1800);
camera.position.set(0, 7, 12);

const hemi = new THREE.HemisphereLight(0xc5eaff, 0x34452b, 1.55);
scene.add(hemi);
const sunLight = new THREE.DirectionalLight(0xffedc6, 2.1);
sunLight.position.set(-220, 300, -180);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.left = -260;
sunLight.shadow.camera.right = 260;
sunLight.shadow.camera.top = 260;
sunLight.shadow.camera.bottom = -260;
sunLight.shadow.camera.near = 10;
sunLight.shadow.camera.far = 800;
sunLight.shadow.bias = -0.00025;
scene.add(sunLight);

const sun = new THREE.Mesh(new THREE.SphereGeometry(17, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffdf9d }));
scene.add(sun);
const moon = new THREE.Mesh(new THREE.SphereGeometry(10, 18, 12), new THREE.MeshBasicMaterial({ color: 0xd6e2ef }));
scene.add(moon);

const starPositions = [];
let seed = 73129;
function random() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}
for (let i = 0; i < 850; i++) {
  const a = random() * Math.PI * 2;
  const y = 0.08 + random() * 0.92;
  const r = 900 + random() * 200;
  const ring = Math.sqrt(1 - y * y);
  starPositions.push(Math.cos(a) * ring * r, y * r, Math.sin(a) * ring * r);
}
const starGeometry = new THREE.BufferGeometry();
starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
const starField = new THREE.Points(starGeometry, new THREE.PointsMaterial({ color: 0xcce8ff, size: 1.9, transparent: true, opacity: 0.0, sizeAttenuation: false }));
scene.add(starField);

// ---------- Original open-world landscape ----------
function terrainHeight(x, z) {
  return 2.3 * Math.sin(x * 0.009) * Math.cos(z * 0.008)
    + 5.2 * Math.sin((x + z * 0.65) * 0.0038)
    + 3.1 * Math.cos((z - x * 0.7) * 0.006)
    + 7.5 * Math.max(0, Math.sin((x - 110) * 0.004) * Math.cos((z + 250) * 0.003));
}

const groundGeometry = new THREE.PlaneGeometry(1500, 1500, 190, 190);
groundGeometry.rotateX(-Math.PI / 2);
const positions = groundGeometry.attributes.position;
const colorArray = [];
const lowGrass = new THREE.Color(0x496c42);
const highGrass = new THREE.Color(0x6f8150);
const rockColor = new THREE.Color(0x777565);
for (let i = 0; i < positions.count; i++) {
  const x = positions.getX(i);
  const z = positions.getZ(i);
  const h = terrainHeight(x, z);
  positions.setY(i, h);
  const band = clamp((h + 2) / 19, 0, 1);
  const c = lowGrass.clone().lerp(highGrass, band * 0.72);
  if (h > 10) c.lerp(rockColor, clamp((h - 10) / 11, 0, 0.45));
  const noise = 0.94 + 0.09 * Math.sin(x * 0.15 + z * 0.11);
  c.multiplyScalar(noise);
  colorArray.push(c.r, c.g, c.b);
}
groundGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colorArray, 3));
groundGeometry.computeVertexNormals();
const ground = new THREE.Mesh(groundGeometry, new THREE.MeshStandardMaterial({ map: grain([220, 220]), vertexColors: true, roughness: 1, metalness: 0 }));
ground.receiveShadow = true;
scene.add(ground);

// Curving routes are original game geometry, not copied from a commercial racing map.
const routeDefinitions = [
  { name: 'SUNSET COAST', closed: true, width: 18, points: [[-25, 300], [-250, 260], [-360, 55], [-295, -190], [-90, -320], [170, -305], [350, -115], [330, 135], [155, 335]] },
  { name: 'PALM VALLEY', closed: false, width: 15, points: [[-95, -320], [-80, -205], [15, -95], [155, 5], [245, 85], [330, 135], [455, 210], [525, 100]] },
  { name: 'HIGHLAND PASS', closed: false, width: 14, points: [[170, -305], [260, -425], [190, -555], [15, -630], [-145, -525], [-90, -320]] },
  { name: 'CLIFFSIDE RUN', closed: false, width: 13, points: [[155, 335], [315, 405], [495, 355], [590, 190], [525, 100]] },
];
const roadSamples = [];

function makeRibbon(curve, width, material, yOffset = 0.17, segments = 520) {
  const verts = [];
  const indices = [];
  const uv = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).setY(0).normalize();
    const side = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize();
    const left = p.clone().addScaledVector(side, width / 2);
    const right = p.clone().addScaledVector(side, -width / 2);
    left.y = terrainHeight(left.x, left.z) + yOffset;
    right.y = terrainHeight(right.x, right.z) + yOffset;
    verts.push(left.x, left.y, left.z, right.x, right.y, right.z);
    uv.push(0, t * 70, 1, t * 70);
    if (i < segments) {
      const n = i * 2;
      indices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function addRoadEdge(curve, offset, color, segments = 520) {
  const points = [];
  for (let i = 0; i <= segments; i++) {
    const p = curve.getPointAt(i / segments);
    const t = curve.getTangentAt(i / segments).setY(0).normalize();
    const side = new THREE.Vector3(t.z, 0, -t.x).normalize();
    const q = p.addScaledVector(side, offset);
    q.y = terrainHeight(q.x, q.z) + 0.24;
    points.push(q);
  }
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.8 }));
  scene.add(line);
}

function addRoadDashes(curve, segments = 520) {
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xf4d887 });
  const dashGeo = new THREE.BoxGeometry(0.18, 0.035, 5.5);
  const temp = new THREE.Object3D();
  for (let i = 4; i < segments; i += 25) {
    const t = i / segments;
    const p = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).setY(0).normalize();
    temp.position.set(p.x, terrainHeight(p.x, p.z) + 0.27, p.z);
    temp.rotation.y = Math.atan2(-tangent.x, -tangent.z);
    temp.updateMatrix();
    const dash = new THREE.Mesh(dashGeo, dashMat);
    dash.position.copy(temp.position);
    dash.rotation.copy(temp.rotation);
    scene.add(dash);
  }
}

const asphalt = new THREE.MeshStandardMaterial({ color: 0x3b4245, map: grain([2, 3]), roughness: 0.93, metalness: 0.02 });
const shoulder = new THREE.MeshStandardMaterial({ color: 0x8b866b, roughness: 1 });
for (const route of routeDefinitions) {
  const points = route.points.map(([x, z]) => new THREE.Vector3(x, terrainHeight(x, z), z));
  const curve = new THREE.CatmullRomCurve3(points, route.closed, 'centripetal', 0.45);
  route.curve = curve;
  const sample = [];
  for (let i = 0; i <= 280; i++) {
    const p = curve.getPointAt(i / 280);
    sample.push({ x: p.x, z: p.z });
  }
  roadSamples.push({ route, sample });
  makeRibbon(curve, route.width + 4, shoulder, 0.12, 520);
  makeRibbon(curve, route.width, asphalt, 0.22, 520);
  addRoadEdge(curve, route.width * 0.44, 0xe8e7d6, 520);
  addRoadEdge(curve, -route.width * 0.44, 0xe8e7d6, 520);
  addRoadDashes(curve, 520);
}

// A quiet lake and a compact road-side town make the map feel like a place.
const water = new THREE.Mesh(new THREE.PlaneGeometry(170, 122), new THREE.MeshStandardMaterial({ color: 0x287e94, roughness: 0.22, metalness: 0.22, transparent: true, opacity: 0.92 }));
water.rotation.x = -Math.PI / 2;
water.position.set(-175, terrainHeight(-175, 25) + 0.55, 25);
scene.add(water);
const shore = new THREE.Mesh(new THREE.RingGeometry(76, 88, 64), new THREE.MeshStandardMaterial({ color: 0xb5a47a, roughness: 1, side: THREE.DoubleSide }));
shore.rotation.x = -Math.PI / 2;
shore.position.set(-175, terrainHeight(-175, 25) + 0.3, 25);
shore.scale.set(1.28, 0.9, 1);
scene.add(shore);

const townGroup = new THREE.Group();
scene.add(townGroup);
const buildingColors = [0xc1b39a, 0xd5c3a2, 0x9aa69b, 0xb9c4bd, 0xd1a37c, 0x7b9090];
function addBuilding(x, z, w, d, h, color) {
  const building = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.9 }));
  base.position.y = h / 2 + terrainHeight(x, z);
  base.castShadow = true;
  base.receiveShadow = true;
  building.add(base);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 1.06, 0.22, d * 1.06), new THREE.MeshStandardMaterial({ color: 0x42494a, roughness: 0.85 }));
  roof.position.y = h + terrainHeight(x, z) + 0.08;
  building.add(roof);
  const windowMat = new THREE.MeshStandardMaterial({ color: 0x274b56, emissive: 0x071217, roughness: 0.25, metalness: 0.35 });
  for (let wx = -1; wx <= 1; wx++) {
    const windowMesh = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.78, 0.07), windowMat);
    windowMesh.position.set(wx * w * 0.28, h * 0.58 + terrainHeight(x, z), -d / 2 - 0.04);
    building.add(windowMesh);
  }
  building.position.set(x, 0, z);
  townGroup.add(building);
}
for (let row = 0; row < 4; row++) {
  for (let col = 0; col < 5; col++) {
    const x = -5 + col * 30 + (row % 2) * 8;
    const z = -45 + row * 31;
    addBuilding(x, z, 15 + random() * 7, 13 + random() * 8, 7 + random() * 13, buildingColors[Math.floor(random() * buildingColors.length)]);
  }
}
const tower = new THREE.Mesh(new THREE.BoxGeometry(13, 37, 13), new THREE.MeshStandardMaterial({ color: 0x7b9695, roughness: 0.8 }));
tower.position.set(110, terrainHeight(110, -10) + 18.5, -10);
tower.castShadow = true;
scene.add(tower);

// Instanced palms and broadleaf trees keep the world detailed without hundreds of draw calls.
const trunkGeo = new THREE.CylinderGeometry(0.22, 0.4, 5.4, 7);
const leafGeo = mergeGeometries(Array.from({ length: 90 }, () => {
  const card = new THREE.PlaneGeometry(1.7, 1.7);
  const a = random() * Math.PI * 2, y = random() * 2 - 1, r = Math.sqrt(1 - y * y) * (0.5 + random() * 0.5);
  card.rotateX(random() * 3); card.rotateY(random() * 6);
  card.translate(Math.cos(a) * r * 2.6, y * 2.4 - 1.2, Math.sin(a) * r * 2.6);
  return card;
}));
const leafCanvas = document.createElement('canvas'); leafCanvas.width = leafCanvas.height = 128;
const lg = leafCanvas.getContext('2d');
for (let i = 0; i < 70; i++) {
  const v = 150 + random() * 105;
  lg.fillStyle = `rgb(${v},${v},${v})`;
  lg.beginPath(); lg.ellipse(20 + random() * 88, 20 + random() * 88, 13, 5, random() * 3, 0, 7); lg.fill();
}
const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6e5235, roughness: 1 });
const leafMat = new THREE.MeshStandardMaterial({ color: 0x315a3a, roughness: 1, map: new THREE.CanvasTexture(leafCanvas), alphaTest: 0.5, side: THREE.DoubleSide });
const treeCount = 360;
const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
const crowns = new THREE.InstancedMesh(leafGeo, leafMat, treeCount);
trunks.castShadow = true; crowns.castShadow = true;
const dummy = new THREE.Object3D();
let placed = 0;
function roadDistance(x, z) {
  let min = Infinity;
  for (const item of roadSamples) {
    for (let i = 0; i < item.sample.length; i += 4) {
      const p = item.sample[i];
      const dx = x - p.x, dz = z - p.z;
      const d = dx * dx + dz * dz;
      if (d < min) min = d;
    }
  }
  return Math.sqrt(min);
}
while (placed < treeCount) {
  const x = (random() - 0.5) * 1280;
  const z = (random() - 0.5) * 1280;
  if (roadDistance(x, z) < 27) continue;
  if (Math.hypot(x + 175, z - 25) < 112) continue;
  if (x > -55 && x < 145 && z > -105 && z < 100) continue;
  const h = terrainHeight(x, z);
  const scale = 0.72 + random() * 0.72;
  dummy.position.set(x, h + 2.7 * scale, z);
  dummy.scale.set(scale, scale, scale);
  dummy.rotation.y = random() * Math.PI * 2;
  dummy.updateMatrix();
  trunks.setMatrixAt(placed, dummy.matrix);
  dummy.position.y = h + 8.1 * scale;
  dummy.scale.set(scale, scale, scale);
  dummy.updateMatrix();
  crowns.setMatrixAt(placed, dummy.matrix);
  placed++;
}
scene.add(trunks, crowns);

// Scatter small rocks around high ground.
const rockGeo = new THREE.DodecahedronGeometry(1.5, 0);
const rockMat = new THREE.MeshStandardMaterial({ color: 0x777768, roughness: 1 });
const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 165);
for (let i = 0; i < 165; i++) {
  const x = (random() - 0.5) * 1200;
  const z = (random() - 0.5) * 1200;
  dummy.position.set(x, terrainHeight(x, z) + 0.7, z);
  dummy.rotation.set(random(), random() * 4, random());
  const s = 0.4 + random() * 1.4;
  dummy.scale.set(s, s * 0.6, s);
  dummy.updateMatrix();
  rocks.setMatrixAt(i, dummy.matrix);
}
scene.add(rocks);

// Route gates: visual exploration markers, not copied event branding.
function addGate(x, z, yaw = 0) {
  const gate = new THREE.Group();
  const lime = new THREE.MeshStandardMaterial({ color: 0xb9f46d, emissive: 0x405b16, roughness: 0.35, metalness: 0.2 });
  const postGeo = new THREE.BoxGeometry(0.5, 7.5, 0.5);
  const left = new THREE.Mesh(postGeo, lime); left.position.set(-5.4, 3.75, 0);
  const right = new THREE.Mesh(postGeo, lime); right.position.set(5.4, 3.75, 0);
  const top = new THREE.Mesh(new THREE.BoxGeometry(11.3, 0.5, 0.5), lime); top.position.set(0, 7.5, 0);
  gate.add(left, right, top);
  gate.position.set(x, terrainHeight(x, z), z);
  gate.rotation.y = yaw;
  gate.traverse(o => { if (o.isMesh) o.castShadow = true; });
  scene.add(gate);
}
addGate(-245, 260, 1.4);
addGate(-90, -320, 0.35);
addGate(350, -115, -1.1);
addGate(250, -425, -0.55);

// ---------- Detailed, original procedural car models ----------
function sideProfile(points) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
  shape.closePath();
  return shape;
}

function makeCar(config) {
  const root = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ color: config.paint, metalness: 0.6, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05 });
  const darkPaint = new THREE.MeshStandardMaterial({ color: 0x141b20, metalness: 0.35, roughness: 0.42 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x152b35, metalness: 0.25, roughness: 0.12, clearcoat: 0.9, transparent: true, opacity: 0.93 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x111417, roughness: 0.9 });
  const alloy = new THREE.MeshStandardMaterial({ color: 0xbac6ca, metalness: 0.85, roughness: 0.25 });
  const headlamp = new THREE.MeshStandardMaterial({ color: 0xe8f3e8, emissive: 0x9aa9b0, emissiveIntensity: 0.9, roughness: 0.18 });
  const taillamp = new THREE.MeshStandardMaterial({ color: 0xff3434, emissive: 0xff1111, emissiveIntensity: 1.1, roughness: 0.25 });

  const bodyShape = sideProfile([
    [-config.length * 0.5, 0.37], [-config.length * 0.47, 0.66], [-config.length * 0.34, 0.91],
    [-config.length * 0.13, 1.03], [config.length * 0.18, 0.99], [config.length * 0.39, 0.77],
    [config.length * 0.49, 0.52], [config.length * 0.48, 0.34], [-config.length * 0.5, 0.34]
  ]);
  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, { depth: config.width, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: 0.045, bevelThickness: 0.045 });
  bodyGeo.translate(0, 0, -config.width / 2);
  const body = new THREE.Mesh(bodyGeo, paint);
  body.rotation.y = -Math.PI / 2;
  body.castShadow = true; body.receiveShadow = true;
  root.add(body);

  const cabinShape = sideProfile([
    [-1.28, 0.94], [-0.74, config.roof], [0.53, config.roof - 0.02], [1.26, 0.91], [1.12, 0.9], [-1.12, 0.9]
  ]);
  const cabinGeo = new THREE.ExtrudeGeometry(cabinShape, { depth: config.cabin, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: 0.025, bevelThickness: 0.025 });
  cabinGeo.translate(0, 0, -config.cabin / 2);
  const cabin = new THREE.Mesh(cabinGeo, glass);
  cabin.rotation.y = -Math.PI / 2;
  cabin.castShadow = true;
  root.add(cabin);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(config.cabin * 0.98, 0.09, 0.92), paint);
  roof.position.set(0, config.roof - 0.02, -0.08);
  roof.castShadow = true;
  root.add(roof);

  // Front and rear bumper details.
  const frontLip = new THREE.Mesh(new THREE.BoxGeometry(config.width * 0.92, 0.13, 0.22), darkPaint);
  frontLip.position.set(0, 0.42, -config.length * 0.49);
  root.add(frontLip);
  const rearDiffuser = new THREE.Mesh(new THREE.BoxGeometry(config.width * 0.88, 0.14, 0.24), darkPaint);
  rearDiffuser.position.set(0, 0.4, config.length * 0.48);
  root.add(rearDiffuser);
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.2, 0.06), darkPaint);
  grille.position.set(0, 0.59, -config.length * 0.5 - 0.02);
  root.add(grille);

  // Headlights and rear light bars.
  for (const side of [-1, 1]) {
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.13, 0.07), headlamp);
    head.position.set(side * config.width * 0.32, 0.75, -config.length * 0.48 - 0.025);
    root.add(head);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.13, 0.07), taillamp);
    tail.position.set(side * config.width * 0.3, 0.72, config.length * 0.48 + 0.02);
    root.add(tail);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.34), paint);
    mirror.position.set(side * (config.width * 0.52), 1.13, -0.55);
    root.add(mirror);
  }

  // Low-profile hood vents and a subtle centre spine.
  for (let i = -1; i <= 1; i++) {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.025, 0.52), darkPaint);
    vent.position.set(i * 0.23, 1.02, -1.48);
    root.add(vent);
  }
  if (config.spoiler) {
    const supportMat = new THREE.MeshStandardMaterial({ color: 0x252b2e, metalness: 0.45, roughness: 0.35 });
    for (const side of [-1, 1]) {
      const support = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.08), supportMat);
      support.position.set(side * 0.59, 1.0, 1.84);
      root.add(support);
    }
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.09, 0.42), darkPaint);
    wing.position.set(0, 1.18, 1.86);
    root.add(wing);
  }

  for (const x of [-1, 1]) {
    for (const z of [-1.43, 1.43]) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.49, 0.07, 8, 20, Math.PI), darkPaint);
      arch.rotation.y = Math.PI / 2;
      arch.position.set(x * (config.width / 2 + 0.05), 0.42, z);
      root.add(arch);
    }
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.13, 1.9), darkPaint);
    skirt.position.set(x * (config.width / 2 + 0.04), 0.4, 0);
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.2, 12), alloy);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(x * 0.5, 0.45, config.length / 2 + 0.08);
    root.add(skirt, pipe);
  }

  const wheels = [];
  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.34, 24, 1);
  const hubGeo = new THREE.CylinderGeometry(0.225, 0.225, 0.365, 18, 1);
  const centerGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.38, 12, 1);
  for (const x of [-1, 1]) {
    for (const z of [-1.43, 1.43]) {
      const wheelGroup = new THREE.Group();
      wheelGroup.position.set(x * (config.width * 0.5 + 0.02), 0.42, z);
      const tire = new THREE.Mesh(wheelGeo, rubber);
      tire.rotation.z = Math.PI / 2;
      tire.castShadow = true;
      wheelGroup.add(tire);
      const hub = new THREE.Mesh(hubGeo, alloy);
      hub.rotation.z = Math.PI / 2;
      wheelGroup.add(hub);
      const center = new THREE.Mesh(centerGeo, darkPaint);
      center.rotation.z = Math.PI / 2;
      wheelGroup.add(center);
      // Five spokes as slim metallic bars around the wheel face.
      for (let spoke = 0; spoke < 5; spoke++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.31, 0.035), alloy);
        bar.position.set(x * 0.19, Math.cos(spoke * Math.PI * 2 / 5) * 0.105, Math.sin(spoke * Math.PI * 2 / 5) * 0.105);
        bar.rotation.x = spoke * Math.PI * 2 / 5;
        wheelGroup.add(bar);
      }
      wheelGroup.rotation.order = 'YXZ';
      root.add(wheelGroup);
      wheels.push({ group: wheelGroup, front: z < 0 });
    }
  }

  const underglow = new THREE.PointLight(config.paint, 0.16, 5.5, 2);
  underglow.position.set(0, 0.25, 0);
  root.add(underglow);
  root.userData.wheels = wheels;
  root.userData.headlampMaterial = headlamp;
  root.userData.taillampMaterial = taillamp;
  root.userData.config = config;
  const draco = new DRACOLoader().setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/');
  new GLTFLoader().setDRACOLoader(draco).load(config.url || `models/${config.id}.glb`, ({ scene: model }) => {
    const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
    if (size.x > size.z) model.rotation.y = Math.PI / 2;
    model.scale.setScalar(config.length / Math.max(size.x, size.z));
    const box = new THREE.Box3().setFromObject(model);
    const centre = box.getCenter(new THREE.Vector3());
    model.position.set(-centre.x, -box.min.y, -centre.z);
    model.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    root.clear();
    root.add(model);
    const body = model.getObjectByName('body'), glass = model.getObjectByName('glass');
    if (body) body.material = paint;
    if (glass) glass.material = new THREE.MeshPhysicalMaterial({ color: 0x8899a0, roughness: 0, transmission: 1 });
    root.userData.wheels = ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'].map((name, i) => {
      const group = model.getObjectByName(name);
      if (group) group.rotation.order = 'YXZ';
      return group && { group, front: i < 2 };
    }).filter(Boolean);
  }, undefined, () => { if (config.url) toast('CAR MODEL DID NOT LOAD'); });
  return root;
}

let playerCar = makeCar(carCatalog[state.selected]);
scene.add(playerCar);
playerCar.position.set(-25, terrainHeight(-25, 300) + 0.2, 300);

let mapIndex = 0;
const skyDome = createSky(scene);
const post = createPost(renderer, scene, camera);
const audio = createAudio();

// ---------- UI: car selection and menu ----------
function makeCarChoice(config, index, compact = false) {
  const button = document.createElement('button');
  button.className = 'car-choice' + (state.selected === index ? ' active' : '');
  button.dataset.carIndex = String(index);
  button.innerHTML = `<div class="car-swatch" style="background:linear-gradient(135deg, #${config.paint.toString(16).padStart(6,'0')}, #182630)"></div><strong>${config.short}</strong><small>${config.tag}</small>`;
  return button;
}
function renderStartCars() {
  const host = $('#start-cars');
  host.innerHTML = '';
  carCatalog.forEach((c, i) => host.appendChild(makeCarChoice(c, i, true)));
}
function renderGarage() {
  const host = $('#garage-cars');
  host.innerHTML = '';
  carCatalog.forEach((c, i) => {
    const button = document.createElement('button');
    button.className = 'garage-item' + (state.selected === i ? ' active' : '');
    button.innerHTML = `<span class="garage-color" style="background:#${c.paint.toString(16).padStart(6,'0')}"></span><span><strong>${c.name}</strong><small>${c.tag} · ${Math.round(c.maxSpeed * 3.6)} KM/H TOP SPEED*</small></span><em>${state.selected === i ? 'SELECTED' : 'SELECT'}</em>`;
    button.addEventListener('click', () => selectCar(i));
    host.appendChild(button);
  });
  $('#selected-label').textContent = `SELECTED: ${carCatalog[state.selected].short}`;
}
function selectCar(index) {
  state.selected = index;
  const oldPosition = playerCar.position.clone();
  const oldYaw = state.yaw;
  scene.remove(playerCar);
  playerCar.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  playerCar = makeCar(carCatalog[index]);
  playerCar.position.copy(oldPosition);
  playerCar.position.y = terrainHeight(oldPosition.x, oldPosition.z) + 0.2;
  playerCar.rotation.y = oldYaw;
  scene.add(playerCar);
  renderStartCars();
  renderGarage();
  toast(`${carCatalog[index].short} SELECTED`);
}
renderStartCars();
renderGarage();

$('#start-cars').addEventListener('click', (event) => {
  const button = event.target.closest('[data-car-index]');
  if (button) selectCar(Number(button.dataset.carIndex));
});
$('#start-driving').addEventListener('click', () => {
  state.running = true;
  state.paused = false;
  $('#start-screen').classList.add('hidden');
  toast('WELCOME TO SUNSET COAST');
});
$('#garage-btn').addEventListener('click', () => {
  if (state.running) state.paused = true;
  renderGarage();
  $('#garage-panel').classList.remove('hidden');
});
$('#garage-close').addEventListener('click', () => {
  $('#garage-panel').classList.add('hidden');
  state.paused = false;
});
$('#drive-selected').addEventListener('click', () => {
  $('#garage-panel').classList.add('hidden');
  state.paused = false;
  state.speed = Math.min(state.speed, 3);
});
$('#camera-btn').addEventListener('click', cycleCamera);
$('#time-btn').addEventListener('click', cycleTimePreset);
$('#cycle-btn').addEventListener('click', () => {
  state.cyclePaused = !state.cyclePaused;
  $('#cycle-btn').textContent = state.cyclePaused ? 'CYCLE: PAUSED' : 'CYCLE: AUTO';
  toast(state.cyclePaused ? 'DAY / NIGHT CYCLE PAUSED' : 'DAY / NIGHT CYCLE RESUMED');
});

let toastTimer = 0;
function toast(message) {
  const element = $('#toast');
  element.textContent = message;
  element.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => element.classList.remove('show'), 1550);
}

// ---------- Controls ----------
const keyMap = {
  ArrowUp: 'throttle', KeyW: 'throttle',
  ArrowDown: 'brake', KeyS: 'brake',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  ShiftLeft: 'boost', ShiftRight: 'boost',
  Space: 'handbrake'
};
window.addEventListener('keydown', (event) => {
  audio.start();
  if (event.code === 'KeyN') nextMap();
  if (event.code === 'KeyM') toast(audio.toggle() ? 'SOUND OFF' : 'SOUND ON');
  if (event.code === 'KeyR') { state.speed = 0; state.yaw = Math.PI / 2; playerCar.position.set(-25, 0, 300); }
  if (keyMap[event.code]) {
    input[keyMap[event.code]] = true;
    event.preventDefault();
  }
  if (event.code === 'KeyG') { if (!$('#garage-panel').classList.contains('hidden')) return; $('#garage-btn').click(); }
  if (event.code === 'KeyC') cycleCamera();
  if (event.code === 'KeyT') cycleTimePreset();
  if (event.code === 'Escape') {
    if (!$('#garage-panel').classList.contains('hidden')) $('#garage-close').click();
    else if (state.running) { state.paused = !state.paused; toast(state.paused ? 'PAUSED' : 'BACK ON THE ROAD'); }
  }
});
window.addEventListener('keyup', (event) => {
  if (keyMap[event.code]) input[keyMap[event.code]] = false;
});
window.addEventListener('blur', () => Object.keys(input).forEach(key => input[key] = false));

document.querySelectorAll('[data-control]').forEach((button) => {
  const control = button.dataset.control;
  const down = (event) => { event.preventDefault(); input[control] = true; button.setPointerCapture?.(event.pointerId); };
  const up = (event) => { event.preventDefault(); input[control] = false; };
  button.addEventListener('pointerdown', down);
  button.addEventListener('pointerup', up);
  button.addEventListener('pointercancel', up);
  button.addEventListener('lostpointercapture', up);
});

function cycleCamera() {
  state.cameraMode = (state.cameraMode + 1) % 2;
  toast(state.cameraMode ? 'HOOD CAMERA' : 'CHASE CAMERA');
}
function cycleTimePreset() {
  state.timeOfDay = (state.timeOfDay + 0.25) % 1;
  state.cyclePaused = true;
  $('#cycle-btn').textContent = 'CYCLE: PAUSED';
  toast(`TIME SET TO ${formatClock(state.timeOfDay)}`);
}
function formatClock(value) {
  const total = Math.floor(value * 24 * 60);
  const hours = Math.floor(total / 60) % 24;
  const minutes = total % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

// ---------- Driving physics ----------
function updateDriving(dt) {
  if (!state.running || state.paused || !$('#garage-panel').classList.contains('hidden')) return;
  const config = carCatalog[state.selected];
  const max = config.maxSpeed;
  const boostOn = input.boost && state.boost > 0.01 && input.throttle;
  let v = state.speed;
  if (input.throttle) v += (v < 0 ? 14 : config.acceleration * (boostOn ? 1.3 : 1) * Math.max(0, 1 - (v / (max * (boostOn ? 1.06 : 1))) ** 2)) * dt;
  if (input.brake) v -= (v > 0.3 ? 11 : 4) * dt;
  if (!input.throttle && !input.brake) v -= Math.sign(v) * Math.min(Math.abs(v), (0.5 + 0.0006 * v * v) * dt);
  if (input.handbrake) v -= Math.sign(v) * Math.min(Math.abs(v), 8 * dt);
  state.speed = clamp(v, -9, max * 1.06);
  state.boost = boostOn ? Math.max(0, state.boost - dt * 0.32) : Math.min(1, state.boost + dt * 0.11);

  const steer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  state.steer = lerp(state.steer || 0, steer, 1 - Math.exp(-dt * 8));
  const pace = Math.abs(state.speed);
  const grip = clamp(pace / 9, 0, 1) / (1 + pace / 38);
  state.yaw += state.steer * config.steering * 1.5 * grip * (input.handbrake ? 1.5 : 1) * dt;
  const forward = new THREE.Vector3(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
  playerCar.position.addScaledVector(forward, state.speed * dt);
  playerCar.position.y = terrainHeight(playerCar.position.x, playerCar.position.z) + 0.2;
  playerCar.rotation.y = state.yaw;
  playerCar.userData.taillampMaterial.emissiveIntensity = input.brake ? 4 : 1.1;

  const wheelSpin = -state.speed * dt * 1.8;
  for (const wheel of playerCar.userData.wheels) {
    wheel.group.rotation.x += wheelSpin;
    if (wheel.front) wheel.group.rotation.y = state.steer * 0.4;
  }
  const gear = state.speed < -0.2 ? 'R' : Math.min(7, Math.floor(state.speed / (max / 7)) + 1);
  $('#speed').textContent = String(Math.round(Math.abs(state.speed) * 3.6)).padStart(3, '0');
  $('#speed-fill').style.width = `${clamp(state.speed / max, 0, 1) * 100}%`;
  $('#gear').textContent = String(gear);
}

// ---------- Day/night cycle ----------
function updateTime(dt) {
  if (!state.cyclePaused) state.timeOfDay = (state.timeOfDay + dt / 360) % 1;
  const phase = state.timeOfDay * Math.PI * 2 - Math.PI / 2;
  const sunHeight = Math.sin(phase);
  const daylight = clamp((sunHeight + 0.18) / 1.18, 0, 1);
  const warm = clamp(1 - Math.abs(sunHeight) * 1.8, 0, 1);
  const sky = nightSky.clone().lerp(daySky, Math.pow(daylight, 0.72));
  if (warm > 0.01) sky.lerp(new THREE.Color(0xe89b6a), warm * 0.28);
  const theme = maps[mapIndex];
  skyDome.uniforms.zenith.value.set(0x050b1a).lerp(new THREE.Color(theme.zenith), daylight);
  skyDome.uniforms.horizon.value.set(0x12223a).lerp(new THREE.Color(theme.horizon), daylight).lerp(new THREE.Color(0xf08a55), warm * 0.5);
  skyDome.uniforms.day.value = daylight;
  sky.copy(skyDome.uniforms.horizon.value);
  scene.environmentIntensity = 0.12 + daylight * 0.45;
  scene.background.copy(sky);
  scene.fog.color.copy(sky);
  scene.fog.density = lerp(0.00165, 0.00072, daylight);
  hemi.intensity = lerp(0.27, 1.55, daylight);
  sunLight.intensity = lerp(0.12, 2.3, daylight);
  sunLight.color.setRGB(1, lerp(0.72, 0.94, daylight), lerp(0.55, 0.82, daylight));
  const orbit = state.timeOfDay * Math.PI * 2;
  sun.position.set(Math.cos(orbit) * 480, Math.max(-35, sunHeight * 430), Math.sin(orbit) * 260 - 150);
  moon.position.set(-sun.position.x * 0.9, Math.max(12, -sun.position.y), -sun.position.z);
  const dir = sun.position.clone().normalize();
  skyDome.uniforms.sunDir.value.copy(dir);
  dir.y = Math.max(0.25, dir.y);
  sunLight.position.copy(playerCar.position).addScaledVector(dir, 220);
  sunLight.target.position.copy(playerCar.position);
  sun.visible = daylight > 0.05;
  moon.visible = daylight < 0.55;
  starField.material.opacity = clamp((0.36 - daylight) * 2.1, 0, 0.9);
  playerCar.userData.headlampMaterial.emissiveIntensity = lerp(1.8, 0.15, daylight);
  $('#clock').textContent = formatClock(state.timeOfDay);
  $('#cycle-btn').textContent = state.cyclePaused ? 'CYCLE: PAUSED' : 'CYCLE: AUTO';
}

// ---------- Camera and minimap ----------
const cameraTarget = new THREE.Vector3();
const desiredCamera = new THREE.Vector3();
function updateCamera(dt) {
  const forward = new THREE.Vector3(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
  if (state.cameraMode === 0) {
    desiredCamera.set(
      playerCar.position.x - forward.x * 10,
      playerCar.position.y + 5.1,
      playerCar.position.z - forward.z * 10
    );
    cameraTarget.copy(playerCar.position).addScaledVector(forward, 4.2);
    cameraTarget.y += 1.25;
  } else {
    desiredCamera.copy(playerCar.position).addScaledVector(forward, 1.0);
    desiredCamera.y += 1.55;
    cameraTarget.copy(playerCar.position).addScaledVector(forward, 34);
    cameraTarget.y += 1.3;
  }
  camera.position.lerp(desiredCamera, state.cameraMode === 0 ? 1 - Math.exp(-dt * (5 + Math.abs(state.speed) * 0.25)) : 1);
  camera.lookAt(cameraTarget);
}

function worldToMap(x, z) {
  const range = 680;
  return { x: (x + range) / (range * 2) * minimap.width, y: (z + range) / (range * 2) * minimap.height };
}
function drawMinimap() {
  const w = minimap.width, h = minimap.height;
  mapCtx.clearRect(0, 0, w, h);
  mapCtx.fillStyle = 'rgba(6,18,24,.88)'; mapCtx.fillRect(0, 0, w, h);
  mapCtx.strokeStyle = 'rgba(134,170,145,.14)'; mapCtx.lineWidth = 1;
  for (let i = 1; i < 6; i++) { mapCtx.beginPath(); mapCtx.moveTo(i * w / 6, 0); mapCtx.lineTo(i * w / 6, h); mapCtx.stroke(); mapCtx.beginPath(); mapCtx.moveTo(0, i * h / 6); mapCtx.lineTo(w, i * h / 6); mapCtx.stroke(); }
  // Lake shape.
  const lake = worldToMap(-175, 25);
  mapCtx.fillStyle = 'rgba(37,126,148,.65)'; mapCtx.beginPath(); mapCtx.ellipse(lake.x, lake.y, 12, 8, -0.15, 0, Math.PI * 2); mapCtx.fill();
  for (const { route, sample } of roadSamples) {
    mapCtx.beginPath();
    sample.forEach((p, i) => { const m = worldToMap(p.x, p.z); if (i === 0) mapCtx.moveTo(m.x, m.y); else mapCtx.lineTo(m.x, m.y); });
    mapCtx.strokeStyle = 'rgba(229,231,211,.7)'; mapCtx.lineWidth = route.width > 15 ? 2.7 : 1.7; mapCtx.stroke();
  }
  const p = worldToMap(playerCar.position.x, playerCar.position.z);
  mapCtx.save(); mapCtx.translate(p.x, p.y); mapCtx.rotate(-state.yaw);
  mapCtx.fillStyle = '#b8f36a'; mapCtx.shadowColor = '#b8f36a'; mapCtx.shadowBlur = 8;
  mapCtx.beginPath(); mapCtx.moveTo(0, -6); mapCtx.lineTo(4.5, 5); mapCtx.lineTo(0, 3); mapCtx.lineTo(-4.5, 5); mapCtx.closePath(); mapCtx.fill();
  mapCtx.restore();
}

// ---------- Effects, maps, sound ----------
for (const s of [-1, 1]) { sunLight.shadow.camera[s < 0 ? 'left' : 'right'] = s * 80; sunLight.shadow.camera[s < 0 ? 'bottom' : 'top'] = s * 80; }
sunLight.shadow.camera.updateProjectionMatrix();
sunLight.shadow.normalBias = 0.05;
scene.add(sunLight.target);
const waves = { value: 0 };
water.material.onBeforeCompile = (shader) => {
  shader.uniforms.waves = waves;
  shader.fragmentShader = 'uniform float waves;\n' + shader.fragmentShader.replace('#include <normal_fragment_maps>',
    '#include <normal_fragment_maps>\n vec2 q = vViewPosition.xz; normal = normalize(normal + 0.12 * vec3(sin(q.x * .9 + waves * 2.), sin(q.y * .7 + waves), 0.));');
};
function nextMap(step = 1) {
  mapIndex = (mapIndex + step) % maps.length;
  const m = maps[mapIndex], low = new THREE.Color(m.low), high = new THREE.Color(m.high), colors = groundGeometry.attributes.color;
  for (let i = 0; i < positions.count; i++) {
    const c = low.clone().lerp(high, clamp((positions.getY(i) + 2) / 19, 0, 1));
    colors.setXYZ(i, c.r, c.g, c.b);
  }
  colors.needsUpdate = true;
  leafMat.color.set(m.leaf);
  water.material.color.set(m.water);
  if (step) toast(`MAP: ${m.name}`);
}
nextMap(0);
new RGBELoader().load('https://raw.githubusercontent.com/mrdoob/three.js/r170/examples/textures/equirectangular/venice_sunset_1k.hdr', (hdr) => {
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = hdr;
});
new THREE.ImageLoader().load('https://raw.githubusercontent.com/mrdoob/three.js/r170/examples/textures/terrain/grasslight-big.jpg', (image) => {
  const c = document.createElement('canvas'); c.width = c.height = 1024;
  const g = c.getContext('2d');
  g.filter = 'grayscale(1) brightness(1.9)';
  g.drawImage(image, 0, 0, 1024, 1024);
  ground.material.map.image = c;
  ground.material.map.dispose();
  ground.material.map.needsUpdate = true;
});
window.addEventListener('pointerdown', () => audio.start());
document.addEventListener('click', (e) => e.target.closest('button')?.blur());

// ---------- Runtime ----------
let previous = performance.now();
function animate(now) {
  const dt = Math.min(0.04, (now - previous) / 1000);
  previous = now;
  state.elapsed += dt;
  updateDriving(dt);
  updateTime(dt);
  updateCamera(dt);
  skyDome.mesh.position.copy(camera.position);
  skyDome.uniforms.time.value = waves.value = state.elapsed;
  const config = carCatalog[state.selected], pace = Math.abs(state.speed), gearSize = config.maxSpeed / 7;
  audio.update(dt, {
    active: state.running && !state.paused,
    rev: pace < 1 ? (input.throttle ? 0.3 : 0) : 0.2 + 0.8 * ((pace % gearSize) / gearSize),
    throttle: input.throttle, speed: pace / config.maxSpeed,
    skid: pace > 8 && (input.handbrake || (input.brake && state.speed > 8)),
    lake: clamp(1 - Math.hypot(playerCar.position.x + 175, playerCar.position.z - 25) / 220, 0, 1),
    night: skyDome.uniforms.day.value < 0.3,
  });
  if (state.running && !state.paused && $('#garage-panel').classList.contains('hidden')) drawMinimap();
  post.composer.render();
  requestAnimationFrame(animate);
}
updateTime(0);
drawMinimap();
requestAnimationFrame(animate);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
  renderer.setSize(window.innerWidth, window.innerHeight);
  post.resize();
});

// Keep a helpful message visible if WebGL cannot be initialized.
window.addEventListener('error', (event) => {
  if (String(event.message || '').toLowerCase().includes('webgl')) toast('WEBGL IS NOT AVAILABLE IN THIS BROWSER');
});
