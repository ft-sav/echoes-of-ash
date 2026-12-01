import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { createGameMenu } from './menu.js';
import { createGameUI } from './ui.js';
import {
  buildWorld,
  createAsciiRockTexture,
  getWalkableY,
  isInWater,
  isInDeepSnow,
  isInTempleArena,
  getBiomeWeights,
  getAreaInfo,
  WORLD_HALF,
  WATERFALL_POOL,
  SNOW_SPAWN,
  SHELTER_POS,
  SHELTER_LOOT_POS,
  SNOW_MONUMENT_POS,
  GATE_POS,
  VILLAGE_CENTER,
  WEST_GATE_POS,
  BLACKSMITH_POS,
  HERBALIST_POS,
  TAVERN_KEEPER_POS,
  CALDERA_POS,
  JUNGLE_RUINS_POS,
  DESERT_ENTRANCE_POS,
  TEMPLE_ARENA_CENTER,
  TEMPLE_ARENA_HALF,
} from './world.js';

// =========================================================
// 1. HYBRID ASCII POST-PROCESSING SHADER
// =========================================================
const CHARS = " .'`,-:;~=+*!ivco08Q#MW%@";

function createAsciiPass(width, height, cellW = 5.5, cellH = 9.0) {
  const cw = 28, ch = 44;
  const canvas = document.createElement('canvas');
  canvas.width = cw * CHARS.length;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 36px "Consolas", "Courier New", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < CHARS.length; i++) ctx.fillText(CHARS[i], i * cw + cw / 2, ch / 2 + 1);
  const atlas = new THREE.CanvasTexture(canvas);
  atlas.minFilter = atlas.magFilter = THREE.LinearFilter;

  return new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      tAtlas: { value: atlas },
      uResolution: { value: new THREE.Vector2(width, height) },
      uCellSize: { value: new THREE.Vector2(cellW, cellH) },
      uCharCount: { value: CHARS.length },
      uFlash: { value: 0.0 },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform sampler2D tAtlas;
      uniform vec2 uResolution; uniform vec2 uCellSize;
      uniform float uCharCount; uniform float uFlash;
      varying vec2 vUv;
      vec3 sampleSrgb(vec2 uv){ vec3 lin = texture2D(tDiffuse, clamp(uv, vec2(0.001), vec2(0.999))).rgb; return pow(max(lin, vec3(0.0)), vec3(0.454545)); }
      float getLum(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
      void main(){
        vec2 grid = max(floor(uResolution / uCellSize), vec2(1.0));
        vec2 stepUv = vec2(1.0) / grid;
        vec2 cellUv = (floor(vUv * grid) + vec2(0.5)) / grid;
        vec2 localUv = fract(vUv * grid);
        vec3 rawCol = sampleSrgb(vUv); float rawLum = getLum(rawCol);
        vec3 cellCol = sampleSrgb(cellUv); float cellLum = getLum(cellCol);
        float edge = clamp((abs(getLum(sampleSrgb(cellUv - vec2(stepUv.x,0.0))) - getLum(sampleSrgb(cellUv + vec2(stepUv.x,0.0)))) +
                            abs(getLum(sampleSrgb(cellUv + vec2(0.0,stepUv.y))) - getLum(sampleSrgb(cellUv - vec2(0.0,stepUv.y))))) * 1.85, 0.0, 0.5);
        float density = clamp(pow(smoothstep(0.025, 0.88, cellLum * 1.25), 0.72) + edge * 0.75, 0.0, 0.999);
        float charIndex = floor(density * uCharCount);
        float glyph = texture2D(tAtlas, vec2((charIndex + localUv.x) / uCharCount, localUv.y)).r;
        vec3 glyphInk = (mix(vec3(cellLum), cellCol, 0.75) * 1.5 + vec3(0.08)) * glyph;
        vec3 finalColor = rawCol * 0.68 + glyphInk * clamp(0.42 + edge * 0.95 + smoothstep(0.18, 0.75, cellLum) * 0.45, 0.0, 1.0) * 0.82;
        finalColor = mix(finalColor, rawCol * 1.15 + glyphInk * 0.35, smoothstep(0.68, 0.98, rawLum));
        vec2 bOff = stepUv * 1.8;
        vec3 glow = max(sampleSrgb(vUv+vec2(bOff.x,0.0))-vec3(0.62),0.0) + max(sampleSrgb(vUv-vec2(bOff.x,0.0))-vec3(0.62),0.0) +
                    max(sampleSrgb(vUv+vec2(0.0,bOff.y))-vec3(0.62),0.0) + max(sampleSrgb(vUv-vec2(0.0,bOff.y))-vec3(0.62),0.0);
        finalColor += glow * 0.3;
        finalColor *= smoothstep(0.95, 0.32, distance(vUv, vec2(0.5)));
        gl_FragColor = vec4(mix(finalColor, vec3(1.0), uFlash), 1.0);
      }
    `,
  });
}

// =========================================================
// 2. RENDERER, SCENE, LIGHTING & POOLED VFX
// =========================================================
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
const dpr = Math.min(window.devicePixelRatio, 1.25);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(dpr);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05090e);
scene.fog = new THREE.Fog(0x060b12, 42, 102);

const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.5, 220);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const asciiPass = createAsciiPass(window.innerWidth * dpr, window.innerHeight * dpr, 5.5, 9.0);
composer.addPass(asciiPass);

scene.add(new THREE.HemisphereLight(0x88bef0, 0x102418, 0.94));
const moonLight = new THREE.DirectionalLight(0xcce4ff, 2.25);
moonLight.castShadow = true;
moonLight.shadow.mapSize.set(1024, 1024);
moonLight.shadow.camera.near = 2; moonLight.shadow.camera.far = 85;
moonLight.shadow.camera.left = -26; moonLight.shadow.camera.right = 26;
moonLight.shadow.camera.top = 26; moonLight.shadow.camera.bottom = -26;
moonLight.shadow.bias = -0.0005;
scene.add(moonLight, moonLight.target);

const orbLightPool = Array.from({ length: 2 }, () => {
  const pl = new THREE.PointLight(0xff5511, 0, 11, 1.2);
  pl.position.set(0, -50, 0);
  scene.add(pl);
  return pl;
});

// 3D Unlock Showcase Stage
const showcaseStage = new THREE.Group();
showcaseStage.visible = false;
const showcaseLight = new THREE.PointLight(0xfff0d4, 18, 12, 1.2);
showcaseLight.position.set(1.5, 2.0, 2.5);
showcaseStage.add(showcaseLight);
const showcasePedestal = new THREE.Group();
showcaseStage.add(showcasePedestal);
scene.add(showcaseStage);

const world = buildWorld(scene);

// 220-Slot Instanced Particle Pool
const dummy = new THREE.Object3D();
const tmpCol = new THREE.Color(0xffffff);
const MAX_PARTS = 220;
const partMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 0.18, 0.18), new THREE.MeshBasicMaterial({ color: 0xffffff }), MAX_PARTS);
partMesh.frustumCulled = false;
for (let i = 0; i < MAX_PARTS; i++) { dummy.scale.setScalar(0); dummy.updateMatrix(); partMesh.setMatrixAt(i, dummy.matrix); partMesh.setColorAt(i, tmpCol); }
partMesh.instanceMatrix.needsUpdate = true; partMesh.instanceColor.needsUpdate = true;
scene.add(partMesh);

const partData = Array.from({ length: MAX_PARTS }, () => ({
  active: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), rot: new THREE.Vector3(),
  life: 0, maxLife: 0.5, gravity: 15, bounce: false, scale: 1,
}));
let partCursor = 0;

function spawnParticles(pos, hex, count = 12, opts = {}) {
  const { spread = 8, upMin = 1.5, upRand = 4.5, gravity = 15, life = 0.5, bounce = false, scale = 1.0 } = opts;
  tmpCol.setHex(hex);
  for (let i = 0; i < count; i++) {
    const idx = partCursor; partCursor = (partCursor + 1) % MAX_PARTS;
    const p = partData[idx];
    p.active = true;
    p.pos.set(pos.x + (Math.random() - 0.5) * 0.45, Math.max(pos.y, 0.25) + Math.random() * 0.5, pos.z + (Math.random() - 0.5) * 0.45);
    p.vel.set((Math.random() - 0.5) * spread, upMin + Math.random() * upRand, (Math.random() - 0.5) * spread);
    p.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    p.maxLife = life * (0.75 + Math.random() * 0.45); p.life = p.maxLife;
    p.gravity = gravity; p.bounce = bounce; p.scale = scale;
    partMesh.setColorAt(idx, tmpCol);
  }
  partMesh.instanceColor.needsUpdate = true;
}

const soulPool = Array.from({ length: 5 }, () => {
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), new THREE.MeshBasicMaterial({ color: 0xc8f5ff, transparent: true, opacity: 0.85 }));
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.75, 6), new THREE.MeshBasicMaterial({ color: 0x88d8ff, transparent: true, opacity: 0.5 }));
  tail.rotation.x = Math.PI; tail.position.y = -0.45;
  g.add(core, tail); g.visible = false; scene.add(g);
  return { g, core, tail, active: false, life: 0, maxLife: 1.35, baseX: 0, baseZ: 0, phase: 0 };
});
function spawnSoulRise(pos) {
  const s = soulPool.find((x) => !x.active) || soulPool[0];
  s.active = true; s.life = s.maxLife = 1.35; s.baseX = pos.x; s.baseZ = pos.z; s.phase = Math.random() * 6;
  s.g.position.set(pos.x, pos.y + 1.0, pos.z); s.g.visible = true;
}

const vfxRingPool = Array.from({ length: 10 }, () => {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.75, 1.0, 28), new THREE.MeshBasicMaterial({ color: 0x66ffdd, side: THREE.DoubleSide, transparent: true, opacity: 0 }));
  m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m);
  return { m, active: false, life: 0, maxLife: 0.45, maxScale: 3.5 };
});
function spawnExpandingRing(pos, hex, maxScale = 3.2, duration = 0.45) {
  const r = vfxRingPool.find((x) => !x.active) || vfxRingPool[0];
  r.active = true; r.life = r.maxLife = duration; r.maxScale = maxScale;
  r.m.material.color.setHex(hex); r.m.position.set(pos.x, pos.y + 0.16, pos.z); r.m.scale.setScalar(0.35); r.m.visible = true;
}

const healPillar = new THREE.Mesh(
  new THREE.CylinderGeometry(0.95, 1.1, 13, 12, 1, true),
  new THREE.MeshBasicMaterial({ color: 0x77ffdd, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
);
healPillar.visible = false; scene.add(healPillar);
let healPillarTimer = 0;

const afterimagePool = Array.from({ length: 5 }, () => {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0x66ffdd, transparent: true, opacity: 0, depthWrite: false });
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.32, 0.95, 6), mat); torso.position.y = 1.15;
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.48, 6), mat); head.position.y = 1.88;
  g.add(torso, head); g.visible = false; scene.add(g);
  return { g, mat, active: false, life: 0, maxLife: 0.28 };
});
let afterimageCursor = 0;
function spawnAfterimage(pos, yaw) {
  const a = afterimagePool[afterimageCursor]; afterimageCursor = (afterimageCursor + 1) % afterimagePool.length;
  a.active = true; a.life = a.maxLife = 0.28; a.g.position.copy(pos); a.g.rotation.y = yaw; a.mat.opacity = 0.5; a.g.visible = true;
}

const hazardPool = Array.from({ length: 16 }, () => {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.65, 22), new THREE.MeshBasicMaterial({ color: 0x66ddff, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.14;
  const spike = new THREE.Mesh(new THREE.ConeGeometry(0.85, 3.8, 6), new THREE.MeshStandardMaterial({ color: 0x88e8ff, emissive: 0x226688, roughness: 0.3 }));
  spike.position.y = -2.2;
  g.add(ring, spike); g.visible = false; scene.add(g);
  return { g, ring, spike, active: false, timer: 0, maxTimer: 1.0, burstTimer: 0, radius: 2.1, dmg: 18, hex: 0x66ddff };
});
function spawnHazard(x, z, delay, radius, dmg, hex) {
  const h = hazardPool.find((s) => !s.active);
  if (!h) return;
  h.active = true; h.timer = h.maxTimer = delay; h.burstTimer = 0; h.radius = radius; h.dmg = dmg; h.hex = hex;
  h.ring.material.color.setHex(hex); h.ring.scale.setScalar(radius / 1.65); h.ring.visible = true;
  h.spike.material.color.setHex(hex); h.spike.material.emissive.setHex(hex); h.spike.material.emissiveIntensity = 0.45;
  h.spike.position.y = -2.4;
  h.g.position.set(x, getWalkableY(x, z), z); h.g.visible = true;
}

// Smooth Floating 3D Objective Direction Arrow (hides during boss fights)
const objArrowGroup = new THREE.Group();
const objArrowHead = new THREE.Mesh(
  new THREE.ConeGeometry(0.28, 0.72, 4),
  new THREE.MeshBasicMaterial({ color: 0xffe07d, transparent: true, opacity: 0.88 })
);
objArrowHead.rotation.x = Math.PI / 2;
objArrowHead.position.z = 2.25;
const objArrowGlow = new THREE.Mesh(
  new THREE.ConeGeometry(0.18, 0.45, 4),
  new THREE.MeshBasicMaterial({ color: 0x66ffee, transparent: true, opacity: 0.75 })
);
objArrowGlow.rotation.x = Math.PI / 2;
objArrowGlow.position.z = 1.82;
objArrowGroup.add(objArrowHead, objArrowGlow);
objArrowGroup.visible = false;
scene.add(objArrowGroup);
let objArrowYaw = 0;

// =========================================================
// 3. WARHORSE & AUTHENTIC MEDIEVAL KNIGHT
// =========================================================
function createWarhorse(x, z) {
  const root = new THREE.Group();
  root.position.set(x, getWalkableY(x, z), z);
  const bodyPivot = new THREE.Group(); root.add(bodyPivot);
  const coatMat = new THREE.MeshStandardMaterial({ map: createAsciiRockTexture(), color: 0x8e99a6, roughness: 0.55, metalness: 0.2 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x232830, roughness: 0.8 });
  const saddleMat = new THREE.MeshStandardMaterial({ color: 0x5c2424, roughness: 0.7 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.88, 2.25), coatMat); torso.position.set(0, 1.48, 0); torso.castShadow = true;
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.54, 10, 10), coatMat); chest.position.set(0, 1.48, 0.92);
  const rump = new THREE.Mesh(new THREE.SphereGeometry(0.56, 10, 10), coatMat); rump.position.set(0, 1.5, -0.92);
  const saddle = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.22, 0.82), saddleMat); saddle.position.set(0, 1.96, -0.05);
  bodyPivot.add(torso, chest, rump, saddle);

  const neckPivot = new THREE.Group(); neckPivot.position.set(0, 1.65, 0.98); bodyPivot.add(neckPivot);
  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.15, 0.56), coatMat); neck.position.set(0, 0.45, 0.24); neck.rotation.x = 0.46;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.92), coatMat); head.position.set(0, 0.92, 0.68); head.rotation.x = 0.28;
  const earL = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.28, 4), coatMat); earL.position.set(-0.14, 1.22, 0.46);
  const earR = earL.clone(); earR.position.x = 0.14;
  neckPivot.add(neck, head, earL, earR);

  function makeLeg(lx, lz) {
    const hip = new THREE.Group(); hip.position.set(lx, 1.22, lz);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.68, 0.26), coatMat); upper.position.y = -0.32; hip.add(upper);
    const knee = new THREE.Group(); knee.position.set(0, -0.64, 0);
    const lower = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.6, 0.2), coatMat); lower.position.y = -0.28;
    const hoof = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.26), darkMat); hoof.position.set(0, -0.56, 0.03);
    knee.add(lower, hoof); hip.add(knee); bodyPivot.add(hip);
    return { hip, knee };
  }
  const legs = { fl: makeLeg(-0.34, 0.85), fr: makeLeg(0.34, 0.85), bl: makeLeg(-0.34, -0.88), br: makeLeg(0.34, -0.88) };

  const strands = [], N = 6;
  for (let i = 0; i < 14; i++) {
    const u = i / 13;
    const nodes = Array.from({ length: N }, (_, k) => ({ pos: new THREE.Vector3(x, 2 - k * 0.14, z - k * 0.14), prev: new THREE.Vector3(x, 2 - k * 0.14, z - k * 0.14) }));
    strands.push({ parent: neckPivot, anchor: new THREE.Vector3((Math.random() - 0.5) * 0.22, 0.15 + u * 0.9, -0.05 + u * 0.45), segLen: 0.18, width: 0.11, nodes, phase: Math.random() * 10 });
  }
  for (let i = 0; i < 18; i++) {
    const nodes = Array.from({ length: N }, (_, k) => ({ pos: new THREE.Vector3(x, 1.65 - k * 0.22, z - 1.35 - k * 0.2), prev: new THREE.Vector3(x, 1.65 - k * 0.22, z - 1.35 - k * 0.2) }));
    strands.push({ parent: bodyPivot, anchor: new THREE.Vector3((Math.random() - 0.5) * 0.24, 1.65 + (Math.random() - 0.5) * 0.16, -1.35), segLen: 0.25, width: 0.15, nodes, phase: Math.random() * 10 });
  }
  const hairPositions = new Float32Array(strands.length * (N - 1) * 6 * 3);
  const hairGeo = new THREE.BufferGeometry();
  hairGeo.setAttribute('position', new THREE.BufferAttribute(hairPositions, 3));
  const hairMesh = new THREE.Mesh(hairGeo, new THREE.MeshBasicMaterial({ color: 0xf2f7ff, side: THREE.DoubleSide, transparent: true, opacity: 0.92 }));
  hairMesh.frustumCulled = false; scene.add(hairMesh);

  const seatPivot = new THREE.Group(); seatPivot.position.set(0, 1.55, -0.05); bodyPivot.add(seatPivot);
  return { root, bodyPivot, neckPivot, seatPivot, legs, strands, hairGeo, hairPositions, hairMesh, saddleMat, yaw: 0, speed: 0, bank: 0, gaitPhase: 0, calling: false };
}

const _anchorWorld = new THREE.Vector3(), _dir = new THREE.Vector3(), _side = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0), _backDir = new THREE.Vector3(), _worldQuat = new THREE.Quaternion(), _tmpPos = new THREE.Vector3();

function updateHorseHair(horse, dt, t, windX, windZ) {
  if (!horse.root.visible) { horse.hairMesh.visible = false; return; }
  horse.hairMesh.visible = true;
  horse.root.updateMatrixWorld(true);
  const posArr = horse.hairPositions; let ptr = 0;
  const gallopKick = Math.min(horse.speed / 14, 1.0);
  for (let s = 0; s < horse.strands.length; s++) {
    const st = horse.strands[s];
    _anchorWorld.copy(st.anchor).applyMatrix4(st.parent.matrixWorld);
    if (st.nodes[0].pos.distanceTo(_anchorWorld) > 6) st.nodes.forEach((n) => { n.pos.copy(_anchorWorld); n.prev.copy(_anchorWorld); });
    st.nodes[0].pos.copy(_anchorWorld); st.nodes[0].prev.copy(_anchorWorld);
    for (let k = 1; k < st.nodes.length; k++) {
      const n = st.nodes[k];
      const vx = (n.pos.x - n.prev.x) * 0.84, vy = (n.pos.y - n.prev.y) * 0.84, vz = (n.pos.z - n.prev.z) * 0.84;
      n.prev.copy(n.pos);
      const fl = Math.sin(t * (7 + gallopKick * 10) + st.phase + k * 0.7);
      n.pos.x += vx + (windX * 4.5 + fl * (2.2 + gallopKick * 4.5)) * dt * dt;
      n.pos.y += vy + (-7.5 + gallopKick * 2.2) * dt * dt;
      n.pos.z += vz + (windZ * 4.5 + fl * 1.8) * dt * dt;
    }
    for (let iter = 0; iter < 2; iter++) {
      for (let k = 1; k < st.nodes.length; k++) {
        const a = st.nodes[k - 1].pos, b = st.nodes[k].pos;
        _dir.subVectors(b, a); const d = _dir.length() || 0.001; b.sub(_dir.multiplyScalar((d - st.segLen) / d));
      }
    }
    for (let k = 0; k < st.nodes.length - 1; k++) {
      const a = st.nodes[k].pos, b = st.nodes[k + 1].pos;
      _dir.subVectors(b, a).normalize(); _side.crossVectors(_dir, _up);
      if (_side.lengthSq() < 0.01) _side.set(1, 0, 0); else _side.normalize();
      const w0 = st.width * (1 - k / st.nodes.length), w1 = st.width * (1 - (k + 1) / st.nodes.length);
      posArr[ptr++] = a.x - _side.x * w0; posArr[ptr++] = a.y; posArr[ptr++] = a.z - _side.z * w0;
      posArr[ptr++] = a.x + _side.x * w0; posArr[ptr++] = a.y; posArr[ptr++] = a.z + _side.z * w0;
      posArr[ptr++] = b.x + _side.x * w1; posArr[ptr++] = b.y; posArr[ptr++] = b.z + _side.z * w1;
      posArr[ptr++] = a.x - _side.x * w0; posArr[ptr++] = a.y; posArr[ptr++] = a.z - _side.z * w0;
      posArr[ptr++] = b.x + _side.x * w1; posArr[ptr++] = b.y; posArr[ptr++] = b.z + _side.z * w1;
      posArr[ptr++] = b.x - _side.x * w1; posArr[ptr++] = b.y; posArr[ptr++] = b.z - _side.z * w1;
    }
  }
  horse.hairGeo.attributes.position.needsUpdate = true;
}

function buildWeaponModel(id) {
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xd0deec, roughness: 0.26, metalness: 0.72 });
  const darkSteel = new THREE.MeshStandardMaterial({ color: 0x2b3542, roughness: 0.45, metalness: 0.58 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9a84c, roughness: 0.3, metalness: 0.8 });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x4a2f22, roughness: 0.85 });
  const g = new THREE.Group();

  if (id === 'sword') {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.34, 6), leatherMat); grip.position.y = -0.06;
    const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), brassMat); pommel.position.y = -0.24;
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.075, 0.11), brassMat); guard.position.y = 0.12;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.32, 0.045), steelMat); blade.position.y = 0.82;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.28, 4), steelMat); tip.position.y = 1.62; tip.rotation.y = Math.PI / 4;
    g.add(grip, pommel, guard, blade, tip);
  } else if (id === 'legend_sword') {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 0.36, 6), leatherMat); grip.position.y = -0.06;
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 0.13), brassMat); guard.position.y = 0.12;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.54, 0.05), new THREE.MeshStandardMaterial({ color: 0xffe8b0, metalness: 0.85, roughness: 0.18 })); blade.position.y = 0.94;
    const rune = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.42, 0.025), new THREE.MeshBasicMaterial({ color: 0x66ffee, transparent: true, opacity: 0.65 })); rune.position.y = 0.94;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.34, 4), brassMat); tip.position.y = 1.88; tip.rotation.y = Math.PI / 4;
    g.add(grip, guard, blade, rune, tip);
  } else if (id === 'frostcleaver') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 1.65, 6), darkSteel); shaft.position.y = 0.68;
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.82, 0.09), new THREE.MeshStandardMaterial({ color: 0x8be9ff, emissive: 0x226688, metalness: 0.6, roughness: 0.25 }));
    edge.position.set(0.16, 1.32, 0);
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), new THREE.MeshBasicMaterial({ color: 0xaaf6ff })); crystal.position.set(0, 1.66, 0);
    g.add(shaft, edge, crystal);
  } else if (id === 'khopesh') {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.34, 6), leatherMat); grip.position.y = -0.06;
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.8, 0.05), brassMat); stem.position.y = 0.48;
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.075, 6, 10, Math.PI * 0.95), new THREE.MeshStandardMaterial({ color: 0xffb347, emissive: 0x663000, metalness: 0.75, roughness: 0.25 }));
    hook.position.set(0.26, 1.2, 0); hook.rotation.z = -Math.PI * 0.45;
    g.add(grip, stem, hook);
  } else if (id === 'bow') {
    const limb = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.045, 6, 14, Math.PI), leatherMat);
    limb.rotation.z = -Math.PI / 2; limb.rotation.y = Math.PI / 2;
    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.34, 4), new THREE.MeshBasicMaterial({ color: 0xe6eff5 }));
    str.position.z = -0.02;
    g.add(limb, str);
  } else if (id === 'crossbow') {
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.92), leatherMat);
    const prod = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.04, 6, 12, Math.PI), brassMat);
    prod.rotation.x = Math.PI / 2; prod.position.z = 0.32;
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.82), new THREE.MeshBasicMaterial({ color: 0x66ffee }));
    rail.position.set(0, 0.08, 0.08);
    g.add(stock, prod, rail);
  } else if (id === 'elixir') {
    const flask = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 10), new THREE.MeshBasicMaterial({ color: 0x55ffbb }));
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.36, 8), brassMat); neck.position.y = 0.48;
    const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.16, 8), leatherMat); cork.position.y = 0.72;
    g.add(flask, neck, cork);
  } else if (id === 'charm') {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.09, 8, 20), brassMat);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), new THREE.MeshBasicMaterial({ color: 0x66ffee }));
    g.add(ring, gem);
  } else if (id === 'relic') {
    const crys = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), new THREE.MeshBasicMaterial({ color: 0xffe07d }));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.06, 6, 18), brassMat);
    ring.rotation.x = Math.PI / 2;
    g.add(crys, ring);
  } else if (id === 'armor' || id === 'legend_armor') {
    const isLeg = id === 'legend_armor';
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.34, 0.74, 8), isLeg ? brassMat : steelMat);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.1, 0.56), isLeg ? new THREE.MeshBasicMaterial({ color: 0x66ffee }) : brassMat);
    trim.position.y = 0.24;
    const helm = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.52, 8), isLeg ? brassMat : steelMat); helm.position.y = 0.72;
    const pL = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 8), isLeg ? brassMat : steelMat); pL.position.set(-0.52, 0.25, 0);
    const pR = pL.clone(); pR.position.x = 0.52;
    g.add(plate, trim, helm, pL, pR);
  }
  return g;
}

function createKnight() {
  const group = new THREE.Group();
  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  const tunicMat = new THREE.MeshStandardMaterial({ color: 0x3b4954, roughness: 0.88 });
  const tabardMat = new THREE.MeshStandardMaterial({ color: 0x7c1f2e, roughness: 0.82 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd4b296, roughness: 0.8 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xc8d6e4, roughness: 0.26, metalness: 0.72 });
  const mailMat = new THREE.MeshStandardMaterial({ color: 0x4a5562, roughness: 0.55, metalness: 0.5 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a448, roughness: 0.3, metalness: 0.78 });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x452b1f, roughness: 0.85 });
  const legendRuneMat = new THREE.MeshBasicMaterial({ color: 0x66ffee });

  function makeLeg(lx) {
    const leg = new THREE.Group(); leg.position.set(lx, 0.78, 0);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.12, 0.42, 7), mailMat); thigh.position.y = -0.2;
    const knee = new THREE.Mesh(new THREE.DodecahedronGeometry(0.13, 0), steelMat); knee.position.set(0, -0.4, 0.06);
    const greave = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.38, 7), steelMat); greave.position.y = -0.58;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.34), leatherMat); boot.position.set(0, -0.73, 0.05);
    leg.add(thigh, knee, greave, boot); bodyPivot.add(leg);
    return { leg, knee, greave };
  }
  const L = makeLeg(-0.2), R = makeLeg(0.2);

  const torsoBase = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.31, 0.72, 8), tunicMat); torsoBase.position.y = 1.18; torsoBase.castShadow = true;
  const bareHead = new THREE.Mesh(new THREE.SphereGeometry(0.23, 8, 8), skinMat); bareHead.position.y = 1.82;
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.245, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.58), new THREE.MeshStandardMaterial({ color: 0x221d1a })); hairCap.position.y = 1.85;
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.12, 8), leatherMat); belt.position.y = 0.88;
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.08), brassMat); buckle.position.set(0, 0.88, 0.35);
  bodyPivot.add(torsoBase, bareHead, hairCap, belt, buckle);

  const leftArmPivot = new THREE.Group(); leftArmPivot.position.set(-0.46, 1.42, 0);
  const armLSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.095, 0.56, 7), tunicMat); armLSleeve.position.y = -0.25;
  const handL = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 6), skinMat); handL.position.y = -0.56;
  const armLPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.11, 0.34, 7), steelMat); armLPlate.position.y = -0.36;
  leftArmPivot.add(armLSleeve, handL, armLPlate); bodyPivot.add(leftArmPivot);

  const weaponPivot = new THREE.Group(); weaponPivot.position.set(0.46, 1.42, 0.04);
  const armRSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.095, 0.56, 7), tunicMat); armRSleeve.position.y = -0.25;
  const handR = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 6), skinMat); handR.position.y = -0.56;
  const armRPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.11, 0.34, 7), steelMat); armRPlate.position.y = -0.36;
  weaponPivot.add(armRSleeve, handR, armRPlate); bodyPivot.add(weaponPivot);

  const steelArmorGroup = new THREE.Group();
  const cuirass = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.32, 0.64, 8), steelMat); cuirass.scale.set(1.06, 1.0, 0.78); cuirass.position.y = 1.28; cuirass.castShadow = true;
  const surcoatFront = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.56, 0.08), tabardMat); surcoatFront.position.set(0, 0.72, 0.31);
  const surcoatBack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.58, 0.08), tabardMat); surcoatBack.position.set(0, 0.72, -0.31);
  const gorget = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.16, 8), brassMat); gorget.position.y = 1.62;
  const pauldronL = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.65), steelMat); pauldronL.position.set(-0.48, 1.48, 0); pauldronL.rotation.z = 0.35;
  const pauldronR = pauldronL.clone(); pauldronR.position.x = 0.48; pauldronR.rotation.z = -0.35;
  const helmDome = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.27, 0.44, 8), steelMat); helmDome.position.y = 1.88;
  const helmPeak = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.24, 8), steelMat); helmPeak.position.y = 2.21;
  const helmBrow = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.03, 6, 14), brassMat); helmBrow.rotation.x = Math.PI / 2; helmBrow.position.y = 1.96;
  const visorH = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.055, 0.07), new THREE.MeshBasicMaterial({ color: 0x0b1015 })); visorH.position.set(0, 1.9, 0.24);
  const visorV = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.07), new THREE.MeshBasicMaterial({ color: 0x0b1015 })); visorV.position.set(0, 1.79, 0.24);
  const plume = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.48, 5), tabardMat); plume.position.set(0, 2.34, -0.14); plume.rotation.x = -0.75;
  steelArmorGroup.add(cuirass, surcoatFront, surcoatBack, gorget, pauldronL, pauldronR, helmDome, helmPeak, helmBrow, visorH, visorV, plume);
  bodyPivot.add(steelArmorGroup);

  const legendGroup = new THREE.Group();
  const crownHalo = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.03, 6, 20), brassMat); crownHalo.rotation.x = Math.PI / 2; crownHalo.position.y = 2.46;
  const runeChest = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), legendRuneMat); runeChest.scale.set(0.9, 1.3, 0.35); runeChest.position.set(0, 1.32, 0.35);
  const wingL = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.62, 4), brassMat); wingL.position.set(-0.62, 1.72, -0.1); wingL.rotation.z = 0.72;
  const wingR = wingL.clone(); wingR.position.x = 0.62; wingR.rotation.z = -0.72;
  const legOrb1 = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), legendRuneMat);
  const legOrb2 = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), new THREE.MeshBasicMaterial({ color: 0xffcf66 }));
  legendGroup.add(crownHalo, runeChest, wingL, wingR, legOrb1, legOrb2);
  bodyPivot.add(legendGroup);

  const weaponMeshes = {};
  ['sword', 'legend_sword', 'frostcleaver', 'khopesh', 'bow', 'crossbow'].forEach((id) => {
    const wm = buildWeaponModel(id);
    if (id === 'bow' || id === 'crossbow') wm.position.set(0, -0.45, 0.36);
    else { wm.position.set(0, -0.52, 0.16); wm.rotation.x = Math.PI * 0.44; }
    weaponPivot.add(wm); weaponMeshes[id] = wm;
  });

  const slashArc = new THREE.Mesh(
    new THREE.RingGeometry(1.05, 2.35, 18, 1, -Math.PI * 0.42, Math.PI * 0.84),
    new THREE.MeshBasicMaterial({ color: 0xaaf5ff, side: THREE.DoubleSide, transparent: true, opacity: 0, depthWrite: false })
  );
  slashArc.rotation.x = -Math.PI / 2; slashArc.position.set(0, 1.15, 0.35);
  const playerLight = new THREE.PointLight(0xaad8ff, 12, 12, 1.2); playerLight.position.set(0, 2.5, 0.5);
  group.add(slashArc, playerLight);

  const cols = 4, rows = 6, capeAnchors = [], capeNodes = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const u = c / (cols - 1) - 0.5;
      if (r === 0) capeAnchors.push(new THREE.Vector3(u * 0.72, 1.54, -0.28));
      const p = new THREE.Vector3(u * 0.72, 1.54 - r * 0.22, -0.28 - r * 0.08);
      capeNodes.push({ pos: p.clone(), prev: p.clone() });
    }
  }
  const capeIndices = [];
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) { const a = r * cols + c; capeIndices.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1); }
  const capePositions = new Float32Array(cols * rows * 3);
  const capeGeo = new THREE.BufferGeometry();
  capeGeo.setAttribute('position', new THREE.BufferAttribute(capePositions, 3)); capeGeo.setIndex(capeIndices);
  const capeMat = new THREE.MeshStandardMaterial({ color: 0xb82438, roughness: 0.78, side: THREE.DoubleSide });
  const capeMesh = new THREE.Mesh(capeGeo, capeMat); capeMesh.frustumCulled = false; capeMesh.castShadow = true; scene.add(capeMesh);

  return {
    group, bodyPivot, leftLeg: L.leg, rightLeg: R.leg, leftArmPivot, weaponPivot,
    armorPlates: [L.knee, L.greave, R.knee, R.greave, armLPlate, armRPlate],
    bareHead, hairCap, steelArmorGroup, legendGroup, crownHalo, legOrb1, legOrb2,
    slashArc, weaponMeshes, armorMats: [tunicMat, steelMat, mailMat, brassMat, tabardMat],
    capeCols: cols, capeRows: rows, capeAnchors, capeNodes, capeGeo, capePositions, capeMesh, capeMat,
    yaw: 0, speed: 0, bank: 0, knockVel: new THREE.Vector3(),
  };
}

function updateKnightCape(knight, dt, t, windX, windZ, moveSpeed) {
  if (!knight.capeMesh.visible) return;
  knight.bodyPivot.updateMatrixWorld(true);
  const cols = knight.capeCols, rows = knight.capeRows, nodes = knight.capeNodes;
  knight.group.getWorldQuaternion(_worldQuat);
  _backDir.set(0, 0, -1).applyQuaternion(_worldQuat).normalize();
  knight.bodyPivot.getWorldPosition(_tmpPos);
  _anchorWorld.copy(knight.capeAnchors[0]).applyMatrix4(knight.bodyPivot.matrixWorld);
  const teleported = nodes[0].pos.distanceTo(_anchorWorld) > 4.5;
  for (let c = 0; c < cols; c++) {
    _anchorWorld.copy(knight.capeAnchors[c]).applyMatrix4(knight.bodyPivot.matrixWorld);
    nodes[c].pos.copy(_anchorWorld); nodes[c].prev.copy(_anchorWorld);
    if (teleported) {
      for (let r = 1; r < rows; r++) {
        const idx = r * cols + c;
        nodes[idx].pos.copy(_anchorWorld).addScaledVector(_backDir, r * 0.14);
        nodes[idx].pos.y -= r * 0.2; nodes[idx].prev.copy(nodes[idx].pos);
      }
    }
  }
  const speedFactor = Math.min(moveSpeed / 12, 1.3);
  for (let r = 1; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const n = nodes[r * cols + c];
      const vx = (n.pos.x - n.prev.x) * 0.86, vy = (n.pos.y - n.prev.y) * 0.86, vz = (n.pos.z - n.prev.z) * 0.86;
      n.prev.copy(n.pos);
      const wave = Math.sin(t * (6.5 + speedFactor * 8) + c * 1.1 + r * 0.8);
      n.pos.x += vx + (windX * 6.8 + _backDir.x * (4.0 + speedFactor * 11.5) + wave * (1.8 + speedFactor * 3.5)) * dt * dt;
      n.pos.y += vy + (-11.5 + speedFactor * 2.5) * dt * dt;
      n.pos.z += vz + (windZ * 6.8 + _backDir.z * (4.0 + speedFactor * 11.5) + wave * 1.5) * dt * dt;
      const backDot = (n.pos.x - _tmpPos.x) * _backDir.x + (n.pos.z - _tmpPos.z) * _backDir.z;
      if (backDot < 0.26) { const push = 0.26 - backDot; n.pos.x += _backDir.x * push; n.pos.z += _backDir.z * push; }
    }
  }
  for (let iter = 0; iter < 3; iter++) {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        if (r > 0) {
          const above = nodes[(r - 1) * cols + c].pos, cur = nodes[idx].pos;
          _dir.subVectors(cur, above); const d = _dir.length() || 0.001; _dir.multiplyScalar((d - 0.22) / d);
          if (r === 1) cur.sub(_dir); else { cur.addScaledVector(_dir, -0.65); above.addScaledVector(_dir, 0.35); }
        }
        if (c > 0 && r > 0) {
          const left = nodes[idx - 1].pos, cur = nodes[idx].pos;
          _dir.subVectors(cur, left); const d = _dir.length() || 0.001; _dir.multiplyScalar((d - (0.24 + r * 0.025)) / d);
          cur.addScaledVector(_dir, -0.5); left.addScaledVector(_dir, 0.5);
        }
      }
    }
  }
  for (let i = 0; i < nodes.length; i++) {
    knight.capePositions[i * 3] = nodes[i].pos.x; knight.capePositions[i * 3 + 1] = nodes[i].pos.y; knight.capePositions[i * 3 + 2] = nodes[i].pos.z;
  }
  knight.capeGeo.attributes.position.needsUpdate = true; knight.capeGeo.computeVertexNormals();
}

// =========================================================
// 4. WEAPON REGISTRY
// =========================================================
const WEAPON_DEFS = {
  bow:          { id: 'bow',          short: 'HUNTER BOW',   name: 'HUNTER BOW',      tag: 'SPACE / RMB', desc: 'Hold Space/RMB to lock-on & charge arrows', type: 'ranged', dmgMin: 13, dmgMax: 26, speed: 24, color: 0xffe088, cd: 0.52 },
  crossbow:     { id: 'crossbow',     short: 'CROSSBOW',     name: 'ASHEN CROSSBOW',  tag: 'SPACE / RMB', desc: 'High-accuracy piercing bolts',               type: 'ranged', dmgMin: 21, dmgMax: 38, speed: 34, color: 0x66ffee, cd: 0.45 },
  sword:        { id: 'sword',        short: 'IRON SWORD',   name: 'FORGED SWORD',    tag: 'MELEE [LMB]', desc: 'Balanced medium-weight 3-hit steel blade',  type: 'melee',  dmg: 18, heavyDmg: 27, reach: 2.8,  cd: 0.36, swingDur: 0.24, arcHex: 0xd8f6ff },
  legend_sword: { id: 'legend_sword', short: 'SUNFORGED',    name: 'SUNFORGED BLADE', tag: 'MELEE [LMB]', desc: 'Swift village-blessed legendary sword',     type: 'melee',  dmg: 24, heavyDmg: 35, reach: 3.05, cd: 0.31, swingDur: 0.21, arcHex: 0xffe077 },
  frostcleaver: { id: 'frostcleaver', short: 'FROSTCLEAVER', name: 'FROSTCLEAVER',    tag: 'HEAVY AXE',   desc: 'Heavy glacial axe — slower, chills foes',   type: 'melee',  dmg: 28, heavyDmg: 40, reach: 3.15, cd: 0.56, swingDur: 0.34, arcHex: 0x88eeff, chill: true },
  khopesh:      { id: 'khopesh',      short: 'SUN KHOPESH',  name: 'SOLAR KHOPESH',   tag: 'BOSS BLADE',  desc: 'Curved desert blade — steady wide cleave',  type: 'melee',  dmg: 26, heavyDmg: 38, reach: 3.1,  cd: 0.44, swingDur: 0.28, arcHex: 0xffaa44 },
};

// =========================================================
// 5. ALL-BIOME MOBS & 4 UNIQUE BOSSES (INCLUDING VOLCANIC FINAL BOSS)
// =========================================================
const MOB_PRESETS = {
  raider:       { name: 'Ashen Raider',    combat: 'melee',  hp: 68,  speed: 4.3, dmg: 15, bodyHex: 0x3b2c35, headHex: 0xe0d8cc, accentHex: 0xff6633, scale: 0.98, heavy: false, coins: 15 },
  pyro_imp:     { name: 'Ember Acolyte',   combat: 'ranged', hp: 56,  speed: 2.7, dmg: 15, bodyHex: 0x45221c, headHex: 0xe6d6c3, accentHex: 0xff7722, scale: 0.95, heavy: false, coins: 15 },
  stalker:      { name: 'Canopy Stalker',  combat: 'melee',  hp: 72,  speed: 5.0, dmg: 16, bodyHex: 0x1c3d28, headHex: 0x2e593a, accentHex: 0x55ffaa, scale: 0.96, heavy: false, coins: 20 },
  spitter:      { name: 'Venom Spitter',   combat: 'ranged', hp: 62,  speed: 2.6, dmg: 16, bodyHex: 0x1a402e, headHex: 0x80ff72, accentHex: 0x77ff44, scale: 1.0,  heavy: false, coins: 20 },
  brute:        { name: 'Thornback Brute', combat: 'melee',  hp: 105, speed: 3.4, dmg: 20, bodyHex: 0x234729, headHex: 0x405c38, accentHex: 0xb5ff55, scale: 1.24, heavy: true,  coins: 25 },
  tombguard:    { name: 'Dune Tomb Guard', combat: 'melee',  hp: 88,  speed: 3.6, dmg: 18, bodyHex: 0x8f6b40, headHex: 0xc9a870, accentHex: 0xffaa33, scale: 1.15, heavy: true,  coins: 22 },
  frost_kin:    { name: 'Frostbound Kin',  combat: 'melee',  hp: 64,  speed: 3.7, dmg: 15, bodyHex: 0x3e5466, headHex: 0xcfe8f7, accentHex: 0x77ddff, scale: 1.04, heavy: false, coins: 18 },
  frost_caster: { name: 'Rime Caller',     combat: 'ranged', hp: 54,  speed: 2.6, dmg: 15, bodyHex: 0x2f485c, headHex: 0xdff4ff, accentHex: 0x99f2ff, scale: 0.96, heavy: false, coins: 18 },
  bog_lurker:   { name: 'Fen Mire Lurker', combat: 'melee',  hp: 78,  speed: 3.8, dmg: 17, bodyHex: 0x203b2c, headHex: 0x4f785a, accentHex: 0x66ffaa, scale: 1.08, heavy: false, coins: 20 },
  fen_spitter:  { name: 'Swamp Wisp Hag',  combat: 'ranged', hp: 62,  speed: 2.5, dmg: 16, bodyHex: 0x1c3329, headHex: 0x99ffbb, accentHex: 0x55ffaa, scale: 0.98, heavy: false, coins: 20 },
  cinder_wraith:{ name: 'Cinder Wraith',   combat: 'ranged', hp: 82,  speed: 3.1, dmg: 20, bodyHex: 0x331c1e, headHex: 0xff8844, accentHex: 0xff5511, scale: 1.05, heavy: false, coins: 26 },
  magma_brute:  { name: 'Basalt Crusher',  combat: 'melee',  hp: 125, speed: 3.5, dmg: 22, bodyHex: 0x2b1e22, headHex: 0x542c24, accentHex: 0xff6622, scale: 1.28, heavy: true,  coins: 30 },
};

function createMob(x, z, typeKey, role) {
  const cfg = MOB_PRESETS[typeKey];
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: cfg.bodyHex, roughness: 0.8 });
  const headMat = new THREE.MeshStandardMaterial({ color: cfg.headHex, roughness: 0.65 });
  const accentMat = new THREE.MeshBasicMaterial({ color: cfg.accentHex });
  const weapMat = new THREE.MeshStandardMaterial({ color: 0xaab6c2, metalness: 0.7, roughness: 0.35 });

  const leftLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.75, 6), bodyMat); leftLeg.position.set(-0.19, 0.37, 0);
  const rightLeg = leftLeg.clone(); rightLeg.position.x = 0.19;
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.84, 0.38), bodyMat); torso.position.y = 1.12; torso.castShadow = true;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.48, 0.46), headMat); head.position.y = 1.78;
  const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.06), accentMat); eyeL.position.set(-0.11, 1.8, 0.24);
  const eyeR = eyeL.clone(); eyeR.position.x = 0.11;

  const weaponArm = new THREE.Group(); weaponArm.position.set(0.48, 1.32, 0.12);
  if (cfg.combat === 'melee') {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.25, 0.08), weapMat); blade.position.set(0, -0.2, 0.4); blade.rotation.x = Math.PI * 0.45;
    weaponArm.add(blade);
  } else {
    const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.0, 6), new THREE.MeshStandardMaterial({ color: 0x4d3524 }));
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.22), accentMat); orb.position.set(0, 0.95, 0.16);
    weaponArm.add(staff, orb);
  }
  group.add(leftLeg, rightLeg, torso, head, eyeL, eyeR, weaponArm);
  group.scale.setScalar(cfg.scale);
  group.position.set(x, getWalkableY(x, z), z);
  scene.add(group);
  return {
    group, leftLeg, rightLeg, weaponArm, flashMats: [bodyMat, headMat],
    name: cfg.name, combat: cfg.combat, accentHex: cfg.accentHex, heavy: cfg.heavy, coins: cfg.coins,
    hp: cfg.hp, maxHp: cfg.hp, speed: cfg.speed, dmg: cfg.dmg, homeX: x, homeZ: z, role,
    spawned: false, spawnTimer: 0, hitFlash: 0, stagger: 0, chillTimer: 0, knockVel: new THREE.Vector3(), atkTimer: 0.9 + Math.random() * 0.5, windup: 0, isBoss: false,
  };
}

function createFrostGolemBoss(x, z) {
  const group = new THREE.Group();
  const rockIce = new THREE.MeshStandardMaterial({ color: 0x3b586e, roughness: 0.65, flatShading: true });
  const glacier = new THREE.MeshStandardMaterial({ color: 0x99def7, roughness: 0.25, metalness: 0.35, flatShading: true });
  const coreGlow = new THREE.MeshBasicMaterial({ color: 0x77eeff });

  const legL = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65, 0), rockIce); legL.scale.set(0.9, 1.35, 1.0); legL.position.set(-0.85, 0.78, 0);
  const legR = legL.clone(); legR.position.x = 0.85;
  const hunchTorso = new THREE.Mesh(new THREE.DodecahedronGeometry(1.55, 0), rockIce); hunchTorso.scale.set(1.25, 1.05, 0.95); hunchTorso.position.set(0, 2.25, 0); hunchTorso.castShadow = true;
  const iceCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), coreGlow); iceCore.position.set(0, 2.25, 1.15);
  const shL = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), glacier); shL.position.set(-1.75, 2.95, 0.15);
  const shR = shL.clone(); shR.position.x = 1.75;
  for (let i = -1; i <= 1; i++) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.45 - Math.abs(i) * 0.2, 5), glacier);
    spike.position.set(i * 0.72, 3.65, -0.55); spike.rotation.x = -0.35; group.add(spike);
  }
  const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 0), glacier); head.position.set(0, 3.25, 0.75);
  const eyeBar = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.12, 0.15), coreGlow); eyeBar.position.set(0, 3.28, 1.28);

  const weaponArm = new THREE.Group(); weaponArm.position.set(1.9, 2.35, 0.3);
  const axeShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 3.1, 6), rockIce); axeShaft.position.set(0, -0.35, 0.85); axeShaft.rotation.x = Math.PI * 0.44;
  const axeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.35, 0.2), glacier); axeBlade.position.set(0.25, -0.2, 1.85); axeBlade.rotation.x = Math.PI * 0.44;
  weaponArm.add(axeShaft, axeBlade);

  group.add(legL, legR, hunchTorso, iceCore, shL, shR, head, eyeBar, weaponArm);
  group.position.set(x, getWalkableY(x, z), z); group.visible = false; scene.add(group);
  return {
    id: 'frost', group, weaponArm, coreMesh: iceCore, flashMats: [rockIce, glacier],
    name: 'FROSTBOUND SOVEREIGN', accentHex: 0x77eeff, heavy: true, isBoss: true,
    hp: 260, maxHp: 260, speed: 3.1, dmg: 20, homeX: x, homeZ: z,
    hitFlash: 0, stagger: 0, chillTimer: 0, knockVel: new THREE.Vector3(),
    aiState: 'attack', stateTimer: 5.5, attackTimer: 1.3, attackStep: 0, phaseHint: 'DODGE GLACIAL ASSAULTS!',
  };
}

function createWardenBoss(x, z) {
  const group = new THREE.Group();
  const obsidian = new THREE.MeshStandardMaterial({ color: 0x261a24, roughness: 0.4, metalness: 0.7 });
  const crimson = new THREE.MeshStandardMaterial({ color: 0x6e1f27, roughness: 0.65 });
  const ember = new THREE.MeshBasicMaterial({ color: 0xff5522 });

  const cloakSkirt = new THREE.Mesh(new THREE.ConeGeometry(1.15, 2.4, 8), obsidian); cloakSkirt.position.y = 1.2; cloakSkirt.castShadow = true;
  const ribCuirass = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.52, 1.55, 7), obsidian); ribCuirass.position.y = 2.65;
  const hood = new THREE.Mesh(new THREE.ConeGeometry(0.56, 1.05, 6), crimson); hood.position.y = 3.8;
  const horns = [-1, 1].map((s) => {
    const h = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.15, 5), obsidian);
    h.position.set(s * 0.44, 4.1, 0.05); h.rotation.z = -s * 0.55; return h;
  });
  const eyes = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.1, 0.14), ember); eyes.position.set(0, 3.65, 0.42);

  const wingL = new THREE.Group(); wingL.position.set(-0.6, 2.95, -0.35);
  const wL1 = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.22, 0.12), obsidian); wL1.position.set(-1.1, 0.4, 0); wL1.rotation.z = -0.35;
  const wL2 = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.45), new THREE.MeshBasicMaterial({ color: 0xff4411, transparent: true, opacity: 0.72, side: THREE.DoubleSide }));
  wL2.position.set(-1.25, -0.15, -0.05); wL2.rotation.z = -0.2;
  wingL.add(wL1, wL2);
  const wingR = wingL.clone(); wingR.position.x = 0.6; wingR.scale.x = -1;

  const weaponArm = new THREE.Group(); weaponArm.position.set(0.95, 2.85, 0.2);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 3.6, 6), obsidian); pole.position.set(0, -0.3, 0.8); pole.rotation.x = Math.PI * 0.42;
  const scytheCurve = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.09, 5, 10, Math.PI * 0.8), ember);
  scytheCurve.position.set(-0.4, 0.1, 2.25); scytheCurve.rotation.y = Math.PI / 2;
  weaponArm.add(pole, scytheCurve);

  group.add(cloakSkirt, ribCuirass, hood, ...horns, eyes, wingL, wingR, weaponArm);
  group.position.set(x, 0, z); group.visible = false; scene.add(group);
  return {
    id: 'warden', group, weaponArm, wingL, wingR, flashMats: [obsidian, crimson],
    name: 'THE ASHEN WARDEN', accentHex: 0xff5522, heavy: true, isBoss: true,
    hp: 340, maxHp: 340, speed: 3.5, dmg: 22, homeX: x, homeZ: z,
    hitFlash: 0, stagger: 0, chillTimer: 0, knockVel: new THREE.Vector3(),
    aiState: 'attack', stateTimer: 5.5, attackTimer: 1.3, attackStep: 0, airborne: 0, phaseHint: 'DEFEND ASHENBROOK!',
  };
}

function createPharaohBoss(x, z) {
  const group = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ color: 0xe0aa3e, roughness: 0.25, metalness: 0.85 });
  const lapis = new THREE.MeshStandardMaterial({ color: 0x1a386b, roughness: 0.45, metalness: 0.55 });
  const sunGlow = new THREE.MeshBasicMaterial({ color: 0xffc844 });

  const vortex = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.16, 6, 20), sunGlow); vortex.rotation.x = Math.PI / 2; vortex.position.y = 0.55;
  const lowerRobe = new THREE.Mesh(new THREE.ConeGeometry(0.82, 1.9, 6), lapis); lowerRobe.rotation.x = Math.PI; lowerRobe.position.y = 1.65;
  const chest = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.35, 0.82), gold); chest.position.y = 2.85; chest.castShadow = true;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.85, 0.32, 10), lapis); collar.position.y = 3.52;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.78, 0.68), gold); head.position.y = 4.0;
  const earL = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.85, 4), lapis); earL.position.set(-0.34, 4.65, 0);
  const earR = earL.clone(); earR.position.x = 0.34;
  const sunDisc = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.35, 24), sunGlow); sunDisc.position.set(0, 4.35, -0.55);
  const eyes = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.1), sunGlow); eyes.position.set(0, 4.05, 0.35);

  const staff = new THREE.Group(); staff.position.set(-1.15, 2.75, 0.25);
  const stPole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.8, 6), gold);
  const ankhLoop = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.06, 6, 12), sunGlow); ankhLoop.position.y = 1.55;
  staff.add(stPole, ankhLoop);

  const weaponArm = new THREE.Group(); weaponArm.position.set(1.15, 2.9, 0.25);
  const khop = buildWeaponModel('khopesh'); khop.scale.setScalar(1.65); khop.rotation.x = Math.PI * 0.44;
  weaponArm.add(khop);

  group.add(vortex, lowerRobe, chest, collar, head, earL, earR, sunDisc, eyes, staff, weaponArm);
  group.position.set(x, 0, z); group.visible = false; scene.add(group);
  return {
    id: 'pharaoh', group, weaponArm, vortex, sunDisc, flashMats: [gold, lapis],
    name: 'SUN-FORGED PHARAOH', accentHex: 0xffaa22, heavy: true, isBoss: true,
    hp: 400, maxHp: 400, speed: 3.9, dmg: 24, homeX: x, homeZ: z,
    hitFlash: 0, stagger: 0, chillTimer: 0, knockVel: new THREE.Vector3(),
    aiState: 'attack', stateTimer: 6.0, attackTimer: 1.2, attackStep: 0, phaseHint: 'DODGE SOLAR ASSAULTS!',
  };
}

// FINAL BOSS: IGNIS REX, THE CINDER SOVEREIGN (Volcanic Crucible)
function createVolcanicBoss(x, z) {
  const group = new THREE.Group();
  const obsidian = new THREE.MeshStandardMaterial({ color: 0x1d161b, roughness: 0.42, metalness: 0.72, flatShading: true });
  const scorchedIron = new THREE.MeshStandardMaterial({ color: 0x3b2220, roughness: 0.55, metalness: 0.65 });
  const magma = new THREE.MeshBasicMaterial({ color: 0xff5511 });
  const whiteHot = new THREE.MeshBasicMaterial({ color: 0xffcf55 });

  // Towering obsidian greaves & molten furnace torso
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.85, 0.95), obsidian); legL.position.set(-0.92, 0.92, 0); legL.castShadow = true;
  const legR = legL.clone(); legR.position.x = 0.92;
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.65, 1.25), scorchedIron); pelvis.position.y = 1.9;
  const furnaceCore = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), magma); furnaceCore.position.set(0, 3.15, 0);
  const ribCage = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.15, 1.8, 7), obsidian); ribCage.position.y = 3.15; ribCage.castShadow = true;
  const chestVent = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.85, 1.48), whiteHot); chestVent.position.set(0, 3.15, 0.25);

  const shL = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 0), obsidian); shL.position.set(-2.05, 3.95, 0);
  const shR = shL.clone(); shR.position.x = 2.05;
  const shSpikeL = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.6, 5), magma); shSpikeL.position.set(-2.35, 4.95, 0); shSpikeL.rotation.z = 0.35;
  const shSpikeR = shSpikeL.clone(); shSpikeR.position.x = 2.35; shSpikeR.rotation.z = -0.35;

  const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.76, 0), obsidian); head.position.set(0, 4.55, 0.2);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.16, 0.22), whiteHot); visor.position.set(0, 4.58, 0.82);

  // Floating Volcanic Crown
  const crown = new THREE.Group(); crown.position.set(0, 5.45, 0.15);
  const crownRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.08, 6, 18), magma); crownRing.rotation.x = Math.PI / 2;
  crown.add(crownRing);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const sp = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.72, 4), whiteHot);
    sp.position.set(Math.cos(a) * 0.95, 0.32, Math.sin(a) * 0.95);
    crown.add(sp);
  }

  // Right Arm: Colossal Molten Greathammer
  const weaponArm = new THREE.Group(); weaponArm.position.set(2.2, 3.35, 0.3);
  const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 4.4, 6), obsidian); haft.position.set(0, -0.45, 1.0); haft.rotation.x = Math.PI * 0.45;
  const maulHead = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.1, 1.1), scorchedIron); maulHead.position.set(0, -0.15, 2.85);
  const maulGlow = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.42, 0.42), whiteHot); maulGlow.position.set(0, -0.15, 2.85);
  weaponArm.add(haft, maulHead, maulGlow);

  // Left Arm: Floating Molten Solar Cannon / Obsidian Greatshield
  const leftArm = new THREE.Group(); leftArm.position.set(-2.2, 3.35, 0.35);
  const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.75, 0.25, 6), obsidian); shield.rotation.x = Math.PI / 2; shield.position.set(0, -0.2, 1.05);
  const cannonCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), whiteHot); cannonCore.position.set(0, -0.2, 1.25);
  leftArm.add(shield, cannonCore);

  // Visible Searing Molten Aura Ring (Warns player to stay back during active attack phase)
  const auraMat = new THREE.MeshBasicMaterial({ color: 0xff4c18, side: THREE.DoubleSide, transparent: true, opacity: 0.62, depthWrite: false });
  const auraRing = new THREE.Mesh(new THREE.RingGeometry(4.4, 5.15, 36), auraMat);
  auraRing.rotation.x = -Math.PI / 2; auraRing.position.y = 0.22;

  group.add(legL, legR, pelvis, furnaceCore, ribCage, chestVent, shL, shR, shSpikeL, shSpikeR, head, visor, crown, weaponArm, leftArm, auraRing);
  group.position.set(x, getWalkableY(x, z), z);
  group.visible = false;
  scene.add(group);

  return {
    id: 'volcanic', group, weaponArm, leftArm, crown, furnaceCore, auraRing, auraMat,
    flashMats: [obsidian, scorchedIron],
    name: 'IGNIS REX, CINDER SOVEREIGN', accentHex: 0xff5511, heavy: true, isBoss: true,
    hp: 560, maxHp: 560, speed: 2.8, dmg: 30, homeX: x, homeZ: z,
    hitFlash: 0, stagger: 0, chillTimer: 0, knockVel: new THREE.Vector3(),
    aiState: 'attack', stateTimer: 6.8, attackTimer: 1.4, attackStep: 0, auraCooldown: 0,
    phaseHint: 'SEARING FURY — STRIKE FROM RANGE WITH CROSSBOW!',
  };
}
// =========================================================
// 6. INSTANTIATE ACTORS, ALL-BIOME MOBS, QUEST PROPS & POOLS
// =========================================================
objArrowGroup.scale.setScalar(1.25);

const knight = createKnight();
scene.add(knight.group);
const horse = createWarhorse(-5.0, 9.5);
scene.add(horse.root);

const frostBoss = createFrostGolemBoss(SNOW_MONUMENT_POS.x, SNOW_MONUMENT_POS.z);
const wardenBoss = createWardenBoss(GATE_POS.x, GATE_POS.z - 2);
const pharaohBoss = createPharaohBoss(TEMPLE_ARENA_CENTER.x, TEMPLE_ARENA_CENTER.z - 6);
const volcanicBoss = createVolcanicBoss(CALDERA_POS.x, CALDERA_POS.z - 6);

const mobs = [
  // Warden's Army (marching from Citadel Gate during Village Raid)
  createMob(-3.5, -24, 'raider', 'raid'),
  createMob(3.5, -24, 'raider', 'raid'),
  createMob(-5.2, -26, 'pyro_imp', 'raid'),
  createMob(5.2, -26, 'pyro_imp', 'raid'),
  // Snow Biome Mobs (hidden early in Story Mode; spawn once geared at Village)
  createMob(-74, -46, 'frost_kin', 'snow'),
  createMob(-40, -52, 'frost_caster', 'snow'),
  createMob(-62, -77, 'frost_kin', 'snow'),
  // Vast Deepwood Jungle Mobs
  createMob(4, 38, 'stalker', 'jungle'),
  createMob(18, 42, 'spitter', 'jungle'),
  createMob(10, 64, 'brute', 'jungle'),
  createMob(-4, 56, 'stalker', 'jungle'),
  createMob(28, 56, 'spitter', 'jungle'),
  // Misty Fenlands (Swamp) Mobs
  createMob(-48, 44, 'bog_lurker', 'swamp'),
  createMob(-62, 56, 'fen_spitter', 'swamp'),
  createMob(-54, 68, 'bog_lurker', 'swamp'),
  // Ashen Caldera Outer Rim Mobs (positioned clear of the Final Boss Crucible)
  createMob(42, -46, 'cinder_wraith', 'caldera'),
  createMob(84, -44, 'magma_brute', 'caldera'),
  createMob(44, -72, 'cinder_wraith', 'caldera'),
  createMob(84, -70, 'magma_brute', 'caldera'),
  // Sunscorch Desert Exterior Mobs
  createMob(52, 18, 'tombguard', 'desert'),
  createMob(56, 4, 'tombguard', 'desert'),
];

// Dropped Boss Weapon Pedestal (Frostcleaver)
const bossLootGroup = new THREE.Group();
const lootBeam = new THREE.Mesh(
  new THREE.CylinderGeometry(0.28, 0.55, 7.5, 10, 1, true),
  new THREE.MeshBasicMaterial({ color: 0x88eeff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })
);
lootBeam.position.y = 3.75;
const lootAxe = buildWeaponModel('frostcleaver');
lootAxe.position.y = 0.85;
lootAxe.scale.setScalar(1.15);
bossLootGroup.add(lootBeam, lootAxe);
bossLootGroup.visible = false;
scene.add(bossLootGroup);
let pendingWeaponDrop = null;

// --- POST-RELIC QUEST 1 PROPS: 6 ORBITING ARCANE TARGETS (MARKSMAN'S TRIAL) ---
const trialTargets = Array.from({ length: 6 }, (_, i) => {
  const g = new THREE.Group();
  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.68, 0),
    new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0x66ffee : 0xffd266 })
  );
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.05, 0.06, 6, 18),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.78 })
  );
  g.add(crystal, ring);
  g.visible = false;
  scene.add(g);
  return {
    group: g, crystal, ring, isTrialTarget: true,
    angle: (i / 6) * Math.PI * 2,
    radius: 5.8 + (i % 2) * 2.5,
    baseY: 2.3 + (i % 3) * 0.65,
    speed: (i % 2 === 0 ? 0.55 : -0.48),
    hp: 1,
  };
});

// --- POST-RELIC QUEST 2 PROPS: VALLEY GRAND PRIX CHECKPOINT GATE ---
const RACE_GATES = [
  { name: 'Silverstream Start', pos: new THREE.Vector3(-29, 0, 6) },
  { name: 'Meadow Crossroads',  pos: new THREE.Vector3(0, 0, 12) },
  { name: 'Emerald Cenote',     pos: new THREE.Vector3(24, 0, 34) },
  { name: 'Scorched Oasis',     pos: new THREE.Vector3(46, 0, 26) },
  { name: 'Ashenbrook Plaza',   pos: new THREE.Vector3(0, 0, -40) },
  { name: 'Moonfall Finish',    pos: new THREE.Vector3(-13, 0, -10) },
];
const raceGateGroup = new THREE.Group();
const raceGateRing = new THREE.Mesh(
  new THREE.TorusGeometry(2.7, 0.16, 8, 24),
  new THREE.MeshBasicMaterial({ color: 0x66ffee })
);
raceGateRing.position.y = 2.7;
const raceGateBeam = new THREE.Mesh(
  new THREE.CylinderGeometry(0.45, 1.2, 18, 10, 1, true),
  new THREE.MeshBasicMaterial({ color: 0xffe07d, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false })
);
raceGateBeam.position.y = 9.0;
raceGateGroup.add(raceGateRing, raceGateBeam);
raceGateGroup.visible = false;
scene.add(raceGateGroup);

// --- POST-RELIC QUEST 3 PROPS: 4 ANCIENT WATCHFIRES ---
const WATCHFIRE_SPOTS = [
  { name: 'Frostbound Overlook', pos: new THREE.Vector3(-64, 0, -54) },
  { name: 'Fenlands Boardwalk',  pos: new THREE.Vector3(-64, 0, 58) },
  { name: 'Scorched Oasis',      pos: new THREE.Vector3(47, 0, 31) },
  { name: 'Ashen Keep Threshold',pos: new THREE.Vector3(0, 0, -64) },
];
const watchfires = WATCHFIRE_SPOTS.map((wf) => {
  const g = new THREE.Group();
  const bowl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 0.65, 1.35, 7),
    new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.85 })
  );
  bowl.position.y = 0.68;
  const idleRing = new THREE.Mesh(
    new THREE.RingGeometry(1.15, 1.45, 20),
    new THREE.MeshBasicMaterial({ color: 0x77eeff, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
  );
  idleRing.rotation.x = -Math.PI / 2; idleRing.position.y = 0.12;
  const flame = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.75, 0),
    new THREE.MeshBasicMaterial({ color: 0xffaa22 })
  );
  flame.position.y = 1.95; flame.visible = false;
  const skyBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.72, 22, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false })
  );
  skyBeam.position.y = 11.5; skyBeam.visible = false;
  g.add(bowl, idleRing, flame, skyBeam);
  g.position.set(wf.pos.x, getWalkableY(wf.pos.x, wf.pos.z), wf.pos.z);
  g.visible = false;
  scene.add(g);
  return { ...wf, group: g, idleRing, flame, skyBeam, lit: false };
});

// Pooled Projectiles
const sharedOrbGeo = new THREE.SphereGeometry(0.36, 10, 10);
const orbPool = Array.from({ length: 24 }, () => {
  const mesh = new THREE.Mesh(sharedOrbGeo, new THREE.MeshBasicMaterial({ color: 0xff5511 }));
  mesh.visible = false; scene.add(mesh);
  return { active: false, mesh, colorHex: 0xff5511, vel: new THREE.Vector3(), owner: null, dmg: 16 };
});

const arrowGeo = new THREE.CylinderGeometry(0.05, 0.05, 1.25, 5);
arrowGeo.rotateX(Math.PI / 2);
const arrowPool = Array.from({ length: 12 }, () => {
  const mesh = new THREE.Mesh(arrowGeo, new THREE.MeshBasicMaterial({ color: 0xffe088 }));
  mesh.visible = false; scene.add(mesh);
  return { active: false, mesh, vel: new THREE.Vector3(), target: null, dmg: 20, life: 0, hex: 0xffe088 };
});

// Story Spirit Trail & Beacon
const trailCount = 56;
const trailGeo = new THREE.BufferGeometry();
trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(trailCount * 3), 3));
const spiritTrail = new THREE.Points(trailGeo, new THREE.PointsMaterial({ color: 0xffe07d, size: 0.34, transparent: true, opacity: 0.9 }));
spiritTrail.visible = false; scene.add(spiritTrail);

const objectiveBeacon = new THREE.Mesh(
  new THREE.CylinderGeometry(0.18, 0.55, 16, 10, 1, true),
  new THREE.MeshBasicMaterial({ color: 0x66ffee, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false })
);
objectiveBeacon.visible = false; scene.add(objectiveBeacon);

// =========================================================
// 7. STATE, SYNCHRONOUS STORY PROGRESSION & POST-RELIC QUESTS
// =========================================================
let appState = 'menu'; // 'menu' | 'playing' | 'cutscene' | 'defeat' | 'celebrate' | 'credits'
let gameMode = null;
let storyStage = 0; // 1..7.5 -> 8 (Volcanic Final Boss) -> 9 (Post-Game Free Roam)
let postQuestStage = 0; // 0: Relics | 1: Marksman's Trial | 2: Valley Grand Prix | 3: Watchfires | 4: Mastered
let runTime = 0;
let jungleKills = 0;
let swampKills = 0;
let calderaKills = 0;
let relicsCollected = 0;
let trialHits = 0;
let raceGateIdx = 0;
let raceActive = false;
let raceTimer = 0;
let watchfiresLit = 0;

let celebrateTimer = 0;
let confettiTick = 0;
let defeatTimer = 0;

let frostBossTriggered = false;
let raidArmed = false;
const raidArmedPos = new THREE.Vector3();
let raidCompleted = false;
let raidRewardTimer = 0;
let wheelHintShown = false;
let pharaohDefeated = false;
let volcanicBossTriggered = false;
let volcanicDefeated = false;

let maxHP = 100;
let playerHP = 100;
let timeSinceDamage = 10;
let playerIFrames = 0;
let playerRedTint = 0;
let coins = 0;
let wheelOpenedAt = 0;

let armorTier = 0;
let horseAvailable = false;
let unlockedWeapons = [];
let activeWeaponId = null;
let currentVendor = 'blacksmith';
let bonusMeleeDmg = 0;
let bonusRangedDmg = 0;
let rangedChargeMult = 1.0;
let speedCharmMult = 1.0;
let horseBoostMult = 1.0;
let dashCooldownBase = 0.62;

const shopOwned = { armor: false, sword: false, whetstone: false, elixir: false, charm: false };
const sideQuests = {
  jungle:  { accepted: false, claimed: false, target: 4, reward: 90 },
  swamp:   { accepted: false, claimed: false, target: 3, reward: 95 },
  caldera: { accepted: false, claimed: false, target: 3, reward: 110 },
};

let swordSwingTimer = 0, swordSwingTotal = 0.24, swordCooldown = 0, comboStep = 0, comboResetTimer = 0;
let dashTimer = 0, dashCooldown = 0, dashAfterimageTick = 0, skidTimer = 0;
let isChargingRanged = false, bowCharge = 0, rangedCooldown = 0, lockedTarget = null;
let hitstop = 0, shake = 0, isMounted = false, splashCooldown = 0;
let activeBoss = null;

const cutscene = { type: null, timer: 0, duration: 2.6, impacted: false };
const keys = {};
const msgEl = document.getElementById('msg');
const storyObjectivePos = new THREE.Vector3();

function getActivePos() { return isMounted ? horse.root.position : knight.group.position; }
function getActiveYaw() { return isMounted ? horse.yaw : knight.yaw; }
function flashMsg(text) { if (!msgEl) return; msgEl.textContent = text; setTimeout(() => { if (msgEl.textContent === text) msgEl.textContent = ''; }, 1700); }
function isPostGameUnlocked() { return gameMode === 'open' || storyStage >= 9; }

function applyEquipmentVisuals() {
  knight.steelArmorGroup.visible = armorTier >= 1;
  knight.bareHead.visible = armorTier === 0;
  knight.hairCap.visible = armorTier === 0;
  knight.armorPlates.forEach((m) => { m.visible = armorTier >= 1; });
  knight.capeMesh.visible = armorTier >= 1;
  knight.capeMat.color.setHex(armorTier === 2 ? 0xd99b26 : 0xb82438);
  knight.legendGroup.visible = armorTier === 2;
  Object.entries(knight.weaponMeshes).forEach(([k, mesh]) => { mesh.visible = k === activeWeaponId; });
}

function unlockWeapon(id, autoEquip = false) {
  if (id === 'crossbow') {
    unlockedWeapons = unlockedWeapons.filter((w) => w !== 'bow');
    if (activeWeaponId === 'bow') activeWeaponId = 'crossbow';
  }
  if (!unlockedWeapons.includes(id)) unlockedWeapons.push(id);
  if (autoEquip || !activeWeaponId) activeWeaponId = id;
  applyEquipmentVisuals();
  refreshStatus();
}

function getPreferredRangedId() {
  if (unlockedWeapons.includes('crossbow')) return 'crossbow';
  if (unlockedWeapons.includes('bow')) return 'bow';
  return null;
}

function getPreferredMeleeId() {
  if (activeWeaponId && WEAPON_DEFS[activeWeaponId]?.type === 'melee') return activeWeaponId;
  for (const id of ['legend_sword', 'khopesh', 'frostcleaver', 'sword']) {
    if (unlockedWeapons.includes(id)) return id;
  }
  return null;
}

// --- POST-RELIC QUEST CONTROLLERS ---
function positionRaceGate(idx) {
  const g = RACE_GATES[idx];
  raceGateGroup.position.set(g.pos.x, getWalkableY(g.pos.x, g.pos.z), g.pos.z);
  const next = RACE_GATES[(idx + 1) % RACE_GATES.length];
  raceGateGroup.rotation.y = Math.atan2(next.pos.x - g.pos.x, next.pos.z - g.pos.z);
  raceGateGroup.visible = true;
}

function startMarksmanTrial() {
  postQuestStage = 1;
  trialHits = 0;
  trialTargets.forEach((tg) => { tg.hp = 1; tg.group.visible = true; });
  updatePostRelicObjective();
}

function startGrandPrixQuest() {
  postQuestStage = 2;
  raceGateIdx = 0;
  raceActive = false;
  raceTimer = 70;
  positionRaceGate(0);
  updatePostRelicObjective();
}

function startWatchfiresQuest() {
  postQuestStage = 3;
  watchfiresLit = 0;
  raceGateGroup.visible = false;
  watchfires.forEach((wf) => {
    wf.lit = false;
    wf.group.visible = true;
    wf.idleRing.visible = true;
    wf.flame.visible = false;
    wf.skyBeam.visible = false;
  });
  updatePostRelicObjective();
}

function updatePostRelicObjective() {
  if (postQuestStage === 1) {
    ui.setObjective(
      "SIDE QUEST I · MARKSMAN'S TRIAL",
      'Ride to Moonfall Waterfall and snipe all 6 orbiting Arcane Crystals with your Crossbow [SPACE / RMB].',
      `Crystals Shattered: ${trialHits}/6`
    );
  } else if (postQuestStage === 2) {
    const gate = RACE_GATES[raceGateIdx];
    const sub = raceActive
      ? `Gate ${raceGateIdx + 1}/${RACE_GATES.length} (${gate.name}) · ${raceTimer.toFixed(1)}s left`
      : 'Mount your Warhorse [R] & gallop through Gate 1 at Silverstream Bridge to start!';
    ui.setObjective(
      'SIDE QUEST II · VALLEY GRAND PRIX',
      'Gallop through all 6 glowing checkpoint gates across the valley before time runs out!',
      sub
    );
  } else if (postQuestStage === 3) {
    ui.setObjective(
      'SIDE QUEST III · ANCIENT WATCHFIRES',
      'Follow the pointer to 4 dormant Watchfires across the valley and ignite each with [T].',
      `Watchfires Lit: ${watchfiresLit}/${watchfires.length}`
    );
  } else if (postQuestStage === 4) {
    ui.setObjective(
      'LEGEND OF THE ASHEN VALLEY',
      'All Relics, Trials, Grand Prix & Watchfires mastered! Roam freely or claim village bounties.',
      `Hawk-Eye · Windstride · Ember Dash`
    );
  }
}

function getActivePostRelicTarget(fromPos) {
  if (postQuestStage === 1) {
    let best = null, bestD = Infinity;
    trialTargets.forEach((tg) => {
      if (tg.hp <= 0 || !tg.group.visible) return;
      const d = tg.group.position.distanceTo(fromPos);
      if (d < bestD) { bestD = d; best = tg.group.position; }
    });
    return best || WATERFALL_POOL;
  }
  if (postQuestStage === 2 && raceGateGroup.visible) return RACE_GATES[raceGateIdx].pos;
  if (postQuestStage === 3) {
    let best = null, bestD = Infinity;
    watchfires.forEach((wf) => {
      if (wf.lit || !wf.group.visible) return;
      const d = wf.pos.distanceTo(fromPos);
      if (d < bestD) { bestD = d; best = wf.pos; }
    });
    return best;
  }
  return null;
}

// Multi-Vendor Items & Side Quests (Strictly Locked until Full Story Completion)
function getVendorShopData(vendor) {
  const unlocked = isPostGameUnlocked();

  if (vendor === 'herbalist') {
    const jq = sideQuests.jungle;
    const jDone = jungleKills >= jq.target;
    return {
      title: 'HERBALIST SANCTUARY',
      items: [
        {
          id: 'elixir', name: 'Heartroot Vitality Elixir',
          desc: unlocked ? 'Permanently increases Max HP by +30 & restores full health' : 'Complete the Main Story to unlock',
          cost: 65, owned: shopOwned.elixir, disabled: !unlocked,
          btnLabel: !unlocked ? 'LOCKED' : undefined,
        },
        {
          id: 'charm', name: 'Galewind Stride Charm',
          desc: unlocked ? 'Increases foot & warhorse movement speed by +18%' : 'Complete the Main Story to unlock',
          cost: 75, owned: shopOwned.charm, disabled: !unlocked,
          btnLabel: !unlocked ? 'LOCKED' : undefined,
        },
        {
          id: 'quest_jungle', isQuest: true,
          name: `Bounty: Canopy Purge (${Math.min(jungleKills, jq.target)}/${jq.target})`,
          desc: unlocked ? `Clear ${jq.target} hostile beasts in Deepwood Jungle · Reward: ${jq.reward} Coins` : 'Complete the Main Story to unlock side quests',
          btnLabel: !unlocked ? 'LOCKED' : jq.claimed ? 'COMPLETED' : !jq.accepted ? 'ACCEPT' : jDone ? `CLAIM ${jq.reward}G` : 'IN PROGRESS',
          disabled: !unlocked || jq.claimed || (jq.accepted && !jDone),
        },
      ],
    };
  }

  if (vendor === 'tavern') {
    const cq = sideQuests.caldera;
    const sq = sideQuests.swamp;
    const cDone = calderaKills >= cq.target;
    const sDone = swampKills >= sq.target;
    return {
      title: 'ASHENBROOK TAVERN & BOUNTY BOARD',
      items: [
        {
          id: 'feast', name: 'Spiced Boar & Mead Feast',
          desc: unlocked ? 'Hearty meal that immediately restores your full HP' : 'Complete the Main Story to unlock',
          cost: 25, owned: false, disabled: !unlocked,
          btnLabel: !unlocked ? 'LOCKED' : undefined,
        },
        {
          id: 'quest_caldera', isQuest: true,
          name: `Bounty: Cinder Cull (${Math.min(calderaKills, cq.target)}/${cq.target})`,
          desc: unlocked ? `Slay ${cq.target} volcanic foes in Ashen Caldera · Reward: ${cq.reward} Coins` : 'Complete the Main Story to unlock side quests',
          btnLabel: !unlocked ? 'LOCKED' : cq.claimed ? 'COMPLETED' : !cq.accepted ? 'ACCEPT' : cDone ? `CLAIM ${cq.reward}G` : 'IN PROGRESS',
          disabled: !unlocked || cq.claimed || (cq.accepted && !cDone),
        },
        {
          id: 'quest_swamp', isQuest: true,
          name: `Bounty: Fenlight Cleansing (${Math.min(swampKills, sq.target)}/${sq.target})`,
          desc: unlocked ? `Slay ${sq.target} marsh creatures in Misty Fenlands · Reward: ${sq.reward} Coins` : 'Complete the Main Story to unlock side quests',
          btnLabel: !unlocked ? 'LOCKED' : sq.claimed ? 'COMPLETED' : !sq.accepted ? 'ACCEPT' : sDone ? `CLAIM ${sq.reward}G` : 'IN PROGRESS',
          disabled: !unlocked || sq.claimed || (sq.accepted && !sDone),
        },
      ],
    };
  }

  return {
    title: 'ASHENBROOK BLACKSMITH',
    items: [
      { id: 'armor', name: 'Steel Knight Armor', desc: 'Forged plate cuirass, barbute helm & crimson cape', cost: 55, owned: shopOwned.armor },
      { id: 'sword', name: 'Forged Broadsword',  desc: 'Balanced medium-weight 3-hit steel blade',          cost: 55, owned: shopOwned.sword },
      {
        id: 'whetstone', name: 'Sun-Tempered Edge',
        desc: unlocked ? 'Permanently sharpens all melee blades (+6 Damage)' : 'Complete the Main Story to unlock',
        cost: 80, owned: shopOwned.whetstone, disabled: !unlocked,
        btnLabel: !unlocked ? 'LOCKED' : undefined,
      },
    ],
  };
}

function showUnlockShowcase(modelId, title, desc, onDone) {
  while (showcasePedestal.children.length) showcasePedestal.remove(showcasePedestal.children[0]);
  const model = buildWeaponModel(modelId);
  model.scale.setScalar(modelId === 'armor' || modelId === 'legend_armor' ? 1.55 : 1.7);
  if (modelId === 'sword' || modelId === 'legend_sword' || modelId === 'frostcleaver' || modelId === 'khopesh') model.position.y = -0.9;
  showcasePedestal.add(model);
  showcasePedestal.rotation.set(0.18, 0, 0);
  showcaseStage.visible = true;
  ui.openShowcase(title, desc, () => {
    showcaseStage.visible = false;
    if (onDone) onDone();
  });
}

function activateRelicHunt() {
  world.relics.forEach((r) => { r.group.visible = !r.collected; });
  updateRelicObjective();
}

function updateRelicObjective() {
  const total = world.relics.length;
  if (relicsCollected >= total) {
    if (postQuestStage === 0) startMarksmanTrial();
    else updatePostRelicObjective();
  } else {
    ui.setObjective(
      'ASHEN RELIC HUNT',
      'Explore all 5 outer biomes — Snow, Ashen Caldera, Jungle, Swamp & Desert — and attune the glowing Relics [T].',
      `Relics Attuned: ${relicsCollected}/${total}`
    );
  }
}

function getNearestUncollectedRelic(fromPos) {
  let best = null, bestD = Infinity;
  world.relics.forEach((r) => {
    if (r.collected || !r.group.visible) return;
    const d = r.pos.distanceTo(fromPos);
    if (d < bestD) { bestD = d; best = r; }
  });
  return best;
}

const ui = createGameUI(world.drawStaticMinimap, {
  onSelectWeapon(id) {
    if (unlockedWeapons.includes(id)) {
      activeWeaponId = id;
      applyEquipmentVisuals();
      refreshStatus();
      flashMsg(`EQUIPPED: ${WEAPON_DEFS[id].name}`);
    }
  },
  onBuyItem(id) {
    if (!isPostGameUnlocked() && id !== 'armor' && id !== 'sword') return;

    if (id.startsWith('quest_')) {
      const key = id.replace('quest_', '');
      const q = sideQuests[key];
      const kills = key === 'jungle' ? jungleKills : key === 'swamp' ? swampKills : calderaKills;
      if (!q || q.claimed) return;
      if (!q.accepted) {
        q.accepted = true;
        flashMsg('BOUNTY ACCEPTED!');
      } else if (kills >= q.target) {
        q.claimed = true;
        coins += q.reward;
        spawnParticles(getActivePos(), 0xffd466, 22, { spread: 8, upRand: 5 });
        ui.spawnFloatText(getActivePos(), `+${q.reward} COINS`, '#ffd466', true);
        flashMsg(`BOUNTY COMPLETE! +${q.reward} COINS`);
      }
      const data = getVendorShopData(currentVendor);
      ui.openShop(coins, data.items, data.title);
      refreshStatus();
      return;
    }

    const data = getVendorShopData(currentVendor);
    const item = data.items.find((i) => i.id === id);
    if (!item || item.owned || item.disabled || coins < item.cost) return;
    coins -= item.cost;

    if (id === 'feast') {
      healPlayer(maxHP, true);
      flashMsg('FULL HEALTH RESTORED!');
      const next = getVendorShopData(currentVendor);
      ui.openShop(coins, next.items, next.title);
      refreshStatus();
      return;
    }

    shopOwned[id] = true;
    if (id === 'armor') armorTier = Math.max(armorTier, 1);
    if (id === 'sword') unlockWeapon('sword', true);
    if (id === 'whetstone') bonusMeleeDmg += 6;
    if (id === 'elixir') { maxHP += 30; healPlayer(maxHP, true); }
    if (id === 'charm') speedCharmMult = 1.18;

    applyEquipmentVisuals();
    spawnParticles(getActivePos(), 0xffe066, 16, { spread: 7, upRand: 4 });
    refreshStatus();

    const bothBoughtForRaid = gameMode === 'story' && storyStage === 3.5 && shopOwned.armor && shopOwned.sword;
    ui.closeShop();

    if (bothBoughtForRaid) {
      raidArmed = true;
      raidArmedPos.copy(getActivePos());
      ui.setObjective('GEARED FOR BATTLE', 'Step into the Ashenbrook village square with your newly forged steel.', 'Steel Armor & Broadsword equipped');
    }

    const modelMap = { armor: 'armor', sword: 'sword', whetstone: 'legend_sword', elixir: 'elixir', charm: 'charm' };
    showUnlockShowcase(modelMap[id] || 'sword', item.name.toUpperCase(), item.desc, () => {
      if (bothBoughtForRaid) {
        ui.showDialogue('YOUR STEEL IS FORGED! STEP OUT INTO THE VILLAGE SQUARE...', 4.5);
      } else {
        const next = getVendorShopData(currentVendor);
        ui.openShop(coins, next.items, next.title);
      }
    });
  },
  onCloseShop() { refreshStatus(); },
  onCreditsDone() {
    appState = 'playing';
    storyStage = 9;
    horseAvailable = true;
    horse.root.visible = true;
    knight.group.position.set(-1.5, 0, 10.5);
    knight.yaw = 0;
    camera.position.set(-1.5, 18.5, 28.0);
    horse.root.position.set(-5.5, 0, 9.5);
    horse.yaw = 0.4;
    scene.background.setHex(0x05090e);
    scene.fog.color.setHex(0x060b12);
    moonLight.color.setHex(0xcce4ff);
    spiritTrail.visible = false;
    objectiveBeacon.visible = false;
    activateRelicHunt();
    ui.showDialogue('YOUR WARHORSE AWAITS! PRESS [R] TO RIDE. ATTUNE ALL 5 ASHEN RELICS TO UNLOCK SPECIAL VALLEY TRIALS!', 7.5);
    refreshStatus();
  },
});

// Plain black HTML boot cover fades cleanly into the main menu
ui.hideLoadingScreen();
const bootCover = document.getElementById('boot-cover');
if (bootCover) {
  setTimeout(() => {
    bootCover.classList.add('fade-out');
    setTimeout(() => bootCover.remove(), 500);
  }, 1100);
}

function refreshStatus() {
  const wLabel = activeWeaponId ? WEAPON_DEFS[activeWeaponId].short : 'UNARMED';
  ui.updateStatus({
    hp: playerHP, maxHp: maxHP, coins, weaponLabel: wLabel,
    isRegening: playerHP < maxHP && timeSinceDamage >= 4.0,
    horseAvailable,
  });
}

function clearCombatEntities() {
  orbPool.forEach((o) => { o.active = false; o.mesh.visible = false; });
  arrowPool.forEach((a) => { a.active = false; a.mesh.visible = false; });
  hazardPool.forEach((h) => { h.active = false; h.g.visible = false; });
  orbLightPool.forEach((l) => { l.intensity = 0; });
}

function setStoryStage(stage) {
  storyStage = stage;
  const showGuide = stage >= 1 && stage < 8 && stage !== 4 && stage !== 7;
  spiritTrail.visible = showGuide;
  objectiveBeacon.visible = showGuide;

  if (stage === 1) {
    storyObjectivePos.copy(SHELTER_LOOT_POS);
    ui.setObjective('SEEK SHELTER', 'Step inside the half-broken snow shelter and search the crate with [T].', 'You are unarmed');
  } else if (stage === 2) {
    storyObjectivePos.copy(SNOW_MONUMENT_POS);
    ui.setObjective('SHIVERPEAK SANCTUM', 'Head towards the Frost Sanctum monument and defeat the Frostbound Sovereign.', 'Hold [SPACE / RMB] to lock-on & charge Bow');
  } else if (stage === 2.5) {
    storyObjectivePos.copy(bossLootGroup.position);
    ui.setObjective('CLAIM BOSS WEAPON', 'Walk over the fallen Frostcleaver and press [T] to claim it.', 'Coins auto-collected');
  } else if (stage === 3) {
    storyObjectivePos.copy(WEST_GATE_POS);
    ui.setObjective('JOURNEY TO ASHENBROOK', 'Follow the trail east through the open village sub-gate into Ashenbrook.');
  } else if (stage === 3.5) {
    storyObjectivePos.copy(BLACKSMITH_POS);
    ui.setObjective('VISIT THE BLACKSMITH', 'Press [T] at the Forge to buy Steel Armor & Broadsword.', 'Prepare before the raid');
  } else if (stage === 4) {
    storyObjectivePos.copy(VILLAGE_CENTER);
    ui.setObjective('DEFEND ASHENBROOK!', 'The Ashen Warden and his army are marching through the gate!', 'Defeat the Warden & his troops');
  } else if (stage === 5) {
    storyObjectivePos.copy(JUNGLE_RUINS_POS);
    ui.setObjective('EXPLORE DEEPWOOD JUNGLE', 'Venture south into the vast jungle and survive its dangers.', `Kill at least 3 hostile mobs (${jungleKills}/3) to proceed`);
  } else if (stage === 6) {
    storyObjectivePos.copy(DESERT_ENTRANCE_POS);
    ui.setObjective('THE SUNKEN SAND TEMPLE', 'Head east to the Desert Monument and press [T] at the glowing gate.');
  } else if (stage === 7) {
    ui.setObjective('SUN-FORGED PHARAOH', 'Dodge his desert assaults and strike when he tires.');
  } else if (stage === 7.5) {
    storyObjectivePos.copy(CALDERA_POS);
    ui.setObjective('THE ASHEN CALDERA', 'Follow the pointer north-east to the Obsidian Crucible to confront the Cinder Sovereign.', 'Final Boss awaits in the volcanic wastes');
  } else if (stage === 8) {
    ui.setObjective('IGNIS REX, CINDER SOVEREIGN', 'Stay outside his scorching aura and fire your Crossbow — rush in with melee blades when he overheats!');
  }
  objectiveBeacon.position.set(storyObjectivePos.x, 8, storyObjectivePos.z);
}

// --- BOSS ENTRY CUTSCENES ---
function startFrostBossCutscene() {
  frostBossTriggered = true;
  appState = 'cutscene';
  cutscene.type = 'frost_drop'; cutscene.timer = 0; cutscene.duration = 2.6; cutscene.impacted = false;
  isChargingRanged = false; bowCharge = 0;

  frostBoss.hp = frostBoss.maxHp; frostBoss.aiState = 'attack'; frostBoss.stateTimer = 5.5; frostBoss.attackTimer = 1.3;
  frostBoss.group.position.set(SNOW_MONUMENT_POS.x, 26, SNOW_MONUMENT_POS.z + 3.6);
  frostBoss.group.visible = true;
  activeBoss = frostBoss;
  ui.showDialogue('THE SKY SHATTERS ABOVE SHIVERPEAK SANCTUM!', 2.5);
}

function startWardenMarchCutscene() {
  raidArmed = false;
  setStoryStage(4);
  appState = 'cutscene';
  cutscene.type = 'warden_march'; cutscene.timer = 0; cutscene.duration = 3.2; cutscene.impacted = false;
  isChargingRanged = false; bowCharge = 0;

  mobs.filter((m) => m.role === 'snow').forEach((m) => { m.group.visible = true; });

  scene.background.setHex(0x140b0e); scene.fog.color.setHex(0x140b0e);
  wardenBoss.hp = wardenBoss.maxHp; wardenBoss.aiState = 'attack'; wardenBoss.stateTimer = 5.5; wardenBoss.attackTimer = 1.4; wardenBoss.airborne = 0;
  wardenBoss.group.position.set(0, 0, -14); wardenBoss.group.visible = true;
  activeBoss = wardenBoss;

  const raidOffsets = [[-3.2, -16], [3.2, -16], [-4.8, -12], [4.8, -12]];
  mobs.filter((m) => m.role === 'raid').forEach((m, idx) => {
    m.hp = m.maxHp; m.spawned = true; m.spawnTimer = 0;
    const [rx, rz] = raidOffsets[idx] || [0, -15];
    m.group.position.set(rx, 0, rz); m.group.visible = true;
  });
  ui.showDialogue('HORNS SOUND AT THE CITADEL GATE! THE ASHEN WARDEN MARCHES ON ASHENBROOK WITH HIS ARMY!', 3.1);
}

function startPharaohRiseCutscene() {
  appState = 'cutscene';
  cutscene.type = 'pharaoh_rise'; cutscene.timer = 0; cutscene.duration = 2.8; cutscene.impacted = false;
  isChargingRanged = false; bowCharge = 0;

  pharaohBoss.hp = pharaohBoss.maxHp; pharaohBoss.aiState = 'attack'; pharaohBoss.stateTimer = 6.0; pharaohBoss.attackTimer = 1.4;
  pharaohBoss.group.position.set(TEMPLE_ARENA_CENTER.x, -5.5, TEMPLE_ARENA_CENTER.z - 6);
  pharaohBoss.group.visible = true;
  activeBoss = pharaohBoss;
  spawnExpandingRing(TEMPLE_ARENA_CENTER, 0xffaa22, 9.5, 1.2);
  ui.showDialogue('GOLDEN SANDS SWIRL — THE SUN-FORGED PHARAOH RISES FROM HIS ETERNAL TOMB!', 2.7);
}

function startVolcanicBossCutscene() {
  volcanicBossTriggered = true;
  if (gameMode === 'story') setStoryStage(8);
  appState = 'cutscene';
  cutscene.type = 'volcanic_awaken'; cutscene.timer = 0; cutscene.duration = 3.0; cutscene.impacted = false;
  isChargingRanged = false; bowCharge = 0;

  scene.background.setHex(0x1c0b08);
  scene.fog.color.setHex(0x1c0b08);
  moonLight.color.setHex(0xffb580);

  volcanicBoss.hp = volcanicBoss.maxHp;
  volcanicBoss.aiState = 'attack';
  volcanicBoss.stateTimer = 6.8;
  volcanicBoss.attackTimer = 1.4;
  volcanicBoss.auraCooldown = 0;
  volcanicBoss.auraRing.visible = true;
  volcanicBoss.group.position.set(CALDERA_POS.x, -6.5, CALDERA_POS.z - 5.5);
  volcanicBoss.group.visible = true;
  activeBoss = volcanicBoss;

  spawnExpandingRing(CALDERA_POS, 0xff5511, 12.0, 1.2);
  ui.showDialogue('THE CALDERA SPLITS OPEN — IGNIS REX, THE CINDER SOVEREIGN, ASCENDS FROM THE MAGMA!', 3.0);
}

function resetWorldForMode(mode) {
  gameMode = mode;
  appState = 'playing';
  ui.setVisible(true);
  ui.resetArea();
  ui.hideTutorialHint();
  ui.closeShowcase();
  ui.closeShop();
  ui.closeWeaponWheel(false);
  ui.setBossWarning(null);
  clearCombatEntities();

  maxHP = 100;
  playerHP = maxHP;
  timeSinceDamage = 10;
  playerIFrames = 0;
  playerRedTint = 0;
  runTime = 0;
  jungleKills = 0;
  swampKills = 0;
  calderaKills = 0;
  relicsCollected = 0;
  postQuestStage = 0;
  trialHits = 0;
  raceGateIdx = 0;
  raceActive = false;
  raceTimer = 0;
  watchfiresLit = 0;

  bonusMeleeDmg = 0;
  bonusRangedDmg = 0;
  rangedChargeMult = 1.0;
  speedCharmMult = 1.0;
  horseBoostMult = 1.0;
  dashCooldownBase = 0.62;
  afterimagePool.forEach((a) => a.mat.color.setHex(0x66ffdd));

  activeBoss = null;
  pendingWeaponDrop = null;
  frostBossTriggered = false;
  raidArmed = false;
  raidCompleted = false;
  raidRewardTimer = 0;
  wheelHintShown = false;
  pharaohDefeated = false;
  volcanicBossTriggered = false;
  volcanicDefeated = false;

  bossLootGroup.visible = false;
  showcaseStage.visible = false;
  world.frostBeaconMesh.visible = true;
  world.relics.forEach((r) => { r.collected = false; r.group.visible = false; });
  trialTargets.forEach((tg) => { tg.hp = 1; tg.group.visible = false; });
  raceGateGroup.visible = false;
  watchfires.forEach((wf) => { wf.lit = false; wf.group.visible = false; });
  Object.keys(shopOwned).forEach((k) => { shopOwned[k] = false; });
  Object.values(sideQuests).forEach((q) => { q.accepted = false; q.claimed = false; });
  ui.setBossBar(null);
  ui.setInteract(null);

  scene.background.setHex(0x05090e); scene.fog.color.setHex(0x060b12); moonLight.color.setHex(0xcce4ff);

  if (isMounted) { isMounted = false; scene.add(knight.group); }
  knight.leftLeg.rotation.set(0, 0, 0); knight.rightLeg.rotation.set(0, 0, 0); knight.knockVel.set(0, 0, 0);

  [frostBoss, wardenBoss, pharaohBoss, volcanicBoss].forEach((b) => {
    b.hp = b.maxHp; b.group.visible = false; b.aiState = 'attack'; b.stateTimer = 5.5; b.attackTimer = 1.4;
    b.group.position.set(b.homeX, getWalkableY(b.homeX, b.homeZ), b.homeZ);
  });

  if (mode === 'story') {
    coins = 0; armorTier = 0; horseAvailable = false; horse.root.visible = false;
    unlockedWeapons = []; activeWeaponId = null;
    world.shelterLoot.visible = true;

    const sy = getWalkableY(SNOW_SPAWN.x, SNOW_SPAWN.z);
    knight.group.position.set(SNOW_SPAWN.x, sy, SNOW_SPAWN.z);
    knight.yaw = Math.atan2(SHELTER_POS.x - SNOW_SPAWN.x, SHELTER_POS.z - SNOW_SPAWN.z);
    camera.position.set(SNOW_SPAWN.x, sy + 18.5, SNOW_SPAWN.z + 17.5);

    mobs.forEach((m) => {
      m.hp = m.maxHp; m.spawned = false; m.spawnTimer = 0; m.knockVel.set(0, 0, 0);
      m.group.position.set(m.homeX, getWalkableY(m.homeX, m.homeZ), m.homeZ);
      m.group.visible = m.role !== 'raid' && m.role !== 'snow';
    });
    setStoryStage(1);
    ui.showDialogue('YOU AWAKE UNARMED IN THE FROSTLANDS. ENTER THE HALF-BROKEN SHELTER AHEAD.', 5.0);
  } else {
    storyStage = 9;
    coins = 250; armorTier = 2; horseAvailable = true; horse.root.visible = true;
    world.shelterLoot.visible = false;
    unlockedWeapons = ['legend_sword', 'frostcleaver', 'khopesh', 'crossbow', 'sword'];
    activeWeaponId = 'legend_sword';
    shopOwned.armor = shopOwned.sword = true;

    knight.group.position.set(-1.5, 0, 10.5); knight.yaw = 0;
    camera.position.set(-1.5, 18.5, 28.0);
    horse.root.position.set(-5.5, 0, 9.5); horse.speed = 0;

    mobs.forEach((m) => {
      m.hp = m.maxHp; m.spawned = false; m.spawnTimer = 0; m.knockVel.set(0, 0, 0);
      m.group.position.set(m.homeX, getWalkableY(m.homeX, m.homeZ), m.homeZ);
      m.group.visible = m.role !== 'raid';
    });
    spiritTrail.visible = false; objectiveBeacon.visible = false;
    activateRelicHunt();
    ui.showDialogue('OPEN WORLD: ALL WEAPONS IN [E] WHEEL. MOUNT [R], ATTUNE ALL 5 RELICS FOR SPECIAL TRIALS & FACE IGNIS REX!', 6.5);
  }

  applyEquipmentVisuals();
  ui.updateArea(getAreaInfo(knight.group.position.x, knight.group.position.z), false);
  refreshStatus();
}

const menu = createGameMenu({
  onStartStory: () => resetWorldForMode('story'),
  onStartOpen: () => resetWorldForMode('open'),
  onResume: () => { appState = 'playing'; ui.setVisible(true); },
});

// =========================================================
// 8. COMBAT, DEFEAT RESET & SYNCHRONOUS INTERACTIONS
// =========================================================
function getAllHostiles() {
  const list = mobs.filter((m) => m.group.visible && m.hp > 0);
  if (activeBoss && activeBoss.group.visible && activeBoss.hp > 0) list.push(activeBoss);
  return list;
}

function getAllShootableTargets() {
  const list = getAllHostiles();
  if (postQuestStage === 1) {
    trialTargets.forEach((tg) => { if (tg.group.visible && tg.hp > 0) list.push(tg); });
  }
  return list;
}

function findNearestHostile(maxRange = 30) {
  const p = getActivePos();
  let best = null, bestD = maxRange;
  getAllShootableTargets().forEach((h) => {
    const d = h.group.position.distanceTo(p);
    if (d < bestD) { bestD = d; best = h; }
  });
  return best;
}

function healPlayer(amount, showPillar = false) {
  playerHP = Math.min(maxHP, playerHP + amount);
  const p = getActivePos();
  ui.triggerHealFlash();
  ui.spawnFloatText(p, `+${Math.round(amount)}`, '#66ffbb', true);
  spawnExpandingRing(p, 0x66ffbb, 3.5, 0.48);
  if (showPillar) { healPillar.position.set(p.x, p.y + 6.5, p.z); healPillar.visible = true; healPillarTimer = 0.45; }
  refreshStatus();
}

function triggerPlayerDefeat() {
  appState = 'defeat'; defeatTimer = 2.3;
  isChargingRanged = false; bowCharge = 0;
  ui.closeWeaponWheel(false);
  clearCombatEntities(); ui.setBossBar(null); ui.setBossWarning(null);
  ui.showDefeatBanner('Returning to retry the objective...', 2200);
}

function finishDefeatReset() {
  appState = 'playing'; playerHP = maxHP; timeSinceDamage = 10; playerIFrames = 1.2;
  knight.knockVel.set(0, 0, 0);
  if (isMounted) { isMounted = false; scene.add(knight.group); }

  if (gameMode === 'story' && storyStage === 2) {
    activeBoss = null; frostBoss.group.visible = false; frostBoss.hp = frostBoss.maxHp;
    frostBossTriggered = false; world.frostBeaconMesh.visible = true;
    knight.group.position.set(SHELTER_POS.x + 2, getWalkableY(SHELTER_POS.x + 2, SHELTER_POS.z + 3), SHELTER_POS.z + 3);
    setStoryStage(2);
  } else if (gameMode === 'story' && storyStage === 4) {
    activeBoss = null; wardenBoss.group.visible = false;
    mobs.filter((m) => m.role === 'raid').forEach((m) => { m.group.visible = false; m.hp = m.maxHp; });
    scene.background.setHex(0x05090e); scene.fog.color.setHex(0x060b12);
    knight.group.position.set(-7.5, 0, -33.5);
    startWardenMarchCutscene();
  } else if (isInTempleArena(knight.group.position.x, knight.group.position.z) || storyStage === 7) {
    activeBoss = null; pharaohBoss.group.visible = false; pharaohBoss.hp = pharaohBoss.maxHp;
    scene.background.setHex(0x05090e); scene.fog.color.setHex(0x060b12); moonLight.color.setHex(0xcce4ff);
    const rx = DESERT_ENTRANCE_POS.x - 5, rz = DESERT_ENTRANCE_POS.z, ry = getWalkableY(rx, rz);
    knight.group.position.set(rx, ry, rz);
    camera.position.set(rx, ry + 18.5, rz + 17.5);
    if (gameMode === 'story') setStoryStage(6);
  } else if (storyStage === 8 || activeBoss?.id === 'volcanic') {
    activeBoss = null; volcanicBoss.group.visible = false; volcanicBoss.hp = volcanicBoss.maxHp;
    volcanicBossTriggered = false;
    scene.background.setHex(0x05090e); scene.fog.color.setHex(0x060b12); moonLight.color.setHex(0xcce4ff);
    knight.group.position.set(CALDERA_POS.x, getWalkableY(CALDERA_POS.x, CALDERA_POS.z + 22), CALDERA_POS.z + 22);
    if (gameMode === 'story') setStoryStage(7.5);
  } else {
    knight.group.position.set(-1.5, 0, 10.5);
  }
  refreshStatus();
}

function damagePlayer(amount, sourcePos, knockStrength = 9.2) {
  if (playerIFrames > 0 || dashTimer > 0 || appState !== 'playing') return;
  const defenseMult = armorTier === 2 ? 0.66 : armorTier === 1 ? 0.82 : 1.0;
  const finalDmg = Math.max(5, Math.round(amount * defenseMult));
  playerHP = Math.max(0, playerHP - finalDmg);
  timeSinceDamage = 0; playerIFrames = 0.65; playerRedTint = 0.3; shake = 0.65;

  const p = getActivePos();
  ui.triggerDamageUI(); ui.spawnFloatText(p, `-${finalDmg}`, '#ff5555', false);
  spawnParticles(p, 0xff4433, 12, { spread: 8, upRand: 4 });
  if (sourcePos && !isMounted) {
    const kb = new THREE.Vector3(p.x - sourcePos.x, 0, p.z - sourcePos.z);
    if (kb.lengthSq() > 0.001) kb.normalize().multiplyScalar(knockStrength);
    knight.knockVel.copy(kb);
  }
  if (playerHP <= 0) triggerPlayerDefeat();
  refreshStatus();
}

function triggerJungleWeaponWheelHint() {
  if (wheelHintShown || gameMode !== 'story' || storyStage !== 5) return;
  wheelHintShown = true;
  ui.showTutorialHint(
    'ARSENAL TACTIC · WEAPON WHEEL',
    'Hold <kbd>E</kbd> to slow time and swap arms — fire the <b>Ashen Crossbow</b> from afar or chill tough foes with <b>Frostcleaver</b> during boss fights.',
    9.5
  );
}

function hitTrialTarget(tg) {
  if (tg.hp <= 0) return;
  tg.hp = 0;
  tg.group.visible = false;
  trialHits++;
  coins += 25;
  shake = 0.3;
  spawnParticles(tg.group.position, 0x66ffee, 18, { spread: 9, upMin: 2, upRand: 4 });
  spawnExpandingRing(tg.group.position, 0xffe07d, 4.0, 0.45);
  ui.spawnFloatText(tg.group.position, `SHATTERED (${trialHits}/6)`, '#66ffee', true);

  if (trialHits >= trialTargets.length) {
    coins += 150;
    rangedChargeMult = 1.45;
    bonusRangedDmg += 10;
    startGrandPrixQuest();
    showUnlockShowcase(
      'crossbow',
      'HAWK-EYE QUIVER UNLOCKED',
      'Marksman Trial complete (+150 Coins)! Crossbow charges 45% faster & deals +10 bolt damage. Next: Valley Grand Prix!',
      () => ui.showDialogue('VALLEY GRAND PRIX OPEN! MOUNT YOUR WARHORSE [R] & FOLLOW THE POINTER TO SILVERSTREAM BRIDGE!', 6.0)
    );
  } else {
    updatePostRelicObjective();
  }
  refreshStatus();
}

function damageEnemy(enemy, amount, fromPos, isHeavy = false, applyChill = false) {
  if (enemy.isTrialTarget) { hitTrialTarget(enemy); return; }
  if (enemy.hp <= 0) return;
  if (enemy.role === 'jungle') triggerJungleWeaponWheelHint();

  const tiredMult = enemy.id === 'volcanic' ? 1.42 : 1.32;
  const finalAmt = enemy.isBoss && enemy.aiState === 'tired' ? Math.round(amount * tiredMult) : amount;
  enemy.hp = Math.max(0, enemy.hp - finalAmt);
  enemy.hitFlash = 0.1;
  if (applyChill) enemy.chillTimer = 2.4;
  if (!enemy.isBoss) enemy.stagger = Math.max(enemy.stagger, isHeavy ? 0.32 : 0.18);

  const kb = new THREE.Vector3(enemy.group.position.x - fromPos.x, 0, enemy.group.position.z - fromPos.z);
  if (kb.lengthSq() > 0.001) kb.normalize().multiplyScalar(enemy.isBoss ? 1.4 : isHeavy ? 8.5 : 5.5);
  enemy.knockVel.copy(kb);

  hitstop = isHeavy ? 0.055 : 0.035;
  shake = Math.max(shake, isHeavy ? 0.45 : 0.28);
  ui.spawnFloatText(enemy.group.position, `${finalAmt}`, isHeavy ? '#66ffee' : '#ffe066', isHeavy);
  spawnParticles(enemy.group.position, applyChill ? 0x88eeff : isHeavy ? 0x66ffee : 0xffcc55, isHeavy ? 14 : 9, { spread: 8, upRand: 4 });

  if (enemy.hp <= 0) {
    enemy.group.visible = false;
    const ep = enemy.group.position;
    spawnParticles(ep, enemy.accentHex, 20, { spread: 5, upMin: 2.2, upRand: 4, gravity: -1.8, life: 0.9 });
    if (enemy.heavy) spawnParticles(ep, 0xc8c2b4, 14, { spread: 10, upMin: 3.5, upRand: 5.5, gravity: 18, life: 0.85, bounce: true, scale: 1.3 });
    spawnSoulRise(ep);

    if (enemy.isBoss) {
      handleBossDefeated(enemy);
    } else {
      healPlayer(Math.round(maxHP * 0.25), true);
      if (enemy.coins) { coins += enemy.coins; ui.spawnFloatText(ep, `+${enemy.coins} COINS`, '#ffd466', false); }
      if (enemy.role === 'jungle') {
        jungleKills++;
        if (gameMode === 'story' && storyStage === 5) {
          if (jungleKills >= 3) {
            setStoryStage(6);
            ui.showDialogue('YOU HAVE SURVIVED THE DEEPWOOD. HEAD EAST TO THE SUNKEN SAND TEMPLE.', 6.0);
          } else {
            setStoryStage(5);
          }
        }
      } else if (enemy.role === 'swamp') {
        swampKills++;
      } else if (enemy.role === 'caldera') {
        calderaKills++;
      }
      checkRaidComplete();
      flashMsg(`${enemy.name.toUpperCase()} DEFEATED!`);
    }
  }
  refreshStatus();
}

function checkRaidComplete() {
  if (gameMode !== 'story' || storyStage !== 4 || raidCompleted) return;
  const raidAlive = mobs.some((m) => m.role === 'raid' && m.hp > 0);
  if (!raidAlive && wardenBoss.hp <= 0) {
    raidCompleted = true;
    activeBoss = null; ui.setBossBar(null); ui.setBossWarning(null);
    scene.background.setHex(0x05090e); scene.fog.color.setHex(0x060b12);

    world.setVillageCheering(10.0);
    [[-8, -32, 'OUR HERO!'], [8, -34, 'HUZZAH!'], [-8, -45, 'ASHENBROOK LIVES!'], [8, -45, 'THANK YOU!']].forEach(([vx, vz, txt], i) => {
      setTimeout(() => ui.spawnFloatText({ x: vx, y: 1.6, z: vz }, txt, '#ffe07d', true), i * 260);
    });
    ui.showDialogue('THE VILLAGERS ERUPT IN CHEERS AND APPLAUSE! ASHENBROOK STANDS FREE — THEY PRESENT YOU THEIR SACRED RELICS!', 5.5);
    raidRewardTimer = 1.8;
  }
}

function grantRaidChampionRewards() {
  armorTier = 2;
  unlockWeapon('legend_sword', true);
  unlockWeapon('crossbow', false);
  healPlayer(maxHP, true);
  applyEquipmentVisuals();

  setStoryStage(jungleKills >= 3 ? 6 : 5);

  showUnlockShowcase('legend_armor', 'LEGENDARY ASHEN ARMOR', 'Blessed golden-rune plate with animated halo & high defense', () => {
    showUnlockShowcase('legend_sword', 'SUNFORGED BLADE', 'Swift village-blessed legendary sword', () => {
      showUnlockShowcase('crossbow', 'ASHEN CROSSBOW', 'Replaces your Hunter Bow — hold [SPACE / RMB] to charge piercing bolts');
    });
  });
}

function handleBossDefeated(boss) {
  if (boss.id === 'frost') {
    activeBoss = null; ui.setBossBar(null); ui.setBossWarning(null);
    healPlayer(maxHP, true); coins += 95;
    ui.spawnFloatText(boss.group.position, '+95 COINS', '#ffd466', true);

    const dropX = SNOW_MONUMENT_POS.x;
    const dropZ = SNOW_MONUMENT_POS.z + 3.4;
    bossLootGroup.position.set(dropX, getWalkableY(dropX, dropZ), dropZ);
    bossLootGroup.visible = true;
    pendingWeaponDrop = 'frostcleaver';

    setStoryStage(2.5);
    ui.showDialogue('FROSTBOUND SOVEREIGN FALLS! WALK OVER THE FROSTCLEAVER AND PRESS [T] TO CLAIM IT.', 5.5);
  } else if (boss.id === 'warden') {
    ui.setBossBar(null); ui.setBossWarning(null);
    flashMsg('THE WARDEN FALLS! CLEAR ANY REMAINING TROOPS.');
    checkRaidComplete();
  } else if (boss.id === 'pharaoh') {
    pharaohDefeated = true; activeBoss = null; ui.setBossBar(null); ui.setBossWarning(null); clearCombatEntities();
    coins += 140;
    unlockWeapon('khopesh', false);

    // Auto-teleport cleanly outside the Sunken Sand Temple so the 3D pointer & path to Caldera appear immediately
    const exitX = DESERT_ENTRANCE_POS.x - 5.0;
    const exitZ = DESERT_ENTRANCE_POS.z;
    const exitY = getWalkableY(exitX, exitZ);
    knight.group.position.set(exitX, exitY, exitZ);
    knight.yaw = Math.atan2(CALDERA_POS.x - exitX, CALDERA_POS.z - exitZ);
    knight.knockVel.set(0, 0, 0);
    camera.position.set(exitX, exitY + 18.5, exitZ + 17.5);
    camera.lookAt(exitX, exitY + 1.0, exitZ - 1.2);
    scene.background.setHex(0x05090e);
    scene.fog.color.setHex(0x060b12);
    moonLight.color.setHex(0xcce4ff);

    healPlayer(maxHP, true);
    ui.spawnFloatText(knight.group.position, '+140 COINS', '#ffd466', true);
    spawnExpandingRing(knight.group.position, 0xffcc44, 5.5, 0.7);

    if (gameMode === 'story') {
      setStoryStage(7.5);
      ui.showDialogue('THE PHARAOH FALLS! YOU ARE RETURNED TO THE DUNES — FOLLOW THE POINTER NORTH-EAST TO THE ASHEN CALDERA!', 6.5);
    }
    showUnlockShowcase('khopesh', 'SOLAR KHOPESH', 'Curved desert blade forged of sun-gold — press [E] to equip anytime');
  } else if (boss.id === 'volcanic') {
    volcanicDefeated = true; activeBoss = null; ui.setBossBar(null); ui.setBossWarning(null); clearCombatEntities();
    scene.background.setHex(0x05090e); scene.fog.color.setHex(0x060b12); moonLight.color.setHex(0xcce4ff);
    if (gameMode === 'story') {
      appState = 'celebrate'; celebrateTimer = 3.6; confettiTick = 0;
      ui.setObjective(null);
      ui.showDialogue('IGNIS REX IS VANQUISHED! THE VOLCANIC CURSE SHATTERS ACROSS THE VALLEY!', 3.4);
    } else {
      coins += 200; healPlayer(maxHP, true);
      ui.showDialogue('IGNIS REX DEFEATED! +200 COINS AWARDED.', 5.0);
    }
  }
}

function triggerMeleeAttack() {
  if (appState !== 'playing' || ui.isBlockingInput() || ui.isWheelOpen() || swordCooldown > 0) return;
  const meleeId = getPreferredMeleeId();
  if (!meleeId) { flashMsg('NO MELEE WEAPON — HOLD [SPACE / RMB] FOR BOW'); return; }
  if (activeWeaponId !== meleeId) { activeWeaponId = meleeId; applyEquipmentVisuals(); refreshStatus(); }

  const w = WEAPON_DEFS[meleeId];
  comboStep = comboResetTimer > 0 ? (comboStep % 3) + 1 : 1;
  comboResetTimer = 0.85; swordSwingTotal = w.swingDur; swordSwingTimer = w.swingDur;
  swordCooldown = comboStep === 3 ? w.cd + 0.16 : w.cd;

  const p = getActivePos(), yaw = getActiveYaw();
  const fwdX = Math.sin(yaw), fwdZ = Math.cos(yaw);
  if (!isMounted) knight.speed = Math.max(knight.speed, 7.6);

  knight.slashArc.rotation.z = comboStep === 2 ? -0.35 : 0.35;
  knight.slashArc.scale.setScalar((w.reach / 3.0) * (comboStep === 3 ? 1.15 : 0.95));
  knight.slashArc.material.color.setHex(w.arcHex);
  knight.slashArc.material.opacity = 0.9;

  const reach = (isMounted ? w.reach + 0.55 : w.reach) + (comboStep === 3 ? 0.3 : 0);
  const dmg = (comboStep === 3 ? w.heavyDmg : w.dmg) + bonusMeleeDmg;
  getAllHostiles().forEach((m) => {
    const dx = m.group.position.x - p.x, dz = m.group.position.z - p.z;
    const dist = Math.hypot(dx, dz);
    const hitReach = m.id === 'volcanic' ? reach + 1.1 : reach;
    if (dist > hitReach) return;
    if ((dx * fwdX + dz * fwdZ) / (dist || 1) > 0.05 || dist < 1.6) {
      damageEnemy(m, dmg, p, comboStep === 3, Boolean(w.chill));
    }
  });
}

function startRangedCharge() {
  if (appState !== 'playing' || ui.isBlockingInput() || ui.isWheelOpen() || isChargingRanged) return;
  const rangedId = getPreferredRangedId();
  if (!rangedId) { flashMsg('NO BOW OR CROSSBOW YET'); return; }
  activeWeaponId = rangedId; applyEquipmentVisuals(); refreshStatus();
  isChargingRanged = true; bowCharge = 0.08;
  lockedTarget = findNearestHostile(36);
}

function releaseRangedShot() {
  if (!isChargingRanged) return;
  isChargingRanged = false;
  const rangedId = getPreferredRangedId();
  if (!rangedId || rangedCooldown > 0) { bowCharge = 0; return; }
  const w = WEAPON_DEFS[rangedId];
  rangedCooldown = w.cd;

  const slot = arrowPool.find((a) => !a.active);
  if (slot) {
    const p = getActivePos(), power = Math.min(1, bowCharge);
    slot.active = true;
    slot.dmg = Math.round(THREE.MathUtils.lerp(w.dmgMin, w.dmgMax, power)) + bonusRangedDmg;
    slot.life = 1.85; slot.hex = w.color;
    slot.target = lockedTarget && lockedTarget.hp > 0 && lockedTarget.group.visible ? lockedTarget : null;
    slot.mesh.material.color.setHex(w.color);
    slot.mesh.position.set(p.x, p.y + 1.45, p.z);

    let aimDir;
    if (slot.target) aimDir = new THREE.Vector3(slot.target.group.position.x - p.x, 0, slot.target.group.position.z - p.z).normalize();
    else { const yaw = getActiveYaw(); aimDir = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)); }

    slot.vel.copy(aimDir).multiplyScalar(w.speed * (0.75 + power * 0.45));
    slot.mesh.rotation.y = Math.atan2(aimDir.x, aimDir.z);
    slot.mesh.visible = true;
    spawnParticles(slot.mesh.position, w.color, 6, { spread: 4, upRand: 2, life: 0.25 });
  }
  bowCharge = 0; lockedTarget = null;
}

function getCurrentInteractContext() {
  const p = getActivePos();
  if (gameMode === 'story' && storyStage === 1 && world.shelterLoot.visible) {
    const dist = Math.hypot(p.x - SHELTER_LOOT_POS.x, p.z - SHELTER_LOOT_POS.z);
    const inFrontOfWalls = p.z > SHELTER_POS.z - 2.25 && p.x > SHELTER_POS.x - 2.65;
    if (dist < 3.4 && inFrontOfWalls) return { type: 'shelter', label: 'LOOT SHELTER (HUNTER BOW & 45 COINS)' };
  }
  if (pendingWeaponDrop && bossLootGroup.visible && p.distanceTo(bossLootGroup.position) < 4.5) {
    return { type: 'weapon_drop', label: `PICK UP ${WEAPON_DEFS[pendingWeaponDrop].name}` };
  }
  if (!isInTempleArena(p.x, p.z)) {
    if (p.distanceTo(BLACKSMITH_POS) < 5.0) return { type: 'vendor', vendor: 'blacksmith', label: 'TRADE WITH BLACKSMITH' };
    if (p.distanceTo(HERBALIST_POS) < 5.0) return { type: 'vendor', vendor: 'herbalist', label: isPostGameUnlocked() ? 'SPEAK WITH HERBALIST (ELIXIRS & BOUNTY)' : 'HERBALIST (UNLOCKS AFTER STORY)' };
    if (p.distanceTo(TAVERN_KEEPER_POS) < 5.0) return { type: 'vendor', vendor: 'tavern', label: isPostGameUnlocked() ? 'VISIT TAVERN KEEPER (FEAST & BOUNTIES)' : 'TAVERN KEEPER (UNLOCKS AFTER STORY)' };
  }
  if (p.distanceTo(DESERT_ENTRANCE_POS) < 5.5 && !isInTempleArena(p.x, p.z)) {
    if (gameMode === 'open' || (storyStage >= 6 && !pharaohDefeated)) return { type: 'temple_enter', label: 'ENTER SUNKEN SAND TEMPLE' };
  }
  if (isInTempleArena(p.x, p.z) && (!activeBoss || activeBoss.hp <= 0) && p.z > TEMPLE_ARENA_CENTER.z + 12) {
    return { type: 'temple_exit', label: 'LEAVE SUNKEN SAND TEMPLE' };
  }
  for (let i = 0; i < world.relics.length; i++) {
    const r = world.relics[i];
    if (!r.collected && r.group.visible && p.distanceTo(r.pos) < 4.2) {
      return { type: 'relic', relic: r, label: `ATTUNE RELIC: ${r.name.toUpperCase()}` };
    }
  }
  if (postQuestStage === 3) {
    for (let i = 0; i < watchfires.length; i++) {
      const wf = watchfires[i];
      if (!wf.lit && wf.group.visible && p.distanceTo(wf.pos) < 4.5) {
        return { type: 'watchfire', wf, label: `IGNITE WATCHFIRE: ${wf.name.toUpperCase()}` };
      }
    }
  }
  return null;
}

function handleInteract() {
  const ctx = getCurrentInteractContext();
  if (!ctx) return;
  const p = getActivePos();

  if (ctx.type === 'shelter') {
    world.shelterLoot.visible = false;
    unlockWeapon('bow', true);
    coins += 45;
    setStoryStage(2);
    spawnParticles(p, 0xffe066, 20, { spread: 7, upRand: 5 });
    showUnlockShowcase('bow', 'HUNTER BOW & 45 COINS', 'Hold [SPACE / RIGHT CLICK] to lock onto foes & draw your bow', () => {
      ui.showTutorialHint(
        'HOW TO USE YOUR BOW',
        'Hold <kbd>SPACE</kbd> or <kbd>RIGHT CLICK</kbd> to lock onto an enemy and draw the bowstring, then release to fire!',
        10.5
      );
    });
  } else if (ctx.type === 'weapon_drop') {
    const id = pendingWeaponDrop;
    pendingWeaponDrop = null;
    bossLootGroup.visible = false;
    unlockWeapon(id, true);
    setStoryStage(3);
    spawnExpandingRing(p, 0x88eeff, 4.2, 0.55);
    showUnlockShowcase(id, WEAPON_DEFS[id].name, WEAPON_DEFS[id].desc, () => {
      ui.showDialogue('FROSTCLEAVER CLAIMED! PRESS [E] FOR THE SLOW-MO WEAPON WHEEL. HEAD EAST THROUGH THE VILLAGE SUB-GATE.', 6.0);
    });
  } else if (ctx.type === 'vendor') {
    if (gameMode === 'story' && storyStage === 3 && ctx.vendor === 'blacksmith') setStoryStage(3.5);
    currentVendor = ctx.vendor;
    const data = getVendorShopData(currentVendor);
    ui.openShop(coins, data.items, data.title);
  } else if (ctx.type === 'temple_enter') {
    if (isMounted) toggleMount();
    knight.group.position.set(TEMPLE_ARENA_CENTER.x, 0, TEMPLE_ARENA_CENTER.z + 13);
    knight.yaw = Math.PI;
    camera.position.set(TEMPLE_ARENA_CENTER.x, 16.5, TEMPLE_ARENA_CENTER.z + 28);
    clearCombatEntities();
    scene.background.setHex(0x1a120a); scene.fog.color.setHex(0x1a120a); moonLight.color.setHex(0xffd28a);
    if (!pharaohDefeated) {
      if (gameMode === 'story') setStoryStage(7);
      startPharaohRiseCutscene();
    } else {
      ui.showDialogue('THE INNER SUN SANCTUM LIES SILENT. WALK SOUTH TO LEAVE.', 5.0);
    }
  } else if (ctx.type === 'temple_exit') {
    const ex = DESERT_ENTRANCE_POS.x - 5, ez = DESERT_ENTRANCE_POS.z, ey = getWalkableY(ex, ez);
    knight.group.position.set(ex, ey, ez);
    camera.position.set(ex, ey + 18.5, ez + 17.5);
    scene.background.setHex(0x05090e); scene.fog.color.setHex(0x060b12); moonLight.color.setHex(0xcce4ff);
  } else if (ctx.type === 'relic') {
    const r = ctx.relic;
    r.collected = true; r.group.visible = false;
    relicsCollected++; coins += 50;
    spawnExpandingRing(r.pos, r.hex, 5.2, 0.65);
    spawnParticles(r.pos, r.hex, 26, { spread: 9, upMin: 2.5, upRand: 5, life: 0.8 });
    const allDone = relicsCollected >= world.relics.length;
    if (allDone) { maxHP += 50; healPlayer(maxHP, true); }
    else healPlayer(40, true);
    updateRelicObjective();
    showUnlockShowcase(
      'relic',
      allDone ? 'CHAMPION OF THE VALLEY' : r.name.toUpperCase(),
      allDone
        ? 'All 5 Ashen Relics attuned (+50 Max HP)! New Side Quests unlocked — start with Marksman Trial at Moonfall Waterfall!'
        : `Ashen Relic attuned (${relicsCollected}/${world.relics.length}) · +50 Coins`,
      () => {
        if (allDone) ui.showDialogue("NEW SIDE QUEST: MARKSMAN'S TRIAL! FOLLOW THE POINTER TO MOONFALL WATERFALL & SNIPE 6 ARCANE CRYSTALS!", 6.5);
      }
    );
  } else if (ctx.type === 'watchfire') {
    const wf = ctx.wf;
    wf.lit = true;
    wf.idleRing.visible = false;
    wf.flame.visible = true;
    wf.skyBeam.visible = true;
    watchfiresLit++;
    coins += 40;
    shake = 0.45;
    healPlayer(35, true);
    spawnExpandingRing(wf.pos, 0xffaa22, 6.2, 0.65);
    spawnParticles(wf.pos, 0xffb347, 28, { spread: 10, upMin: 3, upRand: 5, life: 0.9 });
    ui.spawnFloatText(wf.pos, `WATCHFIRE LIT (${watchfiresLit}/4)`, '#ffcf66', true);

    if (watchfiresLit >= watchfires.length) {
      coins += 200;
      postQuestStage = 4;
      dashCooldownBase = 0.4;
      afterimagePool.forEach((a) => a.mat.color.setHex(0xffcf55));
      updatePostRelicObjective();
      showUnlockShowcase(
        'relic',
        'EMBER DASH BLESSING',
        'All 4 Ancient Watchfires lit (+200 Coins)! Dash cooldown cut by 35% with golden trails. You are a True Legend of Ash!'
      );
    } else {
      updatePostRelicObjective();
    }
  }
  refreshStatus();
}

function toggleMount() {
  if (appState !== 'playing' || !horseAvailable) return;
  if (isInTempleArena(getActivePos().x, getActivePos().z)) { flashMsg('CANNOT RIDE INSIDE TEMPLE'); return; }
  if (isMounted) {
    isMounted = false; scene.add(knight.group);
    const dx = horse.root.position.x + Math.cos(horse.yaw) * 1.6, dz = horse.root.position.z - Math.sin(horse.yaw) * 1.6;
    knight.group.position.set(dx, getWalkableY(dx, dz), dz);
    knight.yaw = horse.yaw; knight.group.rotation.set(0, knight.yaw, 0);
    knight.leftLeg.rotation.set(0, 0, 0); knight.rightLeg.rotation.set(0, 0, 0);
    flashMsg('DISMOUNTED');
  } else if (knight.group.position.distanceTo(horse.root.position) < 5.0) {
    isMounted = true; horse.calling = false;
    horse.seatPivot.add(knight.group);
    knight.group.position.set(0, 0, 0); knight.group.rotation.set(0, 0, 0);
    knight.leftLeg.rotation.set(0.35, 0, 0.35); knight.rightLeg.rotation.set(0.35, 0, -0.35);
    flashMsg('MOUNTED WARHORSE');
  } else {
    horse.calling = true; flashMsg('WHISTLED FOR WARHORSE...');
  }
}

function spawnOrb(origin, target, colorHex, owner, speed = 8.4, dmg = 16) {
  const slot = orbPool.find((o) => !o.active);
  if (!slot) return;
  slot.active = true; slot.colorHex = colorHex; slot.owner = owner; slot.dmg = dmg;
  slot.mesh.material.color.setHex(colorHex);
  slot.mesh.position.set(origin.x, origin.y + 1.35, origin.z);
  slot.mesh.visible = true;
  slot.vel.set(target.x - origin.x, 0, target.z - origin.z).normalize().multiplyScalar(speed);
}

// =========================================================
// 9. INPUT HANDLERS
// =========================================================
window.addEventListener('blur', () => {
  Object.keys(keys).forEach((k) => { keys[k] = false; });
  isChargingRanged = false;
  bowCharge = 0;
  lockedTarget = null;
});

window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'Escape') {
    if (ui.isShowcaseOpen()) { ui.closeShowcase(); return; }
    if (ui.isShopOpen()) { ui.closeShop(); return; }
    if (ui.isWheelOpen()) { ui.closeWeaponWheel(false); return; }
    if (appState === 'menu') {
      if (!menu.goBack() && gameMode) { appState = 'playing'; menu.close(); ui.setVisible(true); }
    } else if (appState === 'playing' && gameMode) {
      appState = 'menu'; ui.setVisible(false); menu.open();
    }
    return;
  }
  if (appState !== 'playing') return;

  if (e.code === 'KeyE' && !e.repeat && !ui.isShopOpen() && !ui.isShowcaseOpen()) {
    e.preventDefault();
    if (ui.isWheelOpen()) ui.closeWeaponWheel(true);
    else {
      isChargingRanged = false; bowCharge = 0;
      wheelOpenedAt = performance.now();
      ui.openWeaponWheel(unlockedWeapons.map((id) => WEAPON_DEFS[id]), activeWeaponId);
    }
    return;
  }
  if (ui.isBlockingInput() || ui.isWheelOpen()) return;

  if (e.code === 'Space' && !e.repeat) { e.preventDefault(); startRangedCharge(); }
  if (e.code === 'KeyT' && !e.repeat) handleInteract();
  if (e.code === 'KeyR' && !e.repeat) toggleMount();
  if (e.code === 'KeyG' && !e.repeat && horseAvailable && !isMounted) { horse.calling = true; flashMsg('WHISTLED FOR WARHORSE...'); }
  if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !isMounted && dashCooldown <= 0) {
    dashTimer = 0.21; dashCooldown = dashCooldownBase; dashAfterimageTick = 0;
    spawnParticles(knight.group.position, dashCooldownBase < 0.5 ? 0xffcf55 : getBiomeDustColor(knight.group.position.x, knight.group.position.z), 7, { spread: 5.5, upMin: 1, upRand: 2, gravity: 10, life: 0.35 });
  }
});

window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
  if (e.code === 'Space' && isChargingRanged) releaseRangedShot();
  if (e.code === 'KeyE' && ui.isWheelOpen() && performance.now() - wheelOpenedAt > 220) ui.closeWeaponWheel(true);
});

window.addEventListener('contextmenu', (e) => { if (appState === 'playing') e.preventDefault(); });
window.addEventListener('pointerdown', (e) => {
  if (appState !== 'playing' || ui.isBlockingInput() || ui.isWheelOpen()) return;
  if (e.target.closest('#menu-overlay') || e.target.closest('#minimap-wrap') || e.target.closest('#fullmap-overlay')) return;
  if (e.button === 2) startRangedCharge();
  else if (e.button === 0) triggerMeleeAttack();
});
window.addEventListener('pointerup', (e) => {
  if (e.button === 2 && isChargingRanged) releaseRangedShot();
});

window.addEventListener('resize', () => {
  const newDpr = Math.min(window.devicePixelRatio, 1.25);
  camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
  renderer.setPixelRatio(newDpr); renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  asciiPass.uniforms.uResolution.value.set(window.innerWidth * newDpr, window.innerHeight * newDpr);
});

// =========================================================
// 10. BOSS AI (INCLUDING IGNIS REX) & SMOOTH WALL-SLIDING
// =========================================================
function clampArenaPos(pos) {
  pos.x = THREE.MathUtils.clamp(pos.x, TEMPLE_ARENA_CENTER.x - TEMPLE_ARENA_HALF + 1.4, TEMPLE_ARENA_CENTER.x + TEMPLE_ARENA_HALF - 1.4);
  pos.z = THREE.MathUtils.clamp(pos.z, TEMPLE_ARENA_CENTER.z - TEMPLE_ARENA_HALF + 1.4, TEMPLE_ARENA_CENTER.z + TEMPLE_ARENA_HALF - 1.4);
}

function clampCruciblePos(pos) {
  const dx = pos.x - CALDERA_POS.x, dz = pos.z - CALDERA_POS.z;
  const dist = Math.hypot(dx, dz);
  if (dist > 13.4) {
    pos.x = CALDERA_POS.x + (dx / dist) * 13.4;
    pos.z = CALDERA_POS.z + (dz / dist) * 13.4;
  }
}

function hitsCollider(x, z, pad) {
  for (let i = 0; i < world.colliders.length; i++) {
    const c = world.colliders[i];
    if (Math.hypot(x - c.x, z - c.z) < c.r + pad) return true;
  }
  return false;
}

function moveWithSlide(pos, dx, dz, pad) {
  const curX = pos.x, curZ = pos.z;
  const tx = THREE.MathUtils.clamp(curX + dx, -WORLD_HALF + 5, WORLD_HALF - 5);
  const tz = THREE.MathUtils.clamp(curZ + dz, -WORLD_HALF + 5, WORLD_HALF - 5);

  if (!hitsCollider(tx, tz, pad)) { pos.x = tx; pos.z = tz; return true; }
  let moved = false;
  if (!hitsCollider(tx, curZ, pad)) { pos.x = tx; moved = true; }
  if (!hitsCollider(pos.x, tz, pad)) { pos.z = tz; moved = true; }
  return moved;
}

function updateActiveBossAI(boss, dt, t, playerPos) {
  if (!boss || !boss.group.visible || boss.hp <= 0) return;
  if (boss.hitFlash > 0) { boss.hitFlash -= dt; boss.flashMats.forEach((m) => m.emissive.setHex(0xffffff)); }
  else boss.flashMats.forEach((m) => m.emissive.setHex(0x000000));

  const slowMult = boss.chillTimer > 0 ? 0.68 : 1.0;
  if (boss.chillTimer > 0) boss.chillTimer -= dt;

  if (boss.id === 'frost' && boss.coreMesh) boss.coreMesh.rotation.y = t * 2.5;
  if (boss.id === 'warden' && boss.wingL) {
    const flap = Math.sin(t * (boss.airborne > 0 ? 11 : 4.5)) * (boss.airborne > 0 ? 0.55 : 0.2);
    boss.wingL.rotation.y = flap; boss.wingR.rotation.y = -flap;
  }
  if (boss.id === 'pharaoh' && boss.vortex) { boss.vortex.rotation.z = t * 4.0; boss.sunDisc.rotation.z = -t * 1.2; }
  if (boss.id === 'volcanic') {
    boss.crown.rotation.y = t * (boss.aiState === 'tired' ? 0.4 : 2.6);
    boss.furnaceCore.rotation.y = -t * 3.0;
    if (boss.auraCooldown > 0) boss.auraCooldown -= dt;
  }

  if (boss.knockVel.lengthSq() > 0.04) {
    boss.group.position.x += boss.knockVel.x * dt; boss.group.position.z += boss.knockVel.z * dt;
    if (boss.id === 'pharaoh') clampArenaPos(boss.group.position);
    if (boss.id === 'volcanic') clampCruciblePos(boss.group.position);
    boss.knockVel.multiplyScalar(Math.exp(-8 * dt));
  }

  const dist = boss.group.position.distanceTo(playerPos);
  boss.group.lookAt(playerPos.x, boss.group.position.y, playerPos.z);

  boss.stateTimer -= dt;
  if (boss.aiState === 'tired') {
    boss.phaseHint = boss.id === 'volcanic' ? 'OVERHEATED — RUSH IN & STRIKE WITH MELEE!' : 'BOSS TIRED — STRIKE NOW!';
    if (boss.id === 'volcanic') {
      boss.auraRing.visible = false;
      boss.leftArm.rotation.x = THREE.MathUtils.lerp(boss.leftArm.rotation.x, 0.55, 0.14);
      ui.setBossWarning('OVERHEATED & EXPOSED — STRIKE WITH MELEE BLADES NOW!', true);
    } else {
      ui.setBossWarning(null);
    }
    const baseY = getWalkableY(boss.group.position.x, boss.group.position.z);
    boss.group.position.y = THREE.MathUtils.lerp(boss.group.position.y, baseY - 0.35 + Math.sin(t * 7) * 0.07, 0.2);
    boss.weaponArm.rotation.x = THREE.MathUtils.lerp(boss.weaponArm.rotation.x, 0.85, 0.15);
    if (boss.stateTimer <= 0) {
      boss.aiState = 'attack';
      boss.stateTimer = boss.id === 'volcanic' ? 6.8 : boss.id === 'pharaoh' ? 6.4 : 5.6;
      boss.attackTimer = 0.7;
      if (boss.id === 'volcanic') boss.auraRing.visible = true;
      spawnExpandingRing(boss.group.position, boss.accentHex, boss.id === 'volcanic' ? 6.2 : 4.4, 0.45);
    }
    return;
  }

  if (boss.id !== 'volcanic') {
    boss.phaseHint = 'DODGE ASSAULT — DASH [SHIFT] THROUGH BLOWS!';
    ui.setBossWarning(null);
  }
  if (boss.stateTimer <= 0) {
    boss.aiState = 'tired';
    boss.stateTimer = boss.id === 'volcanic' ? 3.8 : boss.id === 'pharaoh' ? 2.8 : 3.2;
    boss.airborne = 0;
    spawnParticles(boss.group.position, 0xc8d8e6, 16, { spread: 6, upMin: 1.5, upRand: 3, gravity: 2 });
    return;
  }

  if (boss.id === 'frost') {
    boss.group.position.y = getWalkableY(boss.group.position.x, boss.group.position.z);
    if (dist > 4.2 && dist < 30) {
      boss.group.position.x += ((playerPos.x - boss.group.position.x) / dist) * boss.speed * slowMult * dt;
      boss.group.position.z += ((playerPos.z - boss.group.position.z) / dist) * boss.speed * slowMult * dt;
    }
    boss.weaponArm.rotation.x = THREE.MathUtils.lerp(boss.weaponArm.rotation.x, -0.3 + Math.sin(t * 4) * 0.22, 0.15);
    boss.attackTimer -= dt * slowMult;
    if (boss.attackTimer <= 0 && dist < 30) {
      boss.attackStep = (boss.attackStep + 1) % 3;
      if (boss.attackStep === 0) {
        const dir = new THREE.Vector3(playerPos.x - boss.group.position.x, 0, playerPos.z - boss.group.position.z).normalize();
        for (let k = 1; k <= 5; k++) spawnHazard(boss.group.position.x + dir.x * (k * 3.1), boss.group.position.z + dir.z * (k * 3.1), 0.6 + k * 0.18, 1.85, 18, 0x77eeff);
        boss.attackTimer = 1.9;
      } else if (boss.attackStep === 1) {
        const baseAng = Math.atan2(playerPos.x - boss.group.position.x, playerPos.z - boss.group.position.z);
        [-0.3, 0, 0.3].forEach((off) => spawnOrb(boss.group.position, new THREE.Vector3(boss.group.position.x + Math.sin(baseAng + off) * 14, 0, boss.group.position.z + Math.cos(baseAng + off) * 14), 0x77eeff, boss, 10.0, 18));
        boss.attackTimer = 1.7;
      } else {
        spawnExpandingRing(boss.group.position, 0x88f0ff, 5.2, 0.5);
        spawnHazard(playerPos.x, playerPos.z, 0.8, 2.25, 20, 0x77eeff);
        if (dist < 3.6) damagePlayer(20, boss.group.position);
        boss.attackTimer = 1.8;
      }
    }
  } else if (boss.id === 'warden') {
    const hoverTargetY = boss.airborne > 0 ? 5.6 + Math.sin(t * 5) * 0.5 : 0;
    boss.group.position.y = THREE.MathUtils.lerp(boss.group.position.y, hoverTargetY, 1 - Math.exp(-5 * dt));
    if (boss.airborne > 0) {
      boss.airborne -= dt; boss.phaseHint = 'WINGED BARRAGE — DODGE EMBER METEORS!';
      const orbAng = t * 1.15;
      boss.group.position.x = THREE.MathUtils.lerp(boss.group.position.x, VILLAGE_CENTER.x + Math.cos(orbAng) * 6.5, 2.2 * dt);
      boss.group.position.z = THREE.MathUtils.lerp(boss.group.position.z, VILLAGE_CENTER.z + Math.sin(orbAng) * 6.5, 2.2 * dt);
      boss.attackTimer -= dt * slowMult;
      if (boss.attackTimer <= 0) {
        spawnHazard(playerPos.x, playerPos.z, 0.82, 2.15, 20, 0xff5522);
        spawnHazard(playerPos.x + (Math.random() - 0.5) * 7, playerPos.z + (Math.random() - 0.5) * 7, 0.96, 2.0, 18, 0xff6622);
        boss.attackTimer = 1.1;
      }
      if (boss.airborne <= 0) {
        boss.group.position.x = THREE.MathUtils.clamp(playerPos.x, -8, 8);
        boss.group.position.z = THREE.MathUtils.clamp(playerPos.z, -50, -30);
        boss.group.position.y = 0; shake = 0.75;
        spawnExpandingRing(boss.group.position, 0xff5522, 5.5, 0.5);
        spawnParticles(boss.group.position, 0xff7722, 20, { spread: 10, upRand: 5 });
        if (boss.group.position.distanceTo(playerPos) < 3.6) damagePlayer(22, boss.group.position);
        boss.attackTimer = 1.2;
      }
    } else {
      if (dist > 3.2) {
        boss.group.position.x = THREE.MathUtils.clamp(boss.group.position.x + ((playerPos.x - boss.group.position.x) / dist) * boss.speed * slowMult * dt, -9, 9);
        boss.group.position.z = THREE.MathUtils.clamp(boss.group.position.z + ((playerPos.z - boss.group.position.z) / dist) * boss.speed * slowMult * dt, -52, -26);
      }
      boss.attackTimer -= dt * slowMult;
      if (boss.attackTimer <= 0) {
        boss.attackStep = (boss.attackStep + 1) % 3;
        if (boss.attackStep === 0 && dist < 3.5) {
          boss.weaponArm.rotation.x = 1.05;
          spawnExpandingRing(boss.group.position, 0xff6622, 3.6, 0.35);
          damagePlayer(boss.dmg, boss.group.position);
          boss.attackTimer = 1.3;
        } else if (boss.attackStep === 1) {
          const baseAng = Math.atan2(playerPos.x - boss.group.position.x, playerPos.z - boss.group.position.z);
          [-0.25, 0, 0.25].forEach((off) => spawnOrb(boss.group.position, new THREE.Vector3(boss.group.position.x + Math.sin(baseAng + off) * 14, 0, boss.group.position.z + Math.cos(baseAng + off) * 14), 0xff5511, boss, 10.6, 18));
          boss.attackTimer = 1.4;
        } else {
          boss.airborne = 2.5; spawnExpandingRing(boss.group.position, 0xff8833, 4.4, 0.45); boss.attackTimer = 0.65;
        }
      } else boss.weaponArm.rotation.x = THREE.MathUtils.lerp(boss.weaponArm.rotation.x, -0.4, 0.14);
    }
  } else if (boss.id === 'pharaoh') {
    boss.group.position.y = Math.sin(t * 3.0) * 0.25;
    if (dist > 3.8) {
      boss.group.position.x += ((playerPos.x - boss.group.position.x) / dist) * boss.speed * slowMult * dt;
      boss.group.position.z += ((playerPos.z - boss.group.position.z) / dist) * boss.speed * slowMult * dt;
      clampArenaPos(boss.group.position);
    }
    boss.weaponArm.rotation.x = THREE.MathUtils.lerp(boss.weaponArm.rotation.x, -0.35, 0.14);
    boss.attackTimer -= dt * slowMult;
    if (boss.attackTimer <= 0) {
      boss.attackStep = (boss.attackStep + 1) % 3;
      if (boss.attackStep === 0) {
        spawnHazard(playerPos.x, playerPos.z, 0.78, 2.25, 22, 0xffaa22);
        [[4.2, 0], [-4.2, 0], [0, 4.2], [0, -4.2]].forEach(([ox, oz]) => spawnHazard(
          THREE.MathUtils.clamp(playerPos.x + ox, TEMPLE_ARENA_CENTER.x - 15, TEMPLE_ARENA_CENTER.x + 15),
          THREE.MathUtils.clamp(playerPos.z + oz, TEMPLE_ARENA_CENTER.z - 15, TEMPLE_ARENA_CENTER.z + 15),
          0.95, 1.95, 19, 0xff9922
        ));
        boss.attackTimer = 1.65;
      } else if (boss.attackStep === 1) {
        spawnParticles(boss.group.position, 0xffbe55, 16, { spread: 7, upRand: 4 });
        const dir = new THREE.Vector3(playerPos.x - boss.group.position.x, 0, playerPos.z - boss.group.position.z).normalize();
        boss.group.position.addScaledVector(dir, Math.min(dist - 2.4, 8.8)); clampArenaPos(boss.group.position);
        boss.weaponArm.rotation.x = 1.05;
        spawnExpandingRing(boss.group.position, 0xffb347, 3.8, 0.38);
        if (boss.group.position.distanceTo(playerPos) < 3.6) damagePlayer(boss.dmg, boss.group.position);
        boss.attackTimer = 1.45;
      } else {
        const baseAng = Math.atan2(playerPos.x - boss.group.position.x, playerPos.z - boss.group.position.z);
        [-0.46, -0.23, 0, 0.23, 0.46].forEach((off) => spawnOrb(boss.group.position, new THREE.Vector3(boss.group.position.x + Math.sin(baseAng + off) * 14, 0, boss.group.position.z + Math.cos(baseAng + off) * 14), 0xffbb33, boss, 11.4, 20));
        boss.attackTimer = 1.6;
      }
    }
  } else if (boss.id === 'volcanic') {
    boss.group.position.y = getWalkableY(boss.group.position.x, boss.group.position.z);
    boss.auraRing.visible = true;
    boss.auraRing.rotation.z = t * 1.8;
    boss.auraMat.opacity = 0.5 + Math.sin(t * 7.5) * 0.22;
    boss.phaseHint = 'SEARING FURY — KEEP DISTANCE & FIRE CROSSBOW!';

    if (dist < 5.3) {
      ui.setBossWarning('TOO CLOSE! SCORCHING AURA BURNS — BACK OFF & WAIT FOR OVERHEAT!', false);
      if (boss.auraCooldown <= 0) {
        boss.auraCooldown = 1.1;
        boss.weaponArm.rotation.x = 1.15;
        shake = 0.9;
        spawnExpandingRing(boss.group.position, 0xff4c18, 6.4, 0.4);
        spawnParticles(playerPos, 0xff6622, 18, { spread: 10, upRand: 5 });
        damagePlayer(42, boss.group.position, 15.5);
      }
    } else {
      ui.setBossWarning('MOLTEN FURY ACTIVE — STRIKE WITH CROSSBOW & WAIT FOR HIM TO COOL DOWN', false);
    }

    if (dist > 6.4 && dist < 34) {
      boss.group.position.x += ((playerPos.x - boss.group.position.x) / dist) * boss.speed * slowMult * dt;
      boss.group.position.z += ((playerPos.z - boss.group.position.z) / dist) * boss.speed * slowMult * dt;
      clampCruciblePos(boss.group.position);
    }

    boss.weaponArm.rotation.x = THREE.MathUtils.lerp(boss.weaponArm.rotation.x, -0.35 + Math.sin(t * 3.5) * 0.2, 0.14);
    boss.leftArm.rotation.x = THREE.MathUtils.lerp(boss.leftArm.rotation.x, -0.65, 0.14);

    boss.attackTimer -= dt * slowMult;
    if (boss.attackTimer <= 0 && dist < 36) {
      boss.attackStep = (boss.attackStep + 1) % 3;
      if (boss.attackStep === 0) {
        boss.weaponArm.rotation.x = 1.25;
        shake = Math.max(shake, 0.7);
        spawnExpandingRing(boss.group.position, 0xff5511, 8.0, 0.55);
        spawnHazard(playerPos.x, playerPos.z, 0.8, 2.35, 26, 0xff5511);
        for (let k = 0; k < 5; k++) {
          const ang = (k / 5) * Math.PI * 2 + t;
          const hx = THREE.MathUtils.clamp(boss.group.position.x + Math.cos(ang) * 7.2, CALDERA_POS.x - 13, CALDERA_POS.x + 13);
          const hz = THREE.MathUtils.clamp(boss.group.position.z + Math.sin(ang) * 7.2, CALDERA_POS.z - 13, CALDERA_POS.z + 13);
          spawnHazard(hx, hz, 0.95, 2.0, 22, 0xff7722);
        }
        boss.attackTimer = 1.9;
      } else if (boss.attackStep === 1) {
        boss.leftArm.rotation.x = -1.2;
        const baseAng = Math.atan2(playerPos.x - boss.group.position.x, playerPos.z - boss.group.position.z);
        [-0.48, -0.24, 0, 0.24, 0.48].forEach((off) =>
          spawnOrb(
            boss.group.position,
            new THREE.Vector3(boss.group.position.x + Math.sin(baseAng + off) * 16, 0, boss.group.position.z + Math.cos(baseAng + off) * 16),
            0xff6622, boss, 11.8, 22
          )
        );
        boss.attackTimer = 1.75;
      } else {
        const dir = new THREE.Vector3(playerPos.x - boss.group.position.x, 0, playerPos.z - boss.group.position.z).normalize();
        for (let k = 1; k <= 6; k++) {
          const fx = THREE.MathUtils.clamp(boss.group.position.x + dir.x * (k * 2.9), CALDERA_POS.x - 13.5, CALDERA_POS.x + 13.5);
          const fz = THREE.MathUtils.clamp(boss.group.position.z + dir.z * (k * 2.9), CALDERA_POS.z - 13.5, CALDERA_POS.z + 13.5);
          spawnHazard(fx, fz, 0.55 + k * 0.16, 1.95, 24, 0xff4411);
        }
        boss.attackTimer = 1.95;
      }
    }
  }
}

function animateHorseLegs(h, dt, t) {
  if (!h.root.visible) return;
  const speedRatio = Math.min(h.speed / 16.0, 1.0);
  if (h.speed > 0.4) {
    h.gaitPhase += dt * (6.5 + speedRatio * 10.5);
    const p = h.gaitPhase, swing = 0.35 + speedRatio * 0.55;
    h.legs.fl.hip.rotation.x = Math.sin(p) * swing; h.legs.fl.knee.rotation.x = Math.max(0, -Math.cos(p)) * swing * 1.1;
    h.legs.fr.hip.rotation.x = Math.sin(p + 0.65) * swing; h.legs.fr.knee.rotation.x = Math.max(0, -Math.cos(p + 0.65)) * swing * 1.1;
    h.legs.bl.hip.rotation.x = Math.sin(p + Math.PI) * swing; h.legs.bl.knee.rotation.x = -Math.max(0, Math.cos(p + Math.PI)) * swing * 0.85;
    h.legs.br.hip.rotation.x = Math.sin(p + Math.PI + 0.65) * swing; h.legs.br.knee.rotation.x = -Math.max(0, Math.cos(p + Math.PI + 0.65)) * swing * 0.85;
    h.bodyPivot.position.y = Math.abs(Math.sin(p)) * (0.14 + speedRatio * 0.22);
    h.bodyPivot.rotation.x = Math.cos(p) * (0.05 + speedRatio * 0.11);
    h.neckPivot.rotation.x = Math.sin(p - 0.5) * (0.08 + speedRatio * 0.12);
  } else {
    h.bodyPivot.position.y = Math.sin(t * 2.0) * 0.03; h.bodyPivot.rotation.x *= 0.88;
    h.neckPivot.rotation.x = Math.sin(t * 1.4) * 0.06;
    Object.values(h.legs).forEach((l) => { l.hip.rotation.x *= 0.85; l.knee.rotation.x *= 0.85; });
  }
  h.bodyPivot.rotation.z = THREE.MathUtils.lerp(h.bodyPivot.rotation.z, h.bank, 1 - Math.exp(-8 * dt));
}

function getBiomeDustColor(x, z) {
  const b = getBiomeWeights(x, z);
  if (b.caldera > 0.4) return 0xff6633;
  if (b.ice + b.frost > 0.45) return 0xd8eefc;
  if (b.desert + b.steppe > 0.45) return 0xc79e65;
  if (b.swamp > 0.45) return 0x3b4d38;
  return 0x4b5e46;
}

function updateParticlesPool(dt) {
  for (let i = 0; i < MAX_PARTS; i++) {
    const p = partData[i];
    if (p.active) {
      p.life -= dt;
      if (p.life <= 0) { p.active = false; dummy.scale.setScalar(0); }
      else {
        p.vel.y -= p.gravity * dt; p.pos.addScaledVector(p.vel, dt);
        if (p.bounce && p.pos.y < 0.14) { p.pos.y = 0.14; p.vel.y = Math.abs(p.vel.y) * 0.45; p.vel.x *= 0.72; p.vel.z *= 0.72; }
        p.rot.x += dt * 7; p.rot.y += dt * 5;
        dummy.position.copy(p.pos); dummy.rotation.set(p.rot.x, p.rot.y, p.rot.z);
        dummy.scale.setScalar((p.life / p.maxLife) * p.scale);
      }
    } else dummy.scale.setScalar(0);
    dummy.updateMatrix(); partMesh.setMatrixAt(i, dummy.matrix);
  }
  partMesh.instanceMatrix.needsUpdate = true;
}

// =========================================================
// 11. BUTTER-SMOOTH 60 FPS MAIN LOOP
// =========================================================
const clock = new THREE.Clock();
const _camFwd = new THREE.Vector3();
let uiTimer = 0;
let simTime = 0;

function animate() {
  requestAnimationFrame(animate);
  const rawDt = Math.min(clock.getDelta(), 0.05);
  const realT = clock.elapsedTime;
  const wheelSlowMo = ui.isWheelOpen() ? 0.16 : 1.0;
  const dt = rawDt * wheelSlowMo;
  simTime += dt;
  const t = simTime;

  const windAngle = 0.55 + Math.sin(t * 0.16) * 0.5;
  const windX = Math.cos(windAngle), windZ = Math.sin(windAngle);

  if (armorTier === 2) {
    knight.crownHalo.rotation.z = t * 1.5;
    knight.crownHalo.position.y = 2.46 + Math.sin(t * 3.2) * 0.06;
    knight.legOrb1.position.set(Math.cos(t * 2.8) * 0.78, 1.55 + Math.sin(t * 4.2) * 0.15, Math.sin(t * 2.8) * 0.45);
    knight.legOrb2.position.set(Math.cos(t * 2.8 + Math.PI) * 0.78, 1.55 + Math.cos(t * 4.2) * 0.15, Math.sin(t * 2.8 + Math.PI) * 0.45);
  }

  // 1) MAIN MENU WATERFALL ORBIT
  if (appState === 'menu') {
    objArrowGroup.visible = false;
    world.updateWorld(rawDt, realT, WATERFALL_POOL, windX, windZ, false);
    const camAngle = realT * 0.13;
    camera.position.set(WATERFALL_POOL.x + Math.sin(camAngle) * 21, 13.5 + Math.sin(realT * 0.3) * 1.4, WATERFALL_POOL.z + 2 + Math.cos(camAngle) * 21);
    camera.lookAt(WATERFALL_POOL.x + 1, 3.0, WATERFALL_POOL.z - 2);
    moonLight.position.set(WATERFALL_POOL.x + 18, 34, WATERFALL_POOL.z + 14);
    moonLight.target.position.copy(WATERFALL_POOL);
    updateHorseHair(horse, rawDt, realT, windX, windZ);
    updateKnightCape(knight, rawDt, realT, windX, windZ, 0);
    composer.render();
    return;
  }

  // 2) 3D CLOSE-UP SPINNING UNLOCK SHOWCASE
  if (ui.isShowcaseOpen()) {
    objArrowGroup.visible = false;
    camera.getWorldDirection(_camFwd);
    showcaseStage.position.copy(camera.position).addScaledVector(_camFwd, 5.4);
    showcaseStage.quaternion.copy(camera.quaternion);
    showcasePedestal.rotation.y += rawDt * 1.45;
    showcasePedestal.position.y = Math.sin(realT * 2.6) * 0.12;
    updateParticlesPool(rawDt);
    composer.render();
    return;
  }

  // 3) BOSS ENTRY MINI-CUTSCENES
  if (appState === 'cutscene') {
    objArrowGroup.visible = false;
    cutscene.timer += rawDt;
    const prog = Math.min(1, cutscene.timer / cutscene.duration);
    ui.tickDialogue(rawDt);

    if (cutscene.type === 'frost_drop') {
      const target = new THREE.Vector3(SNOW_MONUMENT_POS.x, 0.2, SNOW_MONUMENT_POS.z + 3.6);
      camera.position.lerp(new THREE.Vector3(target.x + 11, 10.5, target.z + 15), 3.5 * rawDt);
      camera.lookAt(target.x, 3.0, target.z);
      if (prog < 0.52) {
        const dropP = prog / 0.52;
        frostBoss.group.position.y = THREE.MathUtils.lerp(26, 0.2, dropP * dropP);
      } else {
        frostBoss.group.position.y = 0.2;
        if (!cutscene.impacted) {
          cutscene.impacted = true;
          world.frostBeaconMesh.visible = false;
          shake = 1.1;
          spawnExpandingRing(target, 0x77eeff, 8.5, 0.65);
          spawnParticles(target, 0x99f2ff, 34, { spread: 13, upMin: 3, upRand: 6, bounce: true, scale: 1.3 });
        }
      }
    } else if (cutscene.type === 'warden_march') {
      const wz = THREE.MathUtils.lerp(-14, -34, prog);
      wardenBoss.group.position.set(0, 0, wz); wardenBoss.group.rotation.y = Math.PI;
      if (wardenBoss.wingL) { const flap = Math.sin(realT * 7) * 0.3; wardenBoss.wingL.rotation.y = flap; wardenBoss.wingR.rotation.y = -flap; }
      const offs = [[-3.2, -2], [3.2, -2], [-4.8, 2.5], [4.8, 2.5]];
      mobs.filter((m) => m.role === 'raid').forEach((m, i) => {
        const [ox, oz] = offs[i] || [0, 0];
        m.group.position.set(ox, 0, wz + oz); m.group.rotation.y = Math.PI;
        m.leftLeg.rotation.x = Math.sin(realT * 10 + i) * 0.5; m.rightLeg.rotation.x = -Math.sin(realT * 10 + i) * 0.5;
      });
      camera.position.lerp(new THREE.Vector3(10, 9.5, wz - 11), 3.0 * rawDt);
      camera.lookAt(0, 2.2, wz);
    } else if (cutscene.type === 'pharaoh_rise') {
      const c = TEMPLE_ARENA_CENTER;
      pharaohBoss.group.position.y = THREE.MathUtils.lerp(-5.5, 0.2, Math.min(1, prog * 1.35));
      pharaohBoss.vortex.rotation.z = realT * 6.0;
      if (Math.random() < 0.45) spawnParticles({ x: c.x, y: 0.4, z: c.z - 6 }, 0xffbe55, 4, { spread: 6, upMin: 2.5, upRand: 3.5, gravity: 2 });
      camera.position.lerp(new THREE.Vector3(c.x + 8, 8.5, c.z + 9), 3.0 * rawDt);
      camera.lookAt(c.x, 2.6, c.z - 6);
    } else if (cutscene.type === 'volcanic_awaken') {
      const bx = CALDERA_POS.x, bz = CALDERA_POS.z - 5.5;
      volcanicBoss.group.position.y = THREE.MathUtils.lerp(-6.5, 0.2, Math.min(1, prog * 1.3));
      volcanicBoss.crown.rotation.y = realT * 4.0;
      if (Math.random() < 0.55) spawnParticles({ x: bx, y: 0.6, z: bz }, 0xff6622, 6, { spread: 8, upMin: 3, upRand: 5, gravity: 4 });
      if (prog > 0.72 && !cutscene.impacted) {
        cutscene.impacted = true;
        shake = 1.2;
        spawnExpandingRing({ x: bx, y: 0.2, z: bz }, 0xff5511, 10.0, 0.75);
      }
      camera.position.lerp(new THREE.Vector3(bx + 12, 10.5, bz + 16), 3.0 * rawDt);
      camera.lookAt(bx, 3.2, bz);
    }
    updateParticlesPool(rawDt);
    vfxRingPool.forEach((r) => { if (!r.active) return; r.life -= rawDt; if (r.life <= 0) { r.active = false; r.m.visible = false; return; } const p = 1 - r.life / r.maxLife; r.m.scale.setScalar(0.35 + p * r.maxScale); r.m.material.opacity = (1 - p) * 0.85; });
    if (cutscene.timer >= cutscene.duration) { appState = 'playing'; cutscene.type = null; }
    composer.render();
    return;
  }

  // 4) DEFEAT BANNER PAUSE
  if (appState === 'defeat') {
    objArrowGroup.visible = false;
    defeatTimer -= rawDt; updateParticlesPool(rawDt);
    if (defeatTimer <= 0) finishDefeatReset();
    composer.render();
    return;
  }

  // 5) VICTORY CELEBRATION -> OLD TV SHUTOFF -> CREDITS
  if (appState === 'celebrate') {
    objArrowGroup.visible = false;
    celebrateTimer -= rawDt;
    const p = knight.group.position;
    confettiTick -= rawDt;
    if (confettiTick <= 0) {
      confettiTick = 0.13;
      const palette = [0xffcf55, 0x66ffee, 0xff5577, 0x77ff88, 0xffffff];
      spawnParticles({ x: p.x, y: p.y + 3.2, z: p.z }, palette[Math.floor(Math.random() * palette.length)], 14, { spread: 9, upMin: 3.5, upRand: 4.5, gravity: 7, life: 1.4, bounce: true, scale: 1.15 });
    }
    const zoomAng = realT * 0.85;
    camera.position.x = THREE.MathUtils.lerp(camera.position.x, p.x + Math.sin(zoomAng) * 6.8, 3.2 * rawDt);
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, p.y + 3.8, 3.2 * rawDt);
    camera.position.z = THREE.MathUtils.lerp(camera.position.z, p.z + Math.cos(zoomAng) * 6.8, 3.2 * rawDt);
    camera.lookAt(p.x, p.y + 1.4, p.z);
    updateKnightCape(knight, rawDt, realT, windX, windZ, 4);
    updateParticlesPool(rawDt);
    ui.tickDialogue(rawDt);
    if (celebrateTimer <= 0) {
      appState = 'credits';
      ui.playEndingCredits(`Completed in ${Math.floor(runTime)}s &middot; ${coins} Coins Collected`);
    }
    composer.render();
    return;
  }
  if (appState === 'credits') { composer.render(); return; }

  // 6) HIT STOP FREEZE
  if (hitstop > 0) {
    hitstop -= rawDt;
    asciiPass.uniforms.uFlash.value = Math.max(0, hitstop * 3.8);
    composer.render();
    return;
  }
  asciiPass.uniforms.uFlash.value = 0;

  if (gameMode === 'story' && storyStage < 9) runTime += dt;
  ui.tickDialogue(rawDt);

  if (raidRewardTimer > 0) {
    raidRewardTimer -= rawDt;
    if (raidRewardTimer <= 0) grantRaidChampionRewards();
  }

  timeSinceDamage += dt;
  if (playerHP < maxHP && timeSinceDamage >= 4.0) playerHP = Math.min(maxHP, playerHP + 4.0 * dt);

  if (playerIFrames > 0) { playerIFrames -= dt; knight.bodyPivot.visible = Math.floor(realT * 28) % 2 === 0; }
  else knight.bodyPivot.visible = true;

  if (playerRedTint > 0) {
    playerRedTint -= dt;
    const tint = Math.max(0, playerRedTint / 0.3);
    knight.armorMats.forEach((m) => m.emissive.setRGB(tint * 0.85, 0, 0));
  } else knight.armorMats.forEach((m) => m.emissive.setRGB(0, 0, 0));

  // Ranged Lock-On Charging [SPACE / RMB]
  if (rangedCooldown > 0) rangedCooldown -= dt;
  if (isChargingRanged) {
    const rangedId = getPreferredRangedId();
    bowCharge = Math.min(1.0, bowCharge + dt * (rangedId === 'crossbow' ? 1.5 : 1.05) * rangedChargeMult);
    if (!lockedTarget || lockedTarget.hp <= 0 || !lockedTarget.group.visible || lockedTarget.group.position.distanceTo(getActivePos()) > 38) {
      lockedTarget = findNearestHostile(36);
    }
    if (lockedTarget && !isMounted) {
      const p = knight.group.position;
      knight.yaw = Math.atan2(lockedTarget.group.position.x - p.x, lockedTarget.group.position.z - p.z);
    }
    ui.updateLockReticle(lockedTarget ? lockedTarget.group.position : null, camera, bowCharge);
  } else ui.updateLockReticle(null, camera, 0);

  // --- SMOOTH SLIDING MOVEMENT + DEEP SNOW DRAG ---
  const blockMove = ui.isBlockingInput() || ui.isWheelOpen();
  const inputX = blockMove ? 0 : (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) - (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);
  const inputZ = blockMove ? 0 : (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0) - (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0);
  const hasInput = inputX !== 0 || inputZ !== 0;

  if (splashCooldown > 0) splashCooldown -= dt;
  let currentMoveSpeed = 0;

  if (isMounted) {
    const sprinting = !blockMove && (keys['ShiftLeft'] || keys['ShiftRight']);
    const inRiver = isInWater(horse.root.position.x, horse.root.position.z);
    const inSnowBank = isInDeepSnow(horse.root.position.x, horse.root.position.z);
    const maxSpeed = (sprinting ? 18.2 : 11.4) * speedCharmMult * horseBoostMult * (inRiver ? 0.78 : inSnowBank ? 0.72 : 1.0);
    if (hasInput) {
      const targetYaw = Math.atan2(inputX, inputZ);
      let diff = targetYaw - horse.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2;
      const turnRate = THREE.MathUtils.lerp(4.6, 2.7, Math.min(horse.speed / 18.2, 1));
      horse.yaw += THREE.MathUtils.clamp(diff, -turnRate * dt, turnRate * dt);
      horse.bank = THREE.MathUtils.clamp(-diff * (horse.speed / 12) * 0.28, -0.26, 0.26);
      horse.speed = THREE.MathUtils.lerp(horse.speed, maxSpeed * (Math.abs(diff) > 1.2 ? 0.45 : 1.0), 1 - Math.exp(-3.4 * dt));
    } else {
      horse.bank = 0; horse.speed = THREE.MathUtils.lerp(horse.speed, 0, 1 - Math.exp(-4.2 * dt));
      if (horse.speed < 0.08) horse.speed = 0;
    }
    const moved = moveWithSlide(horse.root.position, Math.sin(horse.yaw) * horse.speed * dt, Math.cos(horse.yaw) * horse.speed * dt, 0.85);
    if (!moved) horse.speed *= 0.4;
    horse.root.position.y = THREE.MathUtils.lerp(horse.root.position.y, getWalkableY(horse.root.position.x, horse.root.position.z), 1 - Math.exp(-14 * dt));
    horse.root.rotation.y = horse.yaw;
    currentMoveSpeed = horse.speed;
    if (horse.speed > 4.0 && splashCooldown <= 0) {
      if (inRiver) spawnParticles(horse.root.position, 0xdff5ff, 5, { spread: 6, upRand: 4 });
      else if (inSnowBank) spawnParticles(horse.root.position, 0xeaf6ff, 5, { spread: 5, upRand: 2.5 });
      else if (horse.speed > 11.5) spawnParticles(horse.root.position, horseBoostMult > 1.05 ? 0x66ffee : getBiomeDustColor(horse.root.position.x, horse.root.position.z), 3, { spread: 4, upRand: 2 });
      splashCooldown = 0.09;
    }
  } else {
    if (dashCooldown > 0) dashCooldown -= dt;
    const wasDashing = dashTimer > 0;
    if (dashTimer > 0) {
      dashTimer -= dt; dashAfterimageTick -= dt;
      if (dashAfterimageTick <= 0) { dashAfterimageTick = 0.035; spawnAfterimage(knight.group.position, knight.yaw); }
      if (dashTimer <= 0 && wasDashing) { skidTimer = 0.16; spawnParticles(knight.group.position, 0xbbeeff, 7, { spread: 6, upMin: 0.6, upRand: 2.2, life: 0.3 }); }
    }
    const inSnowBank = isInDeepSnow(knight.group.position.x, knight.group.position.z);
    const moveMult = (isChargingRanged ? 0.6 : 1.0) * (inSnowBank && dashTimer <= 0 ? 0.62 : 1.0) * speedCharmMult;
    knight.speed = THREE.MathUtils.lerp(knight.speed, hasInput ? (dashTimer > 0 ? 19.5 : 8.5 * moveMult) : (dashTimer > 0 ? 18.0 : 0), 1 - Math.exp(-12 * dt));
    if (hasInput && !isChargingRanged) {
      const targetYaw = Math.atan2(inputX, inputZ);
      let diff = targetYaw - knight.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2;
      knight.yaw += diff * (1 - Math.exp(-11.5 * dt));
      knight.bank = THREE.MathUtils.lerp(knight.bank, THREE.MathUtils.clamp(-diff * 0.25, -0.22, 0.22), 1 - Math.exp(-10 * dt));
    } else knight.bank = THREE.MathUtils.lerp(knight.bank, 0, 1 - Math.exp(-10 * dt));

    const vx = (isChargingRanged ? inputX * 4.8 * speedCharmMult : Math.sin(knight.yaw) * knight.speed) + knight.knockVel.x;
    const vz = (isChargingRanged ? inputZ * 4.8 * speedCharmMult : Math.cos(knight.yaw) * knight.speed) + knight.knockVel.z;
    knight.knockVel.multiplyScalar(Math.exp(-10 * dt));

    if (Math.hypot(vx, vz) > 0.15) {
      const inArena = isInTempleArena(knight.group.position.x, knight.group.position.z);
      if (inArena) {
        knight.group.position.x = THREE.MathUtils.clamp(knight.group.position.x + vx * dt, TEMPLE_ARENA_CENTER.x - TEMPLE_ARENA_HALF + 1.2, TEMPLE_ARENA_CENTER.x + TEMPLE_ARENA_HALF - 1.2);
        knight.group.position.z = THREE.MathUtils.clamp(knight.group.position.z + vz * dt, TEMPLE_ARENA_CENTER.z - TEMPLE_ARENA_HALF + 1.2, TEMPLE_ARENA_CENTER.z + TEMPLE_ARENA_HALF - 1.2);
      } else {
        moveWithSlide(knight.group.position, vx * dt, vz * dt, 0.52);
      }
      knight.group.position.y = THREE.MathUtils.lerp(knight.group.position.y, getWalkableY(knight.group.position.x, knight.group.position.z), 1 - Math.exp(-15 * dt));
      knight.leftLeg.rotation.x = Math.sin(t * 13) * 0.55; knight.rightLeg.rotation.x = -Math.sin(t * 13) * 0.55;
      knight.leftArmPivot.rotation.x = -Math.sin(t * 13) * 0.35; knight.bodyPivot.position.y = Math.abs(Math.sin(t * 13)) * 0.08;
      if (isInWater(knight.group.position.x, knight.group.position.z) && splashCooldown <= 0) {
        spawnParticles(knight.group.position, 0xdff5ff, 3, { spread: 3.8, upRand: 2.5 }); splashCooldown = 0.16;
      } else if (inSnowBank && splashCooldown <= 0) {
        spawnParticles(knight.group.position, 0xeaf6ff, 4, { spread: 4.0, upMin: 0.8, upRand: 1.8, life: 0.35 }); splashCooldown = 0.2;
      }
    } else {
      knight.leftLeg.rotation.x *= 0.82; knight.rightLeg.rotation.x *= 0.82;
      knight.leftArmPivot.rotation.x *= 0.85; knight.bodyPivot.position.y *= 0.85;
    }
    knight.bodyPivot.rotation.x = THREE.MathUtils.lerp(knight.bodyPivot.rotation.x, skidTimer > 0 ? -0.32 : 0, 0.3);
    if (skidTimer > 0) skidTimer -= dt;
    knight.group.rotation.y = knight.yaw; knight.bodyPivot.rotation.z = knight.bank;
    currentMoveSpeed = knight.speed;

    if (horseAvailable && horse.calling) {
      const dist = horse.root.position.distanceTo(knight.group.position);
      if (dist > 3.2) {
        const targetYaw = Math.atan2(knight.group.position.x - horse.root.position.x, knight.group.position.z - horse.root.position.z);
        let diff = targetYaw - horse.yaw; while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2;
        horse.yaw += THREE.MathUtils.clamp(diff, -4.5 * dt, 4.5 * dt);
        horse.speed = THREE.MathUtils.lerp(horse.speed, 13.8 * speedCharmMult * horseBoostMult, 1 - Math.exp(-4 * dt));
        horse.root.position.x += Math.sin(horse.yaw) * horse.speed * dt;
        horse.root.position.z += Math.cos(horse.yaw) * horse.speed * dt;
        horse.root.position.y = getWalkableY(horse.root.position.x, horse.root.position.z);
        horse.root.rotation.y = horse.yaw;
      } else { horse.calling = false; horse.speed *= 0.4; }
    } else if (horseAvailable) { horse.speed = THREE.MathUtils.lerp(horse.speed, 0, 1 - Math.exp(-5 * dt)); horse.bank = 0; }
  }

  // Weight-Based Melee Swing & Bow Pose
  if (swordCooldown > 0) swordCooldown -= dt;
  if (comboResetTimer > 0) comboResetTimer -= dt;
  if (swordSwingTimer > 0) {
    swordSwingTimer -= dt;
    const prog = 1 - swordSwingTimer / swordSwingTotal;
    if (comboStep === 1) { knight.weaponPivot.rotation.y = THREE.MathUtils.lerp(-1.5, 1.35, prog); knight.weaponPivot.rotation.x = -0.5; }
    else if (comboStep === 2) { knight.weaponPivot.rotation.y = THREE.MathUtils.lerp(1.4, -1.45, prog); knight.weaponPivot.rotation.x = -0.35; }
    else { knight.weaponPivot.rotation.x = THREE.MathUtils.lerp(-1.85, 0.75, prog); knight.weaponPivot.rotation.y = 0; }
    knight.slashArc.material.opacity = Math.max(0, (1 - prog) * 0.85);
    knight.slashArc.rotation.z += (comboStep === 2 ? -6.5 : 6.5) * dt;
  } else if (isChargingRanged) {
    knight.weaponPivot.rotation.x = THREE.MathUtils.lerp(knight.weaponPivot.rotation.x, -0.85, 0.25);
    knight.weaponPivot.rotation.y = THREE.MathUtils.lerp(knight.weaponPivot.rotation.y, 0, 0.25);
    knight.slashArc.material.opacity = 0;
  } else {
    knight.weaponPivot.rotation.x = THREE.MathUtils.lerp(knight.weaponPivot.rotation.x, 0.12, 0.22);
    knight.weaponPivot.rotation.y = THREE.MathUtils.lerp(knight.weaponPivot.rotation.y, 0, 0.22);
    knight.slashArc.material.opacity = 0;
  }

  const playerPos = getActivePos();
  world.updateWorld(dt, t, playerPos, windX, windZ, true);
  animateHorseLegs(horse, dt, t);
  updateHorseHair(horse, dt, t, windX, windZ);
  updateKnightCape(knight, dt, t, windX, windZ, currentMoveSpeed);

  if (bossLootGroup.visible) { lootAxe.rotation.y = t * 2.6; lootAxe.position.y = 0.95 + Math.sin(t * 3.5) * 0.2; }

  // --- POST-RELIC SIDE QUEST UPDATES ---
  if (postQuestStage === 1) {
    trialTargets.forEach((tg, i) => {
      if (tg.hp <= 0 || !tg.group.visible) return;
      tg.angle += tg.speed * dt;
      tg.group.position.set(
        WATERFALL_POOL.x + Math.cos(tg.angle) * tg.radius,
        tg.baseY + Math.sin(t * 3.0 + i) * 0.45,
        WATERFALL_POOL.z + Math.sin(tg.angle) * tg.radius
      );
      tg.crystal.rotation.y = t * 2.8;
      tg.ring.rotation.x = t * 2.2;
      tg.ring.rotation.y = -t * 1.8;
    });
  } else if (postQuestStage === 2 && raceGateGroup.visible) {
    raceGateRing.rotation.z = t * 1.8;
    const gate = RACE_GATES[raceGateIdx];
    if (raceActive) {
      raceTimer -= rawDt;
      if (raceTimer <= 0) {
        raceActive = false;
        raceGateIdx = 0;
        raceTimer = 70;
        positionRaceGate(0);
        flashMsg('TIME UP! GALLOP BACK TO GATE 1 TO RETRY.');
        updatePostRelicObjective();
      }
    }
    if (Math.hypot(playerPos.x - gate.pos.x, playerPos.z - gate.pos.z) < 4.2) {
      if (!raceActive && !isMounted) {
        flashMsg('MOUNT YOUR WARHORSE [R] TO START THE GRAND PRIX!');
      } else {
        if (!raceActive) {
          raceActive = true;
          raceTimer = 70;
          ui.showDialogue('VALLEY GRAND PRIX STARTED! FOLLOW THE POINTER THROUGH ALL 6 GATES!', 4.0);
        } else {
          raceTimer = Math.min(75, raceTimer + 4.0);
        }
        spawnExpandingRing(gate.pos, 0x66ffee, 6.0, 0.55);
        spawnParticles(gate.pos, 0xffe07d, 20, { spread: 9, upMin: 2, upRand: 4 });
        raceGateIdx++;
        if (raceGateIdx >= RACE_GATES.length) {
          raceActive = false;
          raceGateGroup.visible = false;
          coins += 180;
          horseBoostMult = 1.18;
          startWatchfiresQuest();
          showUnlockShowcase(
            'charm',
            'WINDSTRIDE STEED UNLOCKED',
            'Valley Grand Prix cleared (+180 Coins)! Warhorse gallop boosted +18% with cyan trails. Next: Awaken the 4 Watchfires!',
            () => ui.showDialogue('FINAL TRIAL: AWAKEN THE 4 ANCIENT WATCHFIRES! FOLLOW THE POINTER & PRESS [T] AT EACH BRAZIER.', 6.0)
          );
          refreshStatus();
        } else {
          ui.spawnFloatText(playerPos, `GATE ${raceGateIdx}/${RACE_GATES.length} · +4s`, '#66ffee', true);
          positionRaceGate(raceGateIdx);
          updatePostRelicObjective();
        }
      }
    }
  } else if (postQuestStage === 3) {
    watchfires.forEach((wf, i) => {
      if (!wf.group.visible) return;
      if (wf.lit) { wf.flame.rotation.y = t * 3.2 + i; wf.flame.scale.y = 0.9 + Math.sin(t * 10 + i) * 0.2; }
      else wf.idleRing.scale.setScalar(0.95 + Math.sin(t * 4 + i) * 0.12);
    });
  }

  // Biome Atmosphere Edge Effect
  if (!isInTempleArena(playerPos.x, playerPos.z)) {
    if (isInDeepSnow(playerPos.x, playerPos.z)) {
      ui.setBiomeAtmosphere('deep-snow');
    } else {
      const bw = getBiomeWeights(playerPos.x, playerPos.z);
      if (bw.caldera > 0.38) ui.setBiomeAtmosphere('caldera');
      else if (bw.swamp > 0.38) ui.setBiomeAtmosphere('swamp');
      else if (bw.ice + bw.frost > 0.42) ui.setBiomeAtmosphere('snow');
      else if (bw.desert > 0.38) ui.setBiomeAtmosphere('desert');
      else if (bw.jungle > 0.38) ui.setBiomeAtmosphere('jungle');
      else ui.setBiomeAtmosphere('');
    }
  } else {
    ui.setBiomeAtmosphere('desert');
  }

  // --- STORY LOCATION TRIGGERS & SPIRIT TRAIL ---
  const inArena = isInTempleArena(playerPos.x, playerPos.z);
  if (gameMode === 'story') {
    if (storyStage === 2 && !frostBossTriggered && playerPos.distanceTo(SNOW_MONUMENT_POS) < 11.5) {
      startFrostBossCutscene();
    }
    if (storyStage === 3 && (playerPos.distanceTo(WEST_GATE_POS) < 7.5 || playerPos.distanceTo(VILLAGE_CENTER) < 18)) {
      setStoryStage(3.5);
      ui.showDialogue('WELCOME TO ASHENBROOK! SPEAK WITH THE BLACKSMITH [T] TO FORGE YOUR STEEL ARMOR & BROADSWORD.', 5.5);
    }
    if (raidArmed && storyStage === 3.5 && !ui.isBlockingInput() && playerPos.distanceTo(raidArmedPos) > 3.2) {
      startWardenMarchCutscene();
    }
    if (storyStage === 7.5 && !volcanicBossTriggered && !inArena && playerPos.distanceTo(CALDERA_POS) < 16.0) {
      startVolcanicBossCutscene();
    }
    const showTrail = storyStage >= 1 && storyStage < 8 && storyStage !== 4 && storyStage !== 7 && !inArena;
    spiritTrail.visible = showTrail;
    objectiveBeacon.visible = showTrail;
    if (spiritTrail.visible) {
      const tp = spiritTrail.geometry.attributes.position.array;
      for (let i = 0; i < trailCount; i++) {
        const u = ((i / trailCount) + t * 0.22) % 1.0;
        const px = THREE.MathUtils.lerp(playerPos.x, storyObjectivePos.x, u);
        const pz = THREE.MathUtils.lerp(playerPos.z, storyObjectivePos.z, u);
        const sway = Math.sin(u * Math.PI) * Math.sin(t * 2.5 + u * 8) * 1.3;
        tp[i * 3] = px + sway; tp[i * 3 + 1] = getWalkableY(px, pz) + 0.8 + Math.sin(u * Math.PI) * 1.15; tp[i * 3 + 2] = pz + sway * 0.5;
      }
      spiritTrail.geometry.attributes.position.needsUpdate = true;
    }
  } else if (gameMode === 'open' && !volcanicBossTriggered && !volcanicDefeated && playerPos.distanceTo(CALDERA_POS) < 15.5) {
    startVolcanicBossCutscene();
  }

  // --- SMOOTH 3D OBJECTIVE DIRECTION POINTER (ALWAYS ACTIVE FOR STORY, RELICS & SIDE QUESTS) ---
  const inBossFight = Boolean(activeBoss && activeBoss.hp > 0 && activeBoss.group.visible);
  let arrowTarget = null;
  if (!inBossFight && !inArena) {
    if (gameMode === 'story' && storyStage < 8) {
      arrowTarget = storyObjectivePos;
    } else if (relicsCollected < world.relics.length) {
      const nearestRelic = getNearestUncollectedRelic(playerPos);
      if (nearestRelic) arrowTarget = nearestRelic.pos;
    } else {
      arrowTarget = getActivePostRelicTarget(playerPos);
    }
  }
  if (arrowTarget && Math.hypot(arrowTarget.x - playerPos.x, arrowTarget.z - playerPos.z) > 3.2) {
    objArrowGroup.visible = true;
    objArrowGroup.position.set(playerPos.x, playerPos.y + 0.65 + Math.sin(realT * 4.0) * 0.1, playerPos.z);
    const desiredYaw = Math.atan2(arrowTarget.x - playerPos.x, arrowTarget.z - playerPos.z);
    let diff = desiredYaw - objArrowYaw;
    while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2;
    objArrowYaw += diff * (1 - Math.exp(-10 * rawDt));
    objArrowGroup.rotation.y = objArrowYaw;
  } else {
    objArrowGroup.visible = false;
  }

  // --- ACTIVE BOSS UPDATE ---
  if (inBossFight) {
    updateActiveBossAI(activeBoss, dt, t, playerPos);
    ui.setBossBar({ name: activeBoss.name, hp: activeBoss.hp, maxHp: activeBoss.maxHp, phaseHint: activeBoss.phaseHint, vulnerable: activeBoss.aiState === 'tired' });
  } else {
    ui.setBossBar(null);
    ui.setBossWarning(null);
  }

  // --- ALL-BIOME MOBS AI ---
  mobs.forEach((m) => {
    if (!m.group.visible || m.hp <= 0) return;
    if (m.hitFlash > 0) { m.hitFlash -= dt; m.flashMats.forEach((mat) => mat.emissive.setHex(0xffffff)); }
    else m.flashMats.forEach((mat) => mat.emissive.setHex(0x000000));

    const dist = m.group.position.distanceTo(playerPos);
    if (!m.spawned) {
      if (dist < 24) {
        m.spawned = true; m.spawnTimer = 0.45;
        if (m.combat === 'ranged') spawnExpandingRing(m.group.position, m.accentHex, 2.8, 0.45);
        else spawnParticles(m.group.position, getBiomeDustColor(m.homeX, m.homeZ), 10, { spread: 5.5, upMin: 2, upRand: 3 });
      } else return;
    }
    if (m.spawnTimer > 0) {
      m.spawnTimer -= dt;
      m.group.position.y = getWalkableY(m.group.position.x, m.group.position.z) - (m.spawnTimer / 0.45) * 1.9;
      return;
    }
    if (dist > 34) return;

    const slowMult = m.chillTimer > 0 ? 0.58 : 1.0;
    if (m.chillTimer > 0) m.chillTimer -= dt;

    if (m.knockVel.lengthSq() > 0.05) {
      const knx = m.group.position.x + m.knockVel.x * dt, knz = m.group.position.z + m.knockVel.z * dt;
      if (!hitsCollider(knx, knz, 0.5)) {
        m.group.position.x = knx; m.group.position.z = knz; m.group.position.y = getWalkableY(knx, knz);
      }
      m.knockVel.multiplyScalar(Math.exp(-9 * dt));
    }
    if (m.stagger > 0) { m.stagger -= dt; return; }
    m.group.lookAt(playerPos.x, m.group.position.y, playerPos.z);

    if (m.combat === 'melee') {
      if (m.windup > 0) {
        m.windup -= dt * slowMult;
        m.weaponArm.rotation.x = THREE.MathUtils.lerp(-1.9, 0.9, 1 - m.windup / 0.42);
        if (m.windup <= 0) {
          if (dist < 2.85) damagePlayer(m.dmg, m.group.position);
          m.atkTimer = 1.15 + Math.random() * 0.35;
        }
      } else {
        m.weaponArm.rotation.x = THREE.MathUtils.lerp(m.weaponArm.rotation.x, 0, 0.2);
        if (dist > 2.2) {
          const dx = (playerPos.x - m.group.position.x) / dist, dz = (playerPos.z - m.group.position.z) / dist;
          const nx = m.group.position.x + dx * m.speed * slowMult * dt, nz = m.group.position.z + dz * m.speed * slowMult * dt;
          if (!isInWater(nx, nz) && !hitsCollider(nx, nz, 0.45)) {
            m.group.position.set(nx, getWalkableY(nx, nz), nz);
          } else {
            const sx = m.group.position.x - dz * m.speed * slowMult * dt, sz = m.group.position.z + dx * m.speed * slowMult * dt;
            if (!isInWater(sx, sz)) m.group.position.set(sx, getWalkableY(sx, sz), sz);
          }
          m.leftLeg.rotation.x = Math.sin(t * 10) * 0.5; m.rightLeg.rotation.x = -Math.sin(t * 10) * 0.5;
        }
        if (dist <= 2.55) {
          m.atkTimer -= dt * slowMult;
          if (m.atkTimer <= 0) { m.windup = 0.42; spawnParticles(m.group.position, m.accentHex, 4, { spread: 3, upRand: 2, life: 0.22 }); }
        }
      }
    } else {
      if (dist > 8.5 && dist < 24) {
        const nx = m.group.position.x + ((playerPos.x - m.group.position.x) / dist) * m.speed * slowMult * dt;
        const nz = m.group.position.z + ((playerPos.z - m.group.position.z) / dist) * m.speed * slowMult * dt;
        if (!isInWater(nx, nz)) m.group.position.set(nx, getWalkableY(nx, nz), nz);
      }
      if (dist < 22) {
        m.atkTimer -= dt * slowMult;
        if (m.atkTimer <= 0) { spawnOrb(m.group.position, playerPos, m.accentHex, m, 8.6, m.dmg); m.atkTimer = 2.1 + Math.random() * 0.6; }
      }
    }
  });

  // --- PLAYER ARROWS / CROSSBOW BOLTS ---
  const shootables = getAllShootableTargets();
  for (let i = 0; i < arrowPool.length; i++) {
    const a = arrowPool[i];
    if (!a.active) continue;
    a.life -= dt;
    if (a.life <= 0) { a.active = false; a.mesh.visible = false; continue; }
    if (a.target && a.target.hp > 0 && a.target.group.visible) {
      const spd = a.vel.length();
      const desired = new THREE.Vector3(a.target.group.position.x - a.mesh.position.x, 0, a.target.group.position.z - a.mesh.position.z).normalize().multiplyScalar(spd);
      a.vel.lerp(desired, 7.5 * dt).setLength(spd);
      a.mesh.rotation.y = Math.atan2(a.vel.x, a.vel.z);
    }
    a.mesh.position.addScaledVector(a.vel, dt);
    for (let j = 0; j < shootables.length; j++) {
      const h = shootables[j];
      const hitRad = h.isTrialTarget ? 1.65 : h.id === 'volcanic' ? 2.4 : h.isBoss ? 1.9 : 1.25;
      if (Math.hypot(a.mesh.position.x - h.group.position.x, a.mesh.position.z - h.group.position.z) < hitRad) {
        damageEnemy(h, a.dmg, playerPos, a.dmg >= 30);
        spawnParticles(a.mesh.position, a.hex, 8, { spread: 6, upRand: 3 });
        a.active = false; a.mesh.visible = false; break;
      }
    }
  }

  // --- HAZARD PILLARS ---
  for (let i = 0; i < hazardPool.length; i++) {
    const h = hazardPool[i];
    if (!h.active) continue;
    if (h.timer > 0) {
      h.timer -= dt; h.ring.material.opacity = 0.4 + (1 - h.timer / h.maxTimer) * 0.6;
      if (h.timer <= 0) {
        h.burstTimer = 0.45; h.ring.visible = false; h.spike.position.y = 1.65;
        spawnExpandingRing(h.g.position, h.hex, h.radius * 1.4, 0.35);
        spawnParticles(h.g.position, h.hex, 12, { spread: 7, upMin: 2.5, upRand: 4 });
        if (Math.hypot(playerPos.x - h.g.position.x, playerPos.z - h.g.position.z) < h.radius) damagePlayer(h.dmg, h.g.position);
      }
    } else {
      h.burstTimer -= dt;
      h.spike.position.y = THREE.MathUtils.lerp(-2.4, 1.65, Math.max(0, h.burstTimer / 0.45));
      if (h.burstTimer <= 0) { h.active = false; h.g.visible = false; }
    }
  }

  // --- ENEMY ORBS & STATIC LIGHT POOL ---
  let lightIdx = 0;
  for (let i = 0; i < orbPool.length; i++) {
    const o = orbPool[i];
    if (!o.active) continue;
    o.mesh.position.addScaledVector(o.vel, dt);
    const distPlayer = Math.hypot(o.mesh.position.x - playerPos.x, o.mesh.position.z - playerPos.z);
    if (distPlayer < 0.95) {
      spawnParticles(o.mesh.position, o.colorHex, 10, { spread: 8, upRand: 4, bounce: true });
      spawnExpandingRing(o.mesh.position, o.colorHex, 2.0, 0.28);
      damagePlayer(o.dmg, o.mesh.position);
      o.active = false; o.mesh.visible = false; continue;
    } else if (o.mesh.position.distanceTo(playerPos) > 54) {
      o.active = false; o.mesh.visible = false; continue;
    }
    if (lightIdx < orbLightPool.length) {
      orbLightPool[lightIdx].position.copy(o.mesh.position);
      orbLightPool[lightIdx].color.setHex(o.colorHex);
      orbLightPool[lightIdx].intensity = 14;
      lightIdx++;
    }
  }
  for (let i = lightIdx; i < orbLightPool.length; i++) orbLightPool[i].intensity = 0;

  // --- UPDATE POOLED VFX ---
  updateParticlesPool(dt);
  soulPool.forEach((s) => {
    if (!s.active) return; s.life -= dt;
    if (s.life <= 0) { s.active = false; s.g.visible = false; return; }
    const r = s.life / s.maxLife; s.g.position.y += dt * 2.4; s.g.position.x = s.baseX + Math.sin(t * 5 + s.phase) * 0.45;
    s.core.material.opacity = r * 0.85; s.tail.material.opacity = r * 0.5;
  });
  vfxRingPool.forEach((r) => {
    if (!r.active) return; r.life -= dt;
    if (r.life <= 0) { r.active = false; r.m.visible = false; return; }
    const p = 1 - r.life / r.maxLife; r.m.scale.setScalar(0.35 + p * r.maxScale); r.m.material.opacity = (1 - p) * 0.85;
  });
  if (healPillarTimer > 0) {
    healPillarTimer -= dt;
    const r = Math.max(0, healPillarTimer / 0.45);
    healPillar.position.set(playerPos.x, playerPos.y + 6.5, playerPos.z);
    healPillar.scale.set(r, 1, r); healPillar.material.opacity = r * 0.48;
    if (healPillarTimer <= 0) healPillar.visible = false;
  }
  afterimagePool.forEach((a) => {
    if (!a.active) return; a.life -= dt;
    if (a.life <= 0) { a.active = false; a.g.visible = false; return; }
    a.mat.opacity = (a.life / a.maxLife) * 0.5;
  });

  // Smooth Camera Follow + Bow Tension Zoom
  shake = Math.max(0, shake - rawDt * 2.5);
  const sx = (Math.random() - 0.5) * shake, sy = (Math.random() - 0.5) * shake;
  const bowZoom = isChargingRanged ? -bowCharge * 4.4 : 0;
  const bossZoom = inBossFight && activeBoss.id === 'volcanic' ? 2.4 : 0;
  const zoomOut = (isMounted ? 3.5 + (horse.speed / 18.2) * 3.2 : inArena ? -2.2 : 0) + bowZoom + bossZoom;

  camera.position.x = THREE.MathUtils.lerp(camera.position.x, playerPos.x + sx, 1 - Math.exp(-7 * rawDt));
  camera.position.y = THREE.MathUtils.lerp(camera.position.y, playerPos.y + 18.5 + zoomOut * 0.72 + sy, 1 - Math.exp(-7 * rawDt));
  camera.position.z = THREE.MathUtils.lerp(camera.position.z, playerPos.z + 17.5 + zoomOut, 1 - Math.exp(-7 * rawDt));
  camera.lookAt(playerPos.x, playerPos.y + (isMounted ? 1.8 : 1.0), playerPos.z - 1.2);

  moonLight.position.set(playerPos.x + 18, 34, playerPos.z + 14);
  moonLight.target.position.set(playerPos.x, 0, playerPos.z);

  ui.updateFloatTexts(rawDt, camera);

  uiTimer += rawDt;
  if (uiTimer >= 0.1) {
    uiTimer = 0;
    if (postQuestStage === 2 && raceActive) updatePostRelicObjective();
    const ctx = getCurrentInteractContext();
    ui.setInteract(ctx ? ctx.label : null);
    ui.updateArea(getAreaInfo(playerPos.x, playerPos.z), inBossFight);
    refreshStatus();
    ui.updateMinimap({
      playerPos, playerYaw: getActiveYaw(), horsePos: horse.root.position,
      isMounted, horseAvailable, mobs, activeBoss,
      objectivePos: arrowTarget,
      relics: world.relics,
    });
  }

  composer.render();
}

animate();