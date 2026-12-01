import * as THREE from 'three';

// =========================================================
// WORLD CONSTANTS, LANDMARKS & BIOME MATH
// =========================================================
export const WORLD_HALF = 105;
export const BRIDGE_Z = 6.0;
export const BRIDGE_HALF_LEN = 7.6;
export const BRIDGE_HALF_W = 2.5;

export function getStreamX(z) {
  const t = z + 14.0;
  return (
    -24.0 +
    Math.sin(t * 0.052) * 6.8 +
    THREE.MathUtils.clamp(t, 0, 30) * 0.12 -
    Math.max(0, t - 36) * 0.24
  );
}

export const BRIDGE_X = getStreamX(BRIDGE_Z);
export const WATERFALL_POOL = new THREE.Vector3(-24, 0, -14);
export const SNOW_SPAWN = new THREE.Vector3(-82, 0, -74);
export const SHELTER_POS = new THREE.Vector3(-68, 0, -63);
export const SHELTER_LOOT_POS = new THREE.Vector3(SHELTER_POS.x - 1.1, 0.6, SHELTER_POS.z - 0.8);
export const SNOW_MONUMENT_POS = new THREE.Vector3(-54, 0, -44);
export const GATE_POS = new THREE.Vector3(0, 0, -22);
export const VILLAGE_CENTER = new THREE.Vector3(0, 0, -42);
export const WEST_GATE_POS = new THREE.Vector3(-20, 0, -48);
export const BLACKSMITH_POS = new THREE.Vector3(-8.2, 0, -31.8);
export const HERBALIST_POS = new THREE.Vector3(8.2, 0, -44.4);
export const TAVERN_KEEPER_POS = new THREE.Vector3(8.4, 0, -33.2);
export const KEEP_POS = new THREE.Vector3(0, 0, -70);
export const CALDERA_POS = new THREE.Vector3(64, 0, -56);
export const JUNGLE_RUINS_POS = new THREE.Vector3(10, 0, 56);
export const JUNGLE_POND_POS = new THREE.Vector3(24, 0, 46);
export const SWAMP_CENTER = new THREE.Vector3(-60, 0, 54);
export const DESERT_OASIS_POS = new THREE.Vector3(52, 0, 29);
export const DESERT_TEMPLE_POS = new THREE.Vector3(68, 0, 14);
export const DESERT_ENTRANCE_POS = new THREE.Vector3(59.5, 0, 14);

export const TEMPLE_ARENA_CENTER = new THREE.Vector3(0, 0, 165);
export const TEMPLE_ARENA_HALF = 18;

export const RELIC_SPOTS = [
  { id: 'relic_frost',   name: 'Shard of Rime',     pos: new THREE.Vector3(-76, 0, -50), hex: 0x88eeff },
  { id: 'relic_caldera', name: 'Cinder Heart',      pos: new THREE.Vector3(52, 0, -66),  hex: 0xff6622 },
  { id: 'relic_jungle',  name: 'Verdant Idol Tear', pos: new THREE.Vector3(31, 0, 53),   hex: 0x55ffaa },
  { id: 'relic_swamp',   name: 'Fenlight Lantern',  pos: new THREE.Vector3(-66, 0, 62),  hex: 0x77ffcc },
  { id: 'relic_desert',  name: 'Sunstone Seal',     pos: new THREE.Vector3(78, 0, -2),   hex: 0xffcc44 },
];
export const SNOW_DRIFTS = [
  [-75, -69], [-61, -55], [-46, -54], [-66, -42], [-48, -32], [-78, -62],
];

export function isInDeepSnow(x, z) {
  if (isInTempleArena(x, z)) return false;
  for (let i = 0; i < SNOW_DRIFTS.length; i++) {
    const dx = (x - SNOW_DRIFTS[i][0]) / 3.9;
    const dz = (z - SNOW_DRIFTS[i][1]) / 2.7;
    if (dx * dx + dz * dz < 1.0) return true;
  }
  return false;
}

function smoothstep(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function isInTempleArena(x, z) {
  return z > 130;
}

export function isOnBridge(x, z) {
  if (isInTempleArena(x, z)) return false;
  return Math.abs(z - BRIDGE_Z) <= BRIDGE_HALF_W && Math.abs(x - BRIDGE_X) <= BRIDGE_HALF_LEN;
}

export function getBridgeY(x) {
  const u = THREE.MathUtils.clamp((x - BRIDGE_X) / BRIDGE_HALF_LEN, -1, 1);
  return Math.cos(u * Math.PI * 0.5) * 1.75;
}

export function getWaterDistance(x, z) {
  if (isInTempleArena(x, z)) return 999;
  const distPool = Math.hypot(x - WATERFALL_POOL.x, z - WATERFALL_POOL.z) - 8.4;
  const distJunglePond = Math.hypot(x - JUNGLE_POND_POS.x, z - JUNGLE_POND_POS.z) - 6.6;
  const distOasis = Math.hypot(x - DESERT_OASIS_POS.x, z - DESERT_OASIS_POS.z) - 3.6;
  let distStream = 999;
  if (z >= -14.5 && z <= 96) {
    const sx = getStreamX(z);
    const halfW = 3.3 + smoothstep(24, 72, z) * 2.4;
    distStream = Math.abs(x - sx) - halfW;
  }
  return Math.min(distPool, distStream, distJunglePond, distOasis);
}

export function isInWater(x, z) {
  if (isInTempleArena(x, z) || isOnBridge(x, z)) return false;
  return getWaterDistance(x, z) < 0;
}

export function getBiomeWeights(x, z) {
  if (isInTempleArena(x, z)) {
    return { meadow: 0, frost: 0, ice: 0, caldera: 0, swamp: 0, jungle: 0, steppe: 0, desert: 1 };
  }
  const wx = x + Math.sin(z * 0.038) * 9.5 + Math.cos(z * 0.018) * 5.0;
  const wz = z + Math.cos(x * 0.038) * 9.5 + Math.sin(x * 0.02) * 5.0;
  const villageMask = 1.0 - smoothstep(16, 30, Math.hypot(x, z + 42));

  const iceRaw = smoothstep(-28, -48, wx) * smoothstep(-14, -34, wz);
  const frostRaw = smoothstep(-14, -32, wx) * smoothstep(2, -18, wz) * (1.0 - iceRaw * 0.85);
  const calderaRaw = smoothstep(28, 48, wx) * smoothstep(-20, -40, wz);
  const swampRaw = smoothstep(-16, -34, wx) * smoothstep(20, 38, wz);
  const jungleRaw = smoothstep(-22, -4, wx) * (1.0 - smoothstep(46, 66, wx)) * smoothstep(16, 32, wz);
  const desertLat = smoothstep(-24, -4, wz) * (1.0 - smoothstep(38, 60, wz));
  const desertRaw = smoothstep(44, 62, wx) * desertLat;
  const steppeRaw = smoothstep(22, 42, wx) * (1.0 - desertRaw * 0.85) * (1.0 - calderaRaw * 0.85) * smoothstep(-30, -10, wz) * (1.0 - smoothstep(36, 56, wz));

  const ice = iceRaw * (1.0 - villageMask);
  const frost = frostRaw * (1.0 - villageMask);
  const caldera = calderaRaw * (1.0 - villageMask);
  const swamp = swampRaw * (1.0 - villageMask);
  const jungle = jungleRaw * (1.0 - villageMask);
  const steppe = steppeRaw * (1.0 - villageMask);
  const desert = desertRaw * (1.0 - villageMask);

  const others = ice + frost + caldera + swamp + jungle + steppe + desert;
  const meadow = Math.max(0.05, 1.0 - others);
  const sum = meadow + others;

  return {
    meadow: meadow / sum,
    frost: frost / sum,
    ice: ice / sum,
    caldera: caldera / sum,
    swamp: swamp / sum,
    jungle: jungle / sum,
    steppe: steppe / sum,
    desert: desert / sum,
  };
}

export function getAreaInfo(x, z) {
  if (isInTempleArena(x, z)) return { id: 'arena', name: 'INNER SUN SANCTUM', sub: 'CHAMBER OF THE PHARAOH' };
  if (isOnBridge(x, z)) return { id: 'bridge', name: 'SILVERSTREAM BRIDGE', sub: 'CROSSING OF THE MOONFALL STREAM' };
  if (Math.hypot(x - SHELTER_POS.x, z - SHELTER_POS.z) < 9.5) return { id: 'shelter', name: 'FROSTBITTEN SHELTER', sub: 'RUINED OUTPOST' };
  if (Math.hypot(x - WATERFALL_POOL.x, z - WATERFALL_POOL.z) < 15.5) return { id: 'waterfall', name: 'MOONFALL WATERFALL', sub: 'ANCIENT CASCADE' };
  if (Math.hypot(x - CALDERA_POS.x, z - CALDERA_POS.z) < 17) return { id: 'caldera_geyser', name: 'OBSIDIAN MAGMA GEYSER', sub: 'HEART OF THE ASHEN CALDERA' };
  if (Math.hypot(x - DESERT_OASIS_POS.x, z - DESERT_OASIS_POS.z) < 9.5) return { id: 'oasis', name: 'SCORCHED OASIS', sub: 'LAST SPRING OF THE DUNES' };
  if (Math.hypot(x - DESERT_TEMPLE_POS.x, z - DESERT_TEMPLE_POS.z) < 18) return { id: 'temple', name: 'SUNKEN SAND TEMPLE', sub: 'ANCIENT MONUMENT OF THE DUNES' };
  if (Math.hypot(x - SNOW_MONUMENT_POS.x, z - SNOW_MONUMENT_POS.z) < 16) return { id: 'cairn', name: 'SHIVERPEAK SANCTUM', sub: 'ANCIENT FROST MONOLITHS' };
  if (Math.hypot(x - JUNGLE_POND_POS.x, z - JUNGLE_POND_POS.z) < 12) return { id: 'cenote', name: 'EMERALD CENOTE', sub: 'SACRED JUNGLE CASCADE' };
  if (Math.hypot(x - JUNGLE_RUINS_POS.x, z - JUNGLE_RUINS_POS.z) < 15) return { id: 'jruins', name: 'OVERGROWN IDOL RUINS', sub: 'HEART OF THE DEEPWOOD' };
  if (Math.hypot(x - KEEP_POS.x, z - KEEP_POS.z) < 15) return { id: 'keep', name: 'ASHEN KEEP', sub: 'NORTHERN RUINS' };
  if (Math.abs(x) < 22 && z < -24 && z > -64) return { id: 'village', name: 'ASHENBROOK VILLAGE', sub: 'HAMLET BEYOND THE GATE' };
  if (Math.abs(x) < 11 && Math.abs(z - GATE_POS.z) < 5) return { id: 'gate', name: 'CITADEL GATE', sub: 'THRESHOLD OF ASHENBROOK' };

  const b = getBiomeWeights(x, z);
  const entries = [
    { id: 'caldera', w: b.caldera, name: 'ASHEN CALDERA', sub: 'SCORCHING VOLCANIC WASTES' },
    { id: 'ice', w: b.ice, name: 'SHIVERPEAK FROSTLANDS', sub: 'FROZEN HIGHLANDS' },
    { id: 'frost', w: b.frost, name: 'FROSTPINE FOOTHILLS', sub: 'CHILLED BORDERLANDS' },
    { id: 'swamp', w: b.swamp, name: 'MISTY FENLANDS', sub: 'SULFURIC MARSHES' },
    { id: 'jungle', w: b.jungle, name: 'DEEPWOOD CANOPY', sub: 'VAST ANCIENT JUNGLE' },
    { id: 'desert', w: b.desert, name: 'SUNSCORCH BARRENS', sub: 'ARID DUNES' },
    { id: 'steppe', w: b.steppe, name: 'OCHRE STEPPE', sub: 'DRY SCRUBLANDS' },
    { id: 'meadow', w: b.meadow, name: 'WHISPERING MEADOW', sub: 'TEMPERATE VALLEY' },
  ];
  entries.sort((a, c) => c.w - a.w);
  return entries[0];
}

export function getGroundY(x, z) {
  if (isInTempleArena(x, z)) return 0;

  const wDist = getWaterDistance(x, z);
  if (wDist < 2.2) return THREE.MathUtils.lerp(-0.58, 0.0, smoothstep(-1.2, 2.2, wDist));

  if (Math.abs(x) < 23 && z < -20 && z > -78) return 0;
  if (Math.abs(x) < 9 && z > -24 && z < 26) return 0;
  if (Math.abs(z - BRIDGE_Z) < 6 && x < 2 && x > BRIDGE_X - 11) return 0;
  if (Math.abs(z - WEST_GATE_POS.z) < 6 && x < -14 && x > -46) return 0.1;
  if (Math.hypot(x - SHELTER_POS.x, z - SHELTER_POS.z) < 13) return 0.2;
  if (Math.hypot(x - SNOW_SPAWN.x, z - SNOW_SPAWN.z) < 10) return 0.2;
  if (Math.hypot(x - DESERT_TEMPLE_POS.x, z - DESERT_TEMPLE_POS.z) < 17) return 0.2;
  if (Math.hypot(x - SNOW_MONUMENT_POS.x, z - SNOW_MONUMENT_POS.z) < 15) return 0.2;
  if (Math.hypot(x - JUNGLE_RUINS_POS.x, z - JUNGLE_RUINS_POS.z) < 14) return 0.1;
  if (Math.hypot(x - CALDERA_POS.x, z - CALDERA_POS.z) < 20.5) return 0.15;

  const b = getBiomeWeights(x, z);
  const meadowHill = Math.max(0, (Math.sin(x * 0.065) * Math.cos(z * 0.065) + 0.4) * 1.4);
  const duneHill = (Math.sin(x * 0.085 + z * 0.05) * 0.5 + 0.5) * 2.5;
  const frostRidge = Math.max(0, (Math.sin(x * 0.075) * Math.sin(z * 0.075) + 0.55) * 2.6);
  const calderaRidge = Math.max(0, (Math.cos(x * 0.09) * Math.sin(z * 0.08) + 0.45) * 2.8);
  const jungleMound = Math.max(0, (Math.sin(x * 0.08 + 1.2) * Math.cos(z * 0.07) + 0.35) * 1.4);

  const h =
    b.meadow * meadowHill + b.jungle * jungleMound + b.steppe * duneHill * 0.65 +
    b.desert * duneHill + b.frost * frostRidge * 0.7 + b.ice * frostRidge + b.caldera * calderaRidge;

  const fWater = smoothstep(2.2, 7.5, wDist);
  const fTemple = smoothstep(15, 25, Math.hypot(x - DESERT_TEMPLE_POS.x, z - DESERT_TEMPLE_POS.z));
  const fCairn = smoothstep(13, 23, Math.hypot(x - SNOW_MONUMENT_POS.x, z - SNOW_MONUMENT_POS.z));
  const fShelter = smoothstep(11, 20, Math.hypot(x - SHELTER_POS.x, z - SHELTER_POS.z));
  const fJRuins = smoothstep(12, 22, Math.hypot(x - JUNGLE_RUINS_POS.x, z - JUNGLE_RUINS_POS.z));
  const fCaldera = smoothstep(19, 29, Math.hypot(x - CALDERA_POS.x, z - CALDERA_POS.z));
  return h * fWater * fTemple * fCairn * fShelter * fJRuins * fCaldera;
}

export function getWalkableY(x, z) {
  if (isInTempleArena(x, z)) return 0;
  return isOnBridge(x, z) ? getBridgeY(x) : Math.max(0.0, getGroundY(x, z));
}

function blendBiomeColor(target, colors, b) {
  target.setRGB(
    colors.meadow.r * b.meadow + colors.frost.r * b.frost + colors.ice.r * b.ice + colors.caldera.r * b.caldera +
      colors.swamp.r * b.swamp + colors.jungle.r * b.jungle + colors.steppe.r * b.steppe + colors.desert.r * b.desert,
    colors.meadow.g * b.meadow + colors.frost.g * b.frost + colors.ice.g * b.ice + colors.caldera.g * b.caldera +
      colors.swamp.g * b.swamp + colors.jungle.g * b.jungle + colors.steppe.g * b.steppe + colors.desert.g * b.desert,
    colors.meadow.b * b.meadow + colors.frost.b * b.frost + colors.ice.b * b.ice + colors.caldera.b * b.caldera +
      colors.swamp.b * b.swamp + colors.jungle.b * b.jungle + colors.steppe.b * b.steppe + colors.desert.b * b.desert
  );
}

// =========================================================
// PROCEDURAL TEXTURES (100% NON-AI)
// =========================================================
function createGroundDetailTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#c8c8c8'; ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 12000; i++) {
    const v = 145 + Math.floor(Math.random() * 105);
    ctx.strokeStyle = `rgb(${v},${v},${v})`; ctx.lineWidth = 1;
    const x = Math.random() * 512, y = Math.random() * 512;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (Math.random() - 0.35) * 4, y - 4 - Math.random() * 6); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(16, 16);
  return tex;
}

export function createAsciiRockTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#181e24'; ctx.fillRect(0, 0, 256, 256);
  const glyphs = '08Q#WM@*+:-.'; ctx.font = 'bold 11px monospace';
  for (let y = 10; y < 256; y += 11) {
    for (let x = 2; x < 256; x += 8) {
      const s = 44 + Math.floor(Math.random() * 90);
      ctx.fillStyle = `rgb(${s}, ${s + 8}, ${s + 16})`;
      ctx.fillText(glyphs[Math.floor(Math.random() * glyphs.length)], x, y);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(2, 2);
  return tex;
}

function createBrickTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#14191f'; ctx.fillRect(0, 0, 256, 256);
  const rows = 10, rowH = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * 24;
    for (let x = -24; x < 280; x += 48) {
      const s = 64 + Math.floor(Math.random() * 48);
      ctx.fillStyle = `rgb(${s}, ${s + 7}, ${s + 14})`;
      ctx.fillRect(x + offset + 2, r * rowH + 2, 44, rowH - 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createSandstoneTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#5c452b'; ctx.fillRect(0, 0, 256, 256);
  const rows = 8, rowH = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * 28;
    for (let x = -28; x < 284; x += 56) {
      const s = 128 + Math.floor(Math.random() * 38);
      ctx.fillStyle = `rgb(${s + 18}, ${s - 6}, ${s - 42})`;
      ctx.fillRect(x + offset + 2, r * rowH + 2, 52, rowH - 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createWoodPlankTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#2a1d14'; ctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 28) {
    const s = 58 + Math.floor(Math.random() * 26);
    ctx.fillStyle = `rgb(${s + 18}, ${s}, ${s - 18})`;
    ctx.fillRect(x + 2, 0, 24, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createWaterfallTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0d2233'; ctx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 420; i++) {
    const bright = Math.random();
    ctx.fillStyle = bright > 0.72 ? '#e6f7ff' : bright > 0.35 ? '#79b8de' : '#265373';
    ctx.fillRect(Math.random() * 256, Math.random() * 512, 1.5 + Math.random() * 3, 18 + Math.random() * 55);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createRiverTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0b2236'; ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 340; i++) {
    ctx.fillStyle = i % 3 === 0 ? '#a6e0ff' : '#1c5278';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 4 + Math.random() * 14, 14 + Math.random() * 28);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(2, 22);
  return tex;
}

function createMoonReflectionTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 118);
  grad.addColorStop(0, 'rgba(230, 245, 255, 0.92)');
  grad.addColorStop(0.68, 'rgba(170, 205, 230, 0.65)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(128, 128, 118, 0, Math.PI * 2); ctx.fill();
  ctx.font = 'bold 11px monospace';
  const chars = '@#MW08Q=+:-.';
  for (let y = 16; y < 240; y += 9) {
    const wave = Math.sin(y * 0.25) * 6;
    for (let x = 16; x < 240; x += 8) {
      const d = Math.hypot(x - 128, y - 128);
      if (d < 105) {
        const shade = d < 65 ? 245 : 175;
        ctx.fillStyle = `rgba(${shade}, ${shade + 5}, 255, ${0.85 - d / 135})`;
        ctx.fillText(chars[(x + y) % chars.length], x + wave, y);
      }
    }
  }
  return new THREE.CanvasTexture(c);
}

function createMistTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(215, 235, 250, 0.55)');
  g.addColorStop(0.5, 'rgba(140, 175, 205, 0.22)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// =========================================================
// BUILD WORLD
// =========================================================
export function buildWorld(scene) {
  const colliders = [];
  const lightSources = [];
  const animatedFlames = [];
  const smokePuffs = [];
  const banners = [];
  const swampBubbles = [];

  const rockMat = new THREE.MeshStandardMaterial({ map: createAsciiRockTexture(), roughness: 0.92, flatShading: true });
  const basaltMat = new THREE.MeshStandardMaterial({ map: createAsciiRockTexture(), color: 0x3b2c32, roughness: 0.9, flatShading: true });
  const mossMat = new THREE.MeshStandardMaterial({ color: 0x245232, roughness: 0.95, flatShading: true });
  const brickMat = new THREE.MeshStandardMaterial({ map: createBrickTexture(), roughness: 0.9 });
  const sandstoneMat = new THREE.MeshStandardMaterial({ map: createSandstoneTexture(), roughness: 0.9 });
  const woodMat = new THREE.MeshStandardMaterial({ map: createWoodPlankTexture(), roughness: 0.85 });
  const plasterMat = new THREE.MeshStandardMaterial({ color: 0x8f8a7e, roughness: 0.9 });
  const slateRoofMat = new THREE.MeshStandardMaterial({ color: 0x2a3340, roughness: 0.85, flatShading: true });
  const warmRoofMat = new THREE.MeshStandardMaterial({ color: 0x5c3028, roughness: 0.88, flatShading: true });
  const thatchMat = new THREE.MeshStandardMaterial({ color: 0x7a653c, roughness: 0.92, flatShading: true });
  const glowWinMat = new THREE.MeshBasicMaterial({ color: 0xffc066 });
  const emberMat = new THREE.MeshBasicMaterial({ color: 0xff6622 });
  const lavaMat = new THREE.MeshBasicMaterial({ color: 0xff4c1a });
  const frostRuneMat = new THREE.MeshBasicMaterial({ color: 0x88eeff });
  const jungleGlowMat = new THREE.MeshBasicMaterial({ color: 0x55ffaa });
  const boneMat = new THREE.MeshStandardMaterial({ color: 0xded5c3, roughness: 0.85 });

  const envLightPool = Array.from({ length: 3 }, () => {
    const pl = new THREE.PointLight(0xff8833, 0, 26, 1.2);
    pl.position.set(0, -50, 0); scene.add(pl);
    return pl;
  });

  function registerLight(x, y, z, color = 0xff8833, intensity = 24, distance = 22) {
    lightSources.push({ pos: new THREE.Vector3(x, y, z), color, intensity, distance, phase: Math.random() * 10 });
  }

  // --- 1. MULTI-BIOME TERRAIN ---
  const biomeColors = {
    meadow: new THREE.Color(0x1b3a24), frost: new THREE.Color(0x3a4d54), ice: new THREE.Color(0x9bb7c9),
    caldera: new THREE.Color(0x2e2124), swamp: new THREE.Color(0x1b2b20), jungle: new THREE.Color(0x113821),
    steppe: new THREE.Color(0x52452f), desert: new THREE.Color(0x876a45), bed: new THREE.Color(0x0b1a24),
  };

  const groundGeo = new THREE.PlaneGeometry(224, 224, 128, 128);
  groundGeo.rotateX(-Math.PI / 2);
  const gPos = groundGeo.attributes.position;
  const vColors = new Float32Array(gPos.count * 3);
  const cTmp = new THREE.Color();

  for (let i = 0; i < gPos.count; i++) {
    const x = gPos.getX(i), z = gPos.getZ(i);
    gPos.setY(i, getGroundY(x, z));
    blendBiomeColor(cTmp, biomeColors, getBiomeWeights(x, z));
    const wDist = getWaterDistance(x, z);
    if (wDist < 2.2) cTmp.lerp(biomeColors.bed, (1.0 - smoothstep(-0.6, 2.2, wDist)) * 0.85);
    vColors[i * 3] = cTmp.r; vColors[i * 3 + 1] = cTmp.g; vColors[i * 3 + 2] = cTmp.b;
  }
  groundGeo.setAttribute('color', new THREE.BufferAttribute(vColors, 3));
  groundGeo.computeVertexNormals();

  const ground = new THREE.Mesh(
    groundGeo,
    new THREE.MeshStandardMaterial({ map: createGroundDetailTexture(), vertexColors: true, roughness: 0.94 })
  );
  ground.receiveShadow = true;
  scene.add(ground);

  // --- 2. COBBLESTONE ROADS ---
  const roadMat = new THREE.MeshStandardMaterial({ map: createBrickTexture(), color: 0x6f7b87, roughness: 0.95 });
  for (let z = -66; z <= 26; z += 3.2) {
    const rx = z < -20 ? 0 : Math.sin(z * 0.08) * 2.2;
    const slab = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 3.4), roadMat);
    slab.rotation.x = -Math.PI / 2; slab.position.set(rx, 0.04, z); slab.receiveShadow = true; scene.add(slab);
  }
  for (let x = BRIDGE_X + BRIDGE_HALF_LEN - 0.5; x <= 1.0; x += 2.6) {
    const slab = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 3.2), roadMat);
    slab.rotation.x = -Math.PI / 2; slab.position.set(x, 0.045, BRIDGE_Z); slab.receiveShadow = true; scene.add(slab);
  }
  for (let x = -30; x <= -4; x += 2.6) {
    const slab = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 3.6), roadMat);
    slab.rotation.x = -Math.PI / 2; slab.position.set(x, 0.043, WEST_GATE_POS.z); slab.receiveShadow = true; scene.add(slab);
  }
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(7.5, 24), roadMat);
  plaza.rotation.x = -Math.PI / 2; plaza.position.set(0, 0.045, -41); plaza.receiveShadow = true; scene.add(plaza);

  // --- 3. STREAM, MOONFALL POOL, JUNGLE CENOTE & SCARCE DESERT OASIS ---
  const riverTex = createRiverTexture();
  const waterMat = new THREE.MeshStandardMaterial({
    map: riverTex, color: 0x2a72a3, emissive: 0x0a253b, roughness: 0.16, metalness: 0.55, side: THREE.DoubleSide,
  });

  const streamSegs = 90;
  const streamGeo = new THREE.BufferGeometry();
  const sVerts = [], sUvs = [];
  for (let i = 0; i < streamSegs; i++) {
    const z0 = -14.0 + (i / streamSegs) * 112, z1 = -14.0 + ((i + 1) / streamSegs) * 112;
    const x0 = getStreamX(z0), x1 = getStreamX(z1);
    const w0 = 3.7 + smoothstep(24, 72, z0) * 2.4, w1 = 3.7 + smoothstep(24, 72, z1) * 2.4;
    const v0 = i / streamSegs, v1 = (i + 1) / streamSegs;
    sVerts.push(x0 - w0, 0.08, z0, x1 - w1, 0.08, z1, x1 + w1, 0.08, z1, x0 - w0, 0.08, z0, x1 + w1, 0.08, z1, x0 + w0, 0.08, z0);
    sUvs.push(0, v0, 0, v1, 1, v1, 0, v0, 1, v1, 1, v0);
  }
  streamGeo.setAttribute('position', new THREE.Float32BufferAttribute(sVerts, 3));
  streamGeo.setAttribute('uv', new THREE.Float32BufferAttribute(sUvs, 2));
  streamGeo.computeVertexNormals();
  const streamMesh = new THREE.Mesh(streamGeo, waterMat); streamMesh.receiveShadow = true; scene.add(streamMesh);

  const basinPool = new THREE.Mesh(new THREE.CircleGeometry(9.2, 36), waterMat);
  basinPool.rotation.x = -Math.PI / 2; basinPool.position.set(WATERFALL_POOL.x, 0.085, WATERFALL_POOL.z); scene.add(basinPool);

  // EMERALD JUNGLE CENOTE
  const junglePondMat = new THREE.MeshStandardMaterial({
    map: riverTex, color: 0x228c74, emissive: 0x0a382c, roughness: 0.14, metalness: 0.45, side: THREE.DoubleSide,
  });
  const junglePond = new THREE.Mesh(new THREE.CircleGeometry(7.2, 32), junglePondMat);
  junglePond.rotation.x = -Math.PI / 2; junglePond.position.set(JUNGLE_POND_POS.x, 0.08, JUNGLE_POND_POS.z); scene.add(junglePond);

  const cenoteArch = new THREE.Group();
  cenoteArch.position.set(JUNGLE_POND_POS.x, 0, JUNGLE_POND_POS.z - 5.8);
  const cArchRing = new THREE.Mesh(new THREE.TorusGeometry(4.8, 0.85, 7, 16, Math.PI), mossMat);
  cArchRing.position.y = 0.8;
  const cenoteWfTex = createWaterfallTexture();
  const cFall = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 5.2),
    new THREE.MeshBasicMaterial({ map: cenoteWfTex, color: 0x99ffe6, transparent: true, opacity: 0.82, side: THREE.DoubleSide })
  );
  cFall.position.set(0, 2.7, 0.35);
  cenoteArch.add(cArchRing, cFall);
  for (let v = -2; v <= 2; v++) {
    const vine = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.6 + Math.abs(v) * 0.4, 0.1), mossMat);
    vine.position.set(v * 1.4, 4.2 - Math.abs(v) * 0.5, 0.65);
    cenoteArch.add(vine);
  }
  const lilyMat = new THREE.MeshStandardMaterial({ color: 0x2fa35a, roughness: 0.7 });
  const lotusMat = new THREE.MeshBasicMaterial({ color: 0xffa8d4 });
  [[-2.5, 1.5], [2.8, -1.2], [1.2, 3.2], [-3.4, -1.8], [3.5, 2.1]].forEach(([lx, lz]) => {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.06, 8), lilyMat);
    pad.position.set(JUNGLE_POND_POS.x + lx, 0.12, JUNGLE_POND_POS.z + lz);
    const flower = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), lotusMat);
    flower.position.set(JUNGLE_POND_POS.x + lx, 0.25, JUNGLE_POND_POS.z + lz);
    scene.add(pad, flower);
  });
  scene.add(cenoteArch);
  registerLight(JUNGLE_POND_POS.x, 4.5, JUNGLE_POND_POS.z - 2, 0x55ffcc, 28, 22);

  // SCARCE DESERT OASIS (Last spring in the arid dunes + tilted palm + desert ribcage nearby)
  const oasisPool = new THREE.Mesh(new THREE.CircleGeometry(3.8, 22), waterMat);
  oasisPool.rotation.x = -Math.PI / 2;
  oasisPool.position.set(DESERT_OASIS_POS.x, 0.09, DESERT_OASIS_POS.z);
  scene.add(oasisPool);
  const palmGroup = new THREE.Group();
  palmGroup.position.set(DESERT_OASIS_POS.x + 3.8, 0, DESERT_OASIS_POS.z - 1.5);
  const pTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.28, 5.2, 6), woodMat);
  pTrunk.position.y = 2.6; pTrunk.rotation.z = 0.18;
  palmGroup.add(pTrunk);
  for (let f = 0; f < 5; f++) {
    const frond = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.08, 2.2), mossMat);
    const ang = (f / 5) * Math.PI * 2;
    frond.position.set(-0.45 + Math.cos(ang) * 1.0, 5.0, Math.sin(ang) * 1.0);
    frond.rotation.y = -ang + Math.PI / 2; frond.rotation.x = 0.28;
    palmGroup.add(frond);
  }
  scene.add(palmGroup);
  colliders.push({ x: DESERT_OASIS_POS.x + 3.8, z: DESERT_OASIS_POS.z - 1.5, r: 0.7 });

  // Bleached desert bones / ribcages emphasizing desert scarcity
  [[58, 2], [75, 28], [46, 16]].forEach(([bx, bz]) => {
    const boneSet = new THREE.Group();
    boneSet.position.set(bx, getGroundY(bx, bz), bz);
    boneSet.rotation.y = Math.random() * 6;
    for (let r = 0; r < 4; r++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.65 - r * 0.08, 0.07, 5, 10, Math.PI), boneMat);
      rib.position.set(0, 0.1, r * 0.42 - 0.6); rib.rotation.z = 0.15;
      boneSet.add(rib);
    }
    scene.add(boneSet);
  });

  const moonReflection = new THREE.Mesh(
    new THREE.PlaneGeometry(6.8, 6.8),
    new THREE.MeshBasicMaterial({ map: createMoonReflectionTexture(), transparent: true, opacity: 0.92, depthWrite: false })
  );
  moonReflection.rotation.x = -Math.PI / 2; moonReflection.position.set(WATERFALL_POOL.x + 4.4, 0.11, WATERFALL_POOL.z + 3.6); scene.add(moonReflection);

  for (let z = -6; z <= 34; z += 4.5) {
    const sx = getStreamX(z), side = z % 9 === 0 ? -1 : 1;
    const bankRock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65, 0), rockMat);
    bankRock.scale.set(1.2, 0.55, 0.9); bankRock.position.set(sx + side * 4.0, 0.05, z); scene.add(bankRock);
  }

  // --- 4. ARCHED BRIDGE & MOONFALL WATERFALL ---
  const bridgeGroup = new THREE.Group();
  const deckSteps = 14;
  for (let i = 0; i < deckSteps; i++) {
    const x0 = BRIDGE_X - BRIDGE_HALF_LEN + (i / deckSteps) * (BRIDGE_HALF_LEN * 2);
    const x1 = BRIDGE_X - BRIDGE_HALF_LEN + ((i + 1) / deckSteps) * (BRIDGE_HALF_LEN * 2);
    const xm = (x0 + x1) * 0.5, ym = (getBridgeY(x0) + getBridgeY(x1)) * 0.5;
    const len = Math.hypot(x1 - x0, getBridgeY(x1) - getBridgeY(x0));
    const tilt = Math.atan2(getBridgeY(x1) - getBridgeY(x0), x1 - x0);
    const plank = new THREE.Mesh(new THREE.BoxGeometry(len + 0.08, 0.28, BRIDGE_HALF_W * 2), woodMat);
    plank.position.set(xm, ym - 0.12, BRIDGE_Z); plank.rotation.z = tilt; plank.castShadow = true; plank.receiveShadow = true;
    bridgeGroup.add(plank);
    if (i % 2 === 0) {
      [-BRIDGE_HALF_W + 0.16, BRIDGE_HALF_W - 0.16].forEach((oz) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.05, 0.32), brickMat);
        post.position.set(xm, ym + 0.45, BRIDGE_Z + oz); bridgeGroup.add(post);
      });
    }
  }
  [-4.6, 4.6].forEach((ox) => {
    [-BRIDGE_HALF_W + 0.2, BRIDGE_HALF_W - 0.2].forEach((oz) => {
      const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.52, 2.5, 6), brickMat);
      pier.position.set(BRIDGE_X + ox, 0.35, BRIDGE_Z + oz); bridgeGroup.add(pier);
    });
  });
  [-BRIDGE_HALF_LEN + 0.6, BRIDGE_HALF_LEN - 0.6].forEach((ox) => {
    const lp = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 2.2, 6), brickMat);
    lp.position.set(BRIDGE_X + ox, 1.1, BRIDGE_Z - BRIDGE_HALF_W + 0.16);
    const fl = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), new THREE.MeshBasicMaterial({ color: 0xffb347 }));
    fl.position.set(BRIDGE_X + ox, 2.35, BRIDGE_Z - BRIDGE_HALF_W + 0.16);
    bridgeGroup.add(lp, fl); animatedFlames.push({ mesh: fl, phase: Math.random() * 10 });
    registerLight(BRIDGE_X + ox, 2.5, BRIDGE_Z - BRIDGE_HALF_W + 0.16, 0xff8833, 22, 18);
  });
  scene.add(bridgeGroup);

  [
    { x: -30.5, y: 6.2, z: -23.5, sx: 5.0, sy: 6.8, sz: 3.8 },
    { x: -18.2, y: 5.5, z: -23.2, sx: 4.2, sy: 5.8, sz: 3.4 },
    { x: -24.0, y: 7.6, z: -24.8, sx: 7.2, sy: 6.2, sz: 3.6 },
    { x: -28.0, y: 3.0, z: -20.8, sx: 3.0, sy: 3.2, sz: 2.5 },
    { x: -20.0, y: 2.8, z: -20.8, sx: 2.8, sy: 3.0, sz: 2.4 },
    { x: -32.8, y: 2.4, z: -18.2, sx: 3.0, sy: 2.5, sz: 2.8 },
    { x: -16.0, y: 2.0, z: -18.0, sx: 2.4, sy: 2.1, sz: 2.2 },
  ].forEach((b) => {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(1.0, 1), rockMat);
    m.position.set(b.x, b.y, b.z); m.scale.set(b.sx, b.sy, b.sz);
    m.rotation.set(Math.random() * 0.4, Math.random() * 3, Math.random() * 0.4);
    m.castShadow = true; scene.add(m);
    if (b.y < 7.0) colliders.push({ x: b.x, z: b.z, r: Math.max(b.sx, b.sz) * 0.68 });
  });

  const wfTex = createWaterfallTexture();
  const wfMat = new THREE.MeshBasicMaterial({ map: wfTex, color: 0xdff5ff, transparent: true, opacity: 0.86, side: THREE.DoubleSide });
  [
    { x: -24.0, y: 6.4, z: -21.8, w: 6.0, h: 12.6, rx: 0.16 },
    { x: -26.4, y: 4.0, z: -20.4, w: 3.0, h: 8.2, rx: 0.22 },
    { x: -21.6, y: 3.8, z: -20.4, w: 3.0, h: 7.8, rx: 0.22 },
  ].forEach((s) => {
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), wfMat);
    sheet.position.set(s.x, s.y, s.z); sheet.rotation.x = -s.rx; scene.add(sheet);
  });
  registerLight(-24, 9.5, -16, 0x99d6ff, 38, 28);

  const wfDropCount = 260;
  const wfDropGeo = new THREE.BufferGeometry();
  const wfDropPos = new Float32Array(wfDropCount * 3);
  for (let i = 0; i < wfDropCount; i++) {
    wfDropPos[i * 3] = -24 + (Math.random() - 0.5) * 9.0;
    wfDropPos[i * 3 + 1] = Math.random() * 12.6;
    wfDropPos[i * 3 + 2] = -20.6 + Math.random() * 4.0;
  }
  wfDropGeo.setAttribute('position', new THREE.BufferAttribute(wfDropPos, 3));
  const wfDrops = new THREE.Points(wfDropGeo, new THREE.PointsMaterial({ color: 0xeef9ff, size: 0.32, transparent: true, opacity: 0.88 }));
  scene.add(wfDrops);

  const mistTex = createMistTexture();
  const wfMistClouds = [];
  for (let i = 0; i < 14; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: mistTex, color: 0xdcf0ff, transparent: true, opacity: 0.4, depthWrite: false }));
    const bx = -24 + (Math.random() - 0.5) * 13, bz = -19.0 + Math.random() * 7.0;
    sp.position.set(bx, 1.0 + Math.random() * 2.5, bz);
    const sc = 4.2 + Math.random() * 4.5; sp.scale.set(sc, sc * 0.72, 1);
    scene.add(sp); wfMistClouds.push({ sp, bx, bz, phase: Math.random() * 10 });
  }

  // --- 5. HALF-BROKEN SNOW SHELTER ---
  const snowCapMat = new THREE.MeshStandardMaterial({ color: 0xd9ebf7, roughness: 0.78 });
  const shelterGroup = new THREE.Group(); shelterGroup.position.set(SHELTER_POS.x, 0.2, SHELTER_POS.z);
  const shBack = new THREE.Mesh(new THREE.BoxGeometry(6.4, 2.8, 0.6), brickMat); shBack.position.set(0, 1.4, -2.5);
  const shLeft = new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.4, 4.8), brickMat); shLeft.position.set(-2.9, 1.2, -0.2);
  const shRightBroken = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.2, 2.6), brickMat); shRightBroken.position.set(2.9, 0.6, -1.2);
  const shRoof = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.3, 5.4), woodMat); shRoof.position.set(-0.9, 3.0, -0.3); shRoof.rotation.z = -0.22;
  const shSnow = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.25, 5.2), snowCapMat); shSnow.position.set(-0.9, 3.25, -0.3); shSnow.rotation.z = -0.22;
  const shFire = new THREE.Mesh(new THREE.OctahedronGeometry(0.35, 0), emberMat); shFire.position.set(0.8, 0.45, 0.4);
  animatedFlames.push({ mesh: shFire, phase: 1.1 });

  const shelterLoot = new THREE.Group(); shelterLoot.position.set(-1.1, 0.6, -0.8);
  const sCrate = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.8, 0.9), woodMat);
  const sBowArc = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.055, 6, 12, Math.PI), new THREE.MeshBasicMaterial({ color: 0xffe07d }));
  sBowArc.position.y = 0.72; sBowArc.rotation.z = Math.PI / 2;
  const sCoinGlow = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), new THREE.MeshBasicMaterial({ color: 0xffc83d }));
  sCoinGlow.position.set(0.45, 0.62, 0.15);
  shelterLoot.add(sCrate, sBowArc, sCoinGlow);
  shelterGroup.add(shBack, shLeft, shRightBroken, shRoof, shSnow, shFire, shelterLoot);
  scene.add(shelterGroup);
  colliders.push({ x: SHELTER_POS.x, z: SHELTER_POS.z - 2.6, r: 2.2 }, { x: SHELTER_POS.x - 3.0, z: SHELTER_POS.z, r: 1.6 });
  registerLight(SHELTER_POS.x + 0.8, 1.5, SHELTER_POS.z + 0.4, 0xff8833, 24, 18);

  // --- 6. CITADEL GATEHOUSE & NORTHERN KEEP ---
  [
    { w: 4.0, h: 9.0, d: 3.2, x: -5.5, y: 4.5, z: -22 }, { w: 4.0, h: 7.8, d: 3.2, x: 5.5, y: 3.9, z: -22 },
    { w: 15.0, h: 2.2, d: 2.8, x: 0, y: 7.2, z: -22 }, { w: 8.0, h: 4.6, d: 2.2, x: -11.5, y: 2.3, z: -22 },
    { w: 8.0, h: 4.6, d: 2.2, x: 11.5, y: 2.3, z: -22 },
  ].forEach((p) => { const m = new THREE.Mesh(new THREE.BoxGeometry(p.w, p.h, p.d), brickMat); m.position.set(p.x, p.y, p.z); m.castShadow = true; scene.add(m); });
  colliders.push({ x: -5.5, z: -22, r: 2.3 }, { x: 5.5, z: -22, r: 2.3 }, { x: -11.5, z: -22, r: 3.6 }, { x: 11.5, z: -22, r: 3.6 });

  [
    { w: 4.4, h: 10.5, d: 3.6, x: -6.5, y: 5.25, z: -76 }, { w: 4.4, h: 9.2, d: 3.6, x: 6.5, y: 4.6, z: -76 },
    { w: 17.0, h: 2.4, d: 3.0, x: 0, y: 8.2, z: -76 },
  ].forEach((p) => { const m = new THREE.Mesh(new THREE.BoxGeometry(p.w, p.h, p.d), brickMat); m.position.set(p.x, p.y, p.z); scene.add(m); });

  [[-3.8, 12], [3.8, 12], [-3.6, -19.2], [3.6, -19.2], [-4.5, -67], [4.5, -67]].forEach(([tx, tz]) => {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.54, 1.35, 6), rockMat); base.position.y = 0.68;
    const fl = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 0), new THREE.MeshBasicMaterial({ color: 0xffb347 })); fl.position.y = 1.72;
    g.add(base, fl); g.position.set(tx, getGroundY(tx, tz), tz); scene.add(g);
    animatedFlames.push({ mesh: fl, phase: Math.random() * 10 });
    registerLight(tx, 2.3, tz, 0xff7722, 24, 19);
  });
  // --- 7. ASHENBROOK VILLAGE (BLACKSMITH, HERBALIST & TAVERN KEEPER + WEST SUB-GATE) ---
  const villageGroup = new THREE.Group();
  scene.add(villageGroup);

  function addWindow(parent, x, y, z, ry = 0) {
    const win = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.9), glowWinMat);
    win.position.set(x, y, z); win.rotation.y = ry; parent.add(win);
  }

  // Forge (Blacksmith)
  const forge = new THREE.Group(); forge.position.set(-13.0, 0, -32);
  const fWalls = new THREE.Mesh(new THREE.BoxGeometry(6.2, 3.6, 5.2), brickMat); fWalls.position.y = 1.8;
  const fRoof = new THREE.Mesh(new THREE.ConeGeometry(5.1, 2.6, 4), slateRoofMat); fRoof.position.y = 4.9; fRoof.rotation.y = Math.PI / 4;
  const fChimney = new THREE.Mesh(new THREE.BoxGeometry(1.2, 5.8, 1.2), brickMat); fChimney.position.set(-2.2, 3.2, -1.6);
  const fCanopy = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.25, 4.2), woodMat); fCanopy.position.set(4.1, 3.0, 0); fCanopy.rotation.z = -0.22;
  const fHearth = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 1.6), rockMat); fHearth.position.set(3.4, 0.55, -1.0);
  const fCoal = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.35, 1.1), emberMat); fCoal.position.set(3.4, 1.15, -1.0);
  const anvil = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.72, 0.52), new THREE.MeshStandardMaterial({ color: 0x2a3038, metalness: 0.75, roughness: 0.4 })); anvil.position.set(4.3, 0.36, 0.9);
  const smithBeacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), new THREE.MeshBasicMaterial({ color: 0xffcb66 })); smithBeacon.position.set(4.6, 3.85, 0.4);
  animatedFlames.push({ mesh: smithBeacon, phase: 0.5 });
  forge.add(fWalls, fRoof, fChimney, fCanopy, fHearth, fCoal, anvil, smithBeacon); addWindow(forge, 3.12, 2.0, 1.4, Math.PI / 2);
  villageGroup.add(forge); colliders.push({ x: -13.0, z: -32, r: 4.1 }); registerLight(-8.5, 2.2, -32.8, 0xff6b22, 28, 22);

  // Two-Story Timber Tavern (Tavern Keeper + Side Quests)
  const tavern = new THREE.Group(); tavern.position.set(13.0, 0, -33);
  const tBase = new THREE.Mesh(new THREE.BoxGeometry(6.4, 3.0, 5.6), brickMat); tBase.position.y = 1.5;
  const tUpper = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.8, 6.4), plasterMat); tUpper.position.y = 4.4;
  const tBeam = new THREE.Mesh(new THREE.BoxGeometry(7.35, 0.28, 6.55), woodMat); tBeam.position.y = 3.05;
  const tRoof = new THREE.Mesh(new THREE.ConeGeometry(6.0, 3.2, 4), warmRoofMat); tRoof.position.y = 7.4; tRoof.rotation.y = Math.PI / 4;
  const tavernBeacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), new THREE.MeshBasicMaterial({ color: 0xff9f55 })); tavernBeacon.position.set(-4.6, 3.6, -0.2);
  animatedFlames.push({ mesh: tavernBeacon, phase: 1.8 });
  tavern.add(tBase, tUpper, tBeam, tRoof, tavernBeacon); addWindow(tavern, -3.62, 4.4, -1.2, -Math.PI / 2); addWindow(tavern, -3.62, 4.4, 1.2, -Math.PI / 2);
  villageGroup.add(tavern); colliders.push({ x: 13.0, z: -33, r: 4.3 }); registerLight(8.5, 3.2, -33, 0xffaa44, 24, 20);

  // Windmill
  const mill = new THREE.Group(); mill.position.set(-14.5, 0, -58.5);
  const mTower = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 3.0, 8.2, 10), plasterMat); mTower.position.y = 4.1;
  const mBase = new THREE.Mesh(new THREE.CylinderGeometry(3.15, 3.3, 2.2, 10), brickMat); mBase.position.y = 1.1;
  const mCap = new THREE.Mesh(new THREE.ConeGeometry(2.6, 2.6, 10), slateRoofMat); mCap.position.y = 9.5;
  const windmillBlades = new THREE.Group(); windmillBlades.position.set(2.35, 7.1, 0);
  const sailMat = new THREE.MeshStandardMaterial({ color: 0xb8b2a2, roughness: 0.9, side: THREE.DoubleSide });
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group(); arm.rotation.x = (i * Math.PI) / 2;
    const spar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 4.4, 0.16), woodMat); spar.position.y = 2.2;
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 3.4), sailMat); cloth.rotation.y = Math.PI / 2; cloth.position.set(0.08, 2.5, 0.45);
    arm.add(spar, cloth); windmillBlades.add(arm);
  }
  mill.add(mTower, mBase, mCap, windmillBlades); villageGroup.add(mill); colliders.push({ x: -14.5, z: -58.5, r: 3.5 });

  // Herbalist's Mossy Cottage (Elixirs & Charms Vendor)
  const herb = new THREE.Group(); herb.position.set(13.5, 0, -45);
  const hBody = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, 3.2, 8), rockMat); hBody.position.y = 1.6;
  const hRoof = new THREE.Mesh(new THREE.ConeGeometry(4.1, 2.9, 8), mossMat); hRoof.position.y = 4.55;
  const herbBeacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), new THREE.MeshBasicMaterial({ color: 0x66ffbb })); herbBeacon.position.set(-5.0, 3.5, 0.6);
  animatedFlames.push({ mesh: herbBeacon, phase: 3.1 });
  herb.add(hBody, hRoof, herbBeacon); addWindow(herb, -3.22, 1.7, -0.5, -Math.PI / 2);
  villageGroup.add(herb); colliders.push({ x: 13.5, z: -45, r: 3.7 });

  const chapel = new THREE.Group(); chapel.position.set(-12.5, 0, -68);
  const cNave = new THREE.Mesh(new THREE.BoxGeometry(5.8, 4.2, 4.4), brickMat); cNave.position.y = 2.1;
  const cRoof = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 3.9, 5.9, 3), slateRoofMat); cRoof.rotation.z = Math.PI / 2; cRoof.rotation.x = Math.PI / 6; cRoof.position.y = 5.2;
  const cTower = new THREE.Mesh(new THREE.BoxGeometry(2.0, 7.6, 2.0), brickMat); cTower.position.set(2.2, 3.8, 0);
  const cSpire = new THREE.Mesh(new THREE.ConeGeometry(1.5, 2.8, 4), slateRoofMat); cSpire.position.set(2.2, 9.0, 0); cSpire.rotation.y = Math.PI / 4;
  chapel.add(cNave, cRoof, cTower, cSpire); addWindow(chapel, 3.22, 2.4, 0, Math.PI / 2);
  villageGroup.add(chapel); colliders.push({ x: -12.5, z: -68, r: 3.9 });

  const watch = new THREE.Group(); watch.position.set(12.5, 0, -56);
  const wMain = new THREE.Mesh(new THREE.BoxGeometry(5.6, 3.4, 4.4), plasterMat); wMain.position.y = 1.7;
  const wRoof1 = new THREE.Mesh(new THREE.ConeGeometry(4.4, 2.5, 4), warmRoofMat); wRoof1.position.y = 4.65; wRoof1.rotation.y = Math.PI / 4;
  watch.add(wMain, wRoof1); addWindow(watch, -2.82, 1.8, -0.6, -Math.PI / 2);
  villageGroup.add(watch); colliders.push({ x: 12.5, z: -56, r: 3.8 });

  const bakery = new THREE.Group(); bakery.position.set(16.5, 0, -39.5);
  const bkBody = new THREE.Mesh(new THREE.BoxGeometry(4.8, 2.8, 4.2), plasterMat); bkBody.position.y = 1.4;
  const bkRoof = new THREE.Mesh(new THREE.ConeGeometry(4.0, 2.4, 4), thatchMat); bkRoof.position.y = 4.0; bkRoof.rotation.y = Math.PI / 4;
  const bkOven = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 4.6, 6), brickMat); bkOven.position.set(1.6, 2.3, -1.2);
  bakery.add(bkBody, bkRoof, bkOven); addWindow(bakery, -2.42, 1.4, 0, -Math.PI / 2);
  villageGroup.add(bakery); colliders.push({ x: 16.5, z: -39.5, r: 3.1 });

  // WIDE-OPEN WESTERN VILLAGE SUB-GATE
  const westGate = new THREE.Group(); westGate.position.copy(WEST_GATE_POS);
  const wgPillarN = new THREE.Mesh(new THREE.BoxGeometry(1.7, 5.2, 1.7), brickMat); wgPillarN.position.set(0, 2.6, -3.8);
  const wgPillarS = wgPillarN.clone(); wgPillarS.position.z = 3.8;
  const wgBeam = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 9.6), woodMat); wgBeam.position.set(0, 5.2, 0);
  const wgRoof = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.55, 10.2), slateRoofMat); wgRoof.position.set(0, 5.95, 0);
  const wgLanternN = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), glowWinMat); wgLanternN.position.set(-0.7, 4.3, -2.3);
  const wgLanternS = wgLanternN.clone(); wgLanternS.position.z = 2.3;
  westGate.add(wgPillarN, wgPillarS, wgBeam, wgRoof, wgLanternN, wgLanternS);
  villageGroup.add(westGate);
  colliders.push({ x: WEST_GATE_POS.x, z: WEST_GATE_POS.z - 3.8, r: 1.3 }, { x: WEST_GATE_POS.x, z: WEST_GATE_POS.z + 3.8, r: 1.3 });
  registerLight(WEST_GATE_POS.x, 4.2, WEST_GATE_POS.z, 0xffaa44, 24, 18);

  [[-15.2, 6.2, -33.6], [18.1, 4.8, -40.7]].forEach(([sx, sy, sz]) => {
    for (let k = 0; k < 3; k++) {
      const sp = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), new THREE.MeshBasicMaterial({ color: 0x9aaab8, transparent: true, opacity: 0.35 }));
      sp.position.set(sx, sy + k * 1.4, sz); villageGroup.add(sp);
      smokePuffs.push({ mesh: sp, bx: sx, by: sy, bz: sz, phase: k * 2.1 });
    }
  });

  [[-7.2, -29], [7.2, -29], [-7.6, -49], [7.6, -49]].forEach(([lx, lz], idx) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 3.2, 6), brickMat); post.position.set(lx, 1.6, lz);
    const bulb = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), glowWinMat); bulb.position.set(lx, 3.3, lz);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 1.35), new THREE.MeshStandardMaterial({ color: idx % 2 === 0 ? 0x8f2432 : 0x26546e, side: THREE.DoubleSide }));
    cloth.position.set(lx + (lx < 0 ? 0.35 : -0.35), 2.35, lz);
    villageGroup.add(post, bulb, cloth); banners.push({ mesh: cloth, phase: idx * 1.4 });
  });

  const villagers = [];
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd1b399, roughness: 0.85 });
  function createVillager(x, z, tunicHex, job, extra = {}) {
    const g = new THREE.Group();
    const tunicMat = new THREE.MeshStandardMaterial({ color: tunicHex, roughness: 0.85 });
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.68, 0.22), new THREE.MeshStandardMaterial({ color: 0x2b2926 })); legL.position.set(-0.15, 0.34, 0);
    const legR = legL.clone(); legR.position.x = 0.15;
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.78, 0.36), tunicMat); torso.position.y = 1.05;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.38), skinMat); head.position.y = 1.66;
    const armR = new THREE.Group(); armR.position.set(0.38, 1.32, 0);
    const armMesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.62, 0.18), tunicMat); armMesh.position.y = -0.26; armR.add(armMesh);
    if (job === 'smith') {
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.55, 0.08), woodMat); handle.position.set(0, -0.52, 0.22); handle.rotation.x = Math.PI / 2;
      const hammerHead = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.18), new THREE.MeshStandardMaterial({ color: 0x3b424d })); hammerHead.position.set(0, -0.52, 0.48);
      armR.add(handle, hammerHead);
    } else if (job === 'herbalist') {
      const vial = new THREE.Mesh(new THREE.OctahedronGeometry(0.15, 0), new THREE.MeshBasicMaterial({ color: 0x66ffbb }));
      vial.position.set(0, -0.56, 0.16); armR.add(vial);
    } else if (job === 'patrol') {
      const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), glowWinMat); lantern.position.set(0, -0.56, 0.18); armR.add(lantern);
    }
    g.add(legL, legR, torso, head, armR); g.position.set(x, 0, z); villageGroup.add(g);
    villagers.push({ g, legL, legR, armR, job, homeX: x, homeZ: z, phase: Math.random() * 10, ...extra });
  }
  createVillager(BLACKSMITH_POS.x, BLACKSMITH_POS.z, 0x6b2c24, 'smith', { facing: -Math.PI / 2 });
  createVillager(HERBALIST_POS.x, HERBALIST_POS.z, 0x2a6646, 'herbalist', { facing: -Math.PI / 2 });
  createVillager(TAVERN_KEEPER_POS.x, TAVERN_KEEPER_POS.z, 0x80502c, 'merchant', { facing: -Math.PI / 2 });
  createVillager(-9.4, -52.2, 0x3a5236, 'merchant', { facing: 0.6 });
  createVillager(0, -27.5, 0x2d3a4a, 'patrol', { ax: -5.5, az: -27.5, bx: 5.5, bz: -27.5 });
  createVillager(-6.2, -38.0, 0x493d5c, 'carrier', { ax: -6.2, az: -37.0, bx: -6.2, bz: -46.0 });

  // =========================================================
  // 8. LANDMARKS & BIOME ATMOSPHERE DETAILS
  // =========================================================
  // NE BIOME: ASHEN CALDERA CRUCIBLE (Spacious Final Boss Arena + North-Rim Magma Geyser)
const calderaGroup = new THREE.Group(); calderaGroup.position.set(CALDERA_POS.x, 0.15, CALDERA_POS.z);
const crucibleFloor = new THREE.Mesh(
  new THREE.CircleGeometry(15.2, 32),
  new THREE.MeshStandardMaterial({ map: createAsciiRockTexture(), color: 0x261c20, roughness: 0.92 })
);
crucibleFloor.rotation.x = -Math.PI / 2; crucibleFloor.position.y = 0.05; crucibleFloor.receiveShadow = true;
const crucibleRing = new THREE.Mesh(new THREE.RingGeometry(14.9, 16.4, 36), lavaMat);
crucibleRing.rotation.x = -Math.PI / 2; crucibleRing.position.y = 0.07;

// Roaring Magma Geyser sits dramatically at the north rim behind the Final Boss
const lavaPool = new THREE.Mesh(new THREE.CircleGeometry(4.8, 24), lavaMat);
lavaPool.rotation.x = -Math.PI / 2; lavaPool.position.set(0, 0.09, -15.4);
const geyserColumn = new THREE.Mesh(
  new THREE.CylinderGeometry(1.0, 2.0, 12.5, 10, 1, true),
  new THREE.MeshBasicMaterial({ color: 0xff7722, transparent: true, opacity: 0.76, side: THREE.DoubleSide })
);
geyserColumn.position.set(0, 6.2, -15.4);
calderaGroup.add(crucibleFloor, crucibleRing, lavaPool, geyserColumn);

// Outer basalt spires framing the arena (leaving a wide southern entry gap)
for (let i = 0; i < 10; i++) {
  const ang = (i / 10) * Math.PI * 2;
  if (Math.sin(ang) > 0.68 && Math.abs(Math.cos(ang)) < 0.55) continue;
  const sx = Math.cos(ang) * 17.6, sz = Math.sin(ang) * 17.6;
  const sp = new THREE.Mesh(new THREE.ConeGeometry(1.45, 5.2 + (i % 3) * 2.0, 5), basaltMat);
  sp.position.set(sx, 2.5, sz); sp.rotation.z = Math.cos(ang) * -0.2;
  calderaGroup.add(sp);
  colliders.push({ x: CALDERA_POS.x + sx, z: CALDERA_POS.z + sz, r: 1.45 });
}
scene.add(calderaGroup);
colliders.push({ x: CALDERA_POS.x, z: CALDERA_POS.z - 15.4, r: 4.5 });
registerLight(CALDERA_POS.x, 7.0, CALDERA_POS.z - 12, 0xff5511, 40, 34);

  // Glowing Lava Fissure Veins scattered across the Volcanic Caldera
  [[48, -46, 0.5], [56, -70, -0.4], [76, -48, 0.9], [72, -68, 0.2], [44, -60, -0.8]].forEach(([fx, fz, rot]) => {
    const fissure = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 0.55), lavaMat);
    fissure.rotation.x = -Math.PI / 2; fissure.rotation.z = rot;
    fissure.position.set(fx, getGroundY(fx, fz) + 0.09, fz);
    scene.add(fissure);
  });

  const lavaSparkCount = 140;
  const lavaSparkGeo = new THREE.BufferGeometry();
  const lavaSparkPos = new Float32Array(lavaSparkCount * 3);
  for (let i = 0; i < lavaSparkCount; i++) {
    lavaSparkPos[i * 3] = CALDERA_POS.x + (Math.random() - 0.5) * 34;
    lavaSparkPos[i * 3 + 1] = Math.random() * 14;
    lavaSparkPos[i * 3 + 2] = CALDERA_POS.z + (Math.random() - 0.5) * 34;
  }
  lavaSparkGeo.setAttribute('position', new THREE.BufferAttribute(lavaSparkPos, 3));
  const lavaSparks = new THREE.Points(lavaSparkGeo, new THREE.PointsMaterial({ color: 0xff9933, size: 0.34, transparent: true, opacity: 0.9 }));
  scene.add(lavaSparks);

  // SW BIOME: MISTY FENLANDS (FIXED — All Bog Pools placed strictly WEST of the river + Rising Stinky Gas Bubbles!)
  const bogMat = new THREE.MeshBasicMaterial({ color: 0x26633d, transparent: true, opacity: 0.85 });
  const swampWisps = [];
  const bubbleMat = new THREE.MeshBasicMaterial({ color: 0x8cff70, transparent: true, opacity: 0.68 });
  [[-54, 42, 4.4], [-64, 54, 4.8], [-58, 68, 4.5], [-72, 46, 3.8]].forEach(([bx, bz, br]) => {
    if (getWaterDistance(bx, bz) < br + 2.0) return; // Bulletproof guard against ever touching the river!
    const bog = new THREE.Mesh(new THREE.CircleGeometry(br, 20), bogMat);
    bog.rotation.x = -Math.PI / 2; bog.position.set(bx, getGroundY(bx, bz) + 0.08, bz); scene.add(bog);
    const wisp = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), new THREE.MeshBasicMaterial({ color: 0x77ffbb }));
    wisp.position.set(bx, 1.5, bz); scene.add(wisp);
    swampWisps.push({ mesh: wisp, bx, bz, phase: Math.random() * 10 });

    // Rising sulfuric stink gas bubbles from each bog pool
    for (let k = 0; k < 3; k++) {
      const bub = new THREE.Mesh(new THREE.SphereGeometry(0.24, 6, 6), bubbleMat);
      bub.position.set(bx + (Math.random() - 0.5) * br, 0.2, bz + (Math.random() - 0.5) * br);
      scene.add(bub);
      swampBubbles.push({ mesh: bub, bx: bub.position.x, bz: bub.position.z, phase: k * 1.1 + Math.random() * 3 });
    }
  });
  registerLight(SWAMP_CENTER.x, 3.5, SWAMP_CENTER.z, 0x55ffaa, 22, 22);

  for (let i = 0; i < 10; i++) {
    const px = -50 - i * 2.0, pz = 42 + i * 2.1;
    const board = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 1.4), woodMat);
    board.position.set(px, getGroundY(px, pz) + 0.16, pz); board.rotation.y = 0.72 + Math.sin(i) * 0.08;
    scene.add(board);
  }
  for (let i = 0; i < 12; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: mistTex, color: 0x72c468, transparent: true, opacity: 0.26, depthWrite: false }));
    sp.position.set(-60 + (Math.random() - 0.5) * 32, 1.3, 54 + (Math.random() - 0.5) * 32);
    sp.scale.set(9.5, 4.6, 1); scene.add(sp);
  }

  // SUNKEN SAND TEMPLE & INNER ARENA
  const temple = new THREE.Group(); temple.position.set(DESERT_TEMPLE_POS.x, 0.2, DESERT_TEMPLE_POS.z);
  [{ w: 14, h: 1.5, d: 14, y: 0.75 }, { w: 10.6, h: 1.6, d: 10.6, y: 2.3 }, { w: 7.4, h: 1.7, d: 7.4, y: 3.95 }, { w: 4.4, h: 2.2, d: 4.4, y: 5.9 }].forEach((tier) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(tier.w, tier.h, tier.d), sandstoneMat); m.position.y = tier.y; m.castShadow = true; temple.add(m);
  });
  const doorFrameL = new THREE.Mesh(new THREE.BoxGeometry(1.4, 3.8, 1.2), sandstoneMat); doorFrameL.position.set(-7.4, 1.9, -2.0);
  const doorFrameR = doorFrameL.clone(); doorFrameR.position.z = 2.0;
  const doorLint = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 5.4), sandstoneMat); doorLint.position.set(-7.4, 4.1, 0);
  const doorPortal = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.4), new THREE.MeshBasicMaterial({ color: 0xffaa33, transparent: true, opacity: 0.65, side: THREE.DoubleSide }));
  doorPortal.rotation.y = Math.PI / 2; doorPortal.position.set(-7.4, 1.8, 0);
  const sunFlame = new THREE.Mesh(new THREE.OctahedronGeometry(0.7, 0), emberMat); sunFlame.position.set(0, 7.8, 0);
  temple.add(doorFrameL, doorFrameR, doorLint, doorPortal, sunFlame); animatedFlames.push({ mesh: sunFlame, phase: 2.2 });
  registerLight(DESERT_TEMPLE_POS.x - 8, 3.0, DESERT_TEMPLE_POS.z, 0xff8c2b, 32, 26);
  [[-12.5, -5.5, 6.2], [-12.5, 5.5, 6.2], [-17.5, -5.5, 3.6], [-17.5, 5.5, 4.4]].forEach(([ox, oz, oh]) => {
    const ob = new THREE.Mesh(new THREE.BoxGeometry(1.3, oh, 1.3), sandstoneMat); ob.position.set(ox, oh / 2, oz); temple.add(ob);
    colliders.push({ x: DESERT_TEMPLE_POS.x + ox, z: DESERT_TEMPLE_POS.z + oz, r: 1.0 });
  });
  scene.add(temple); colliders.push({ x: DESERT_TEMPLE_POS.x, z: DESERT_TEMPLE_POS.z, r: 7.2 });

  const arena = new THREE.Group(); arena.position.copy(TEMPLE_ARENA_CENTER);
  const arenaFloor = new THREE.Mesh(new THREE.PlaneGeometry(TEMPLE_ARENA_HALF * 2 + 4, TEMPLE_ARENA_HALF * 2 + 4), new THREE.MeshStandardMaterial({ map: createSandstoneTexture(), color: 0x99794c, roughness: 0.9 }));
  arenaFloor.rotation.x = -Math.PI / 2; arenaFloor.receiveShadow = true;
  const sunMosaic = new THREE.Mesh(new THREE.RingGeometry(4.5, 6.2, 24), new THREE.MeshBasicMaterial({ color: 0xd98a2b, side: THREE.DoubleSide }));
  sunMosaic.rotation.x = -Math.PI / 2; sunMosaic.position.y = 0.04;
  arena.add(arenaFloor, sunMosaic);
  const wallH = 10, wallLen = TEMPLE_ARENA_HALF * 2 + 4;
  [[0, -TEMPLE_ARENA_HALF - 1.5, wallLen, 2.2], [0, TEMPLE_ARENA_HALF + 1.5, wallLen, 2.2], [-TEMPLE_ARENA_HALF - 1.5, 0, 2.2, wallLen], [TEMPLE_ARENA_HALF + 1.5, 0, 2.2, wallLen]].forEach(([wx, wz, ww, wd]) => {
    const w = new THREE.Mesh(new THREE.BoxGeometry(ww, wallH, wd), sandstoneMat); w.position.set(wx, wallH / 2, wz); arena.add(w);
  });
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + Math.PI / 8, px = Math.cos(ang) * 14.5, pz = Math.sin(ang) * 14.5;
    const col = new THREE.Mesh(new THREE.BoxGeometry(1.5, 8.5, 1.5), sandstoneMat); col.position.set(px, 4.25, pz);
    const fl = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), emberMat); fl.position.set(px * 0.86, 2.6, pz * 0.86);
    arena.add(col, fl); animatedFlames.push({ mesh: fl, phase: i });
    if (i % 2 === 0) registerLight(TEMPLE_ARENA_CENTER.x + px * 0.8, 3.8, TEMPLE_ARENA_CENTER.z + pz * 0.8, 0xff9433, 30, 28);
  }
  scene.add(arena);

  // SHIVERPEAK FROST SANCTUM & SNOW DETAILS
  const sanctum = new THREE.Group(); sanctum.position.set(SNOW_MONUMENT_POS.x, 0.2, SNOW_MONUMENT_POS.z);
  const frostStoneMat = new THREE.MeshStandardMaterial({ color: 0x5c6e7d, roughness: 0.88, flatShading: true });
  const dais = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 8.0, 0.65, 12), frostStoneMat); dais.position.y = 0.32;
  const altar = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.5, 1.2, 6), frostStoneMat); altar.position.y = 1.1;
  const iceShard = new THREE.Mesh(new THREE.OctahedronGeometry(0.85, 0), frostRuneMat); iceShard.position.y = 2.9;
  sanctum.add(dais, altar, iceShard); colliders.push({ x: SNOW_MONUMENT_POS.x, z: SNOW_MONUMENT_POS.z, r: 1.55 }); animatedFlames.push({ mesh: iceShard, phase: 5.5 });
  registerLight(SNOW_MONUMENT_POS.x, 3.6, SNOW_MONUMENT_POS.z, 0x77ddff, 30, 26);
  for (let i = 0; i < 7; i++) {
    const ang = (i / 7) * Math.PI * 2, rx = Math.cos(ang) * 9.0, rz = Math.sin(ang) * 9.0, h = 4.2 + (i % 3) * 1.4;
    const mono = new THREE.Group(); mono.position.set(rx, 0, rz); mono.rotation.y = -ang;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(1.3, h, 0.75), frostStoneMat); slab.position.y = h / 2;
    const runeStrip = new THREE.Mesh(new THREE.BoxGeometry(0.18, h * 0.55, 0.8), frostRuneMat); runeStrip.position.y = h * 0.52;
    const snowTop = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.32, 0.8), snowCapMat); snowTop.position.y = h + 0.1;
    mono.add(slab, runeStrip, snowTop); sanctum.add(mono);
    colliders.push({ x: SNOW_MONUMENT_POS.x + rx, z: SNOW_MONUMENT_POS.z + rz, r: 1.0 });
  }
  scene.add(sanctum);

  const snowDriftMat = new THREE.MeshStandardMaterial({ color: 0xcbe0ed, roughness: 0.85, flatShading: true });
  const frozenPond = new THREE.Mesh(new THREE.CircleGeometry(5.5, 20), new THREE.MeshStandardMaterial({ color: 0x7cb8d9, roughness: 0.14, metalness: 0.45 }));
  frozenPond.rotation.x = -Math.PI / 2; frozenPond.position.set(-76, 0.18, -50); scene.add(frozenPond);
  SNOW_DRIFTS.forEach(([dx, dz]) => {
    const drift = new THREE.Mesh(new THREE.SphereGeometry(2.6, 8, 6), snowDriftMat);
    drift.scale.set(1.5, 0.14, 1.05);
    drift.position.set(dx, getGroundY(dx, dz) - 0.04, dz);
    scene.add(drift);
  });
  
  [[-75, -68], [-62, -57], [-43, -48], [-32, -48]].forEach(([cx, cz]) => {
    const cairn = new THREE.Group();
    const base = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65, 0), frostStoneMat); base.position.y = 0.45;
    const mid = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 0), frostStoneMat); mid.position.y = 1.15;
    const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), frostRuneMat); cap.position.y = 1.75;
    cairn.add(base, mid, cap); cairn.position.set(cx, getGroundY(cx, cz), cz); scene.add(cairn);
  });

  // OVERGROWN JUNGLE RUINS
  const jRuins = new THREE.Group(); jRuins.position.set(JUNGLE_RUINS_POS.x, 0.1, JUNGLE_RUINS_POS.z);
  const mossyStone = new THREE.MeshStandardMaterial({ map: createBrickTexture(), color: 0x3b5942, roughness: 0.92 });
  const jBase1 = new THREE.Mesh(new THREE.BoxGeometry(10.5, 1.0, 10.5), mossyStone); jBase1.position.y = 0.5;
  const jBase2 = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.1, 6.8), mossyStone); jBase2.position.y = 1.55;
  const jIdol = new THREE.Mesh(new THREE.BoxGeometry(2.4, 5.2, 2.0), mossyStone); jIdol.position.y = 4.6;
  const jEyeL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 0.15), jungleGlowMat); jEyeL.position.set(-0.55, 5.6, 1.02);
  const jEyeR = jEyeL.clone(); jEyeR.position.x = 0.55;
  const jCrown = new THREE.Mesh(new THREE.ConeGeometry(1.9, 1.5, 4), mossMat); jCrown.position.y = 7.9; jCrown.rotation.y = Math.PI / 4;
  [[-7.5, 4.5], [7.5, 4.5], [-7.5, -5.5], [7.5, -5.5]].forEach(([px, pz]) => {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.85, 5.5, 7), mossyStone); col.position.set(px, 2.75, pz);
    const vine = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.14, 5, 10), mossMat); vine.rotation.x = Math.PI / 2; vine.position.set(px, 3.6, pz);
    jRuins.add(col, vine); colliders.push({ x: JUNGLE_RUINS_POS.x + px, z: JUNGLE_RUINS_POS.z + pz, r: 0.9 });
  });
  jRuins.add(jBase1, jBase2, jIdol, jEyeL, jEyeR, jCrown); scene.add(jRuins);
  colliders.push({ x: JUNGLE_RUINS_POS.x, z: JUNGLE_RUINS_POS.z, r: 4.5 });
  registerLight(JUNGLE_RUINS_POS.x, 5.5, JUNGLE_RUINS_POS.z + 2.5, 0x44ff99, 26, 24);

  // 5 POST-GAME ASHEN RELIC SHRINES
  const relics = RELIC_SPOTS.map((r) => {
    const g = new THREE.Group();
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.0, 0.8, 6), brickMat); ped.position.y = 0.4;
    const crys = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), new THREE.MeshBasicMaterial({ color: r.hex })); crys.position.y = 1.9;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.06, 6, 18), new THREE.MeshBasicMaterial({ color: r.hex }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 1.9;
    g.add(ped, crys, ring);
    g.position.set(r.pos.x, getGroundY(r.pos.x, r.pos.z), r.pos.z);
    g.visible = false; scene.add(g);
    return { ...r, group: g, crys, ring, collected: false };
  });

 // --- 9. BIOME PROPS (SCARCE DESERT, VINE-DRAPED JUNGLE, BASALT CALDERA, SWAMP, SNOW) ---
 const trunkDark = new THREE.MeshStandardMaterial({ color: 0x291d14, roughness: 0.95 });
 const pineMats = [0x11291a, 0x163621, 0x1d452a].map((h) => new THREE.MeshStandardMaterial({ color: h, roughness: 0.9, flatShading: true }));
 const snowPineMats = [0x2a444d, 0x6b8b9c, 0xc7dce8].map((h) => new THREE.MeshStandardMaterial({ color: h, roughness: 0.85, flatShading: true }));
 const jungleCanopyMats = [0x124727, 0x1a5e34, 0x22703d].map((h) => new THREE.MeshStandardMaterial({ color: h, roughness: 0.85, flatShading: true }));
 const swampWoodMat = new THREE.MeshStandardMaterial({ color: 0x302b24, roughness: 0.95 });
 const cactusMat = new THREE.MeshStandardMaterial({ color: 0x355c37, roughness: 0.88 });
 const desertRockMat = new THREE.MeshStandardMaterial({ color: 0x7a593a, roughness: 0.92, flatShading: true });
 const iceRockMat = new THREE.MeshStandardMaterial({ color: 0x9fc2d9, roughness: 0.45, metalness: 0.15, flatShading: true });
 const glowShroomMat = new THREE.MeshBasicMaterial({ color: 0x3de8a5 });
 const jungleFlowerMat = new THREE.MeshBasicMaterial({ color: 0xff77aa });

 function makePine(scale, frosty) {
   const t = new THREE.Group();
   const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 2.4, 6), trunkDark); tr.position.y = 1.2; t.add(tr);
   const mats = frosty ? snowPineMats : pineMats;
   for (let i = 0; i < 4; i++) {
     const cone = new THREE.Mesh(new THREE.ConeGeometry(1.45 - i * 0.26, 2.3 - i * 0.15, 7), mats[i % mats.length]);
     cone.position.y = 2.3 + i * 1.35; t.add(cone);
   }
   t.scale.set(scale * 0.9, scale * 1.2, scale * 0.9); return t;
 }

 function makeJungleGiant(scale) {
   const t = new THREE.Group();
   const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.5, 5.8, 6), trunkDark); tr.position.y = 2.9; t.add(tr);
   for (let i = 0; i < 3; i++) {
     const cap = new THREE.Mesh(new THREE.DodecahedronGeometry(2.1 - i * 0.32, 1), jungleCanopyMats[i % 3]);
     cap.scale.set(1.4, 0.48, 1.4); cap.position.set((Math.random() - 0.5) * 0.8, 5.5 + i * 1.05, (Math.random() - 0.5) * 0.8); t.add(cap);
   }
   for (let v = 0; v < 4; v++) {
     const ang = (v / 4) * Math.PI * 2 + Math.random() * 0.5;
     const vine = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.8 + Math.random() * 1.4, 0.09), mossMat);
     vine.position.set(Math.cos(ang) * 1.65, 3.8, Math.sin(ang) * 1.65); t.add(vine);
   }
   const fern = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.45, 5), mossMat); fern.position.set(0.85, 0.22, 0.4); t.add(fern);
   if (Math.random() < 0.55) {
     const shroom = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.28, 6), Math.random() < 0.5 ? glowShroomMat : jungleFlowerMat);
     shroom.position.set(-0.7, 0.25, 0.6); t.add(shroom);
   }
   t.scale.setScalar(scale); return t;
 }

 function makeSwampTree(scale) {
   const t = new THREE.Group();
   const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.58, 4.0, 6), swampWoodMat); tr.position.y = 2.0; tr.rotation.z = (Math.random() - 0.5) * 0.22; t.add(tr);
   const br1 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 2.3, 5), swampWoodMat); br1.position.set(0.7, 3.3, 0.2); br1.rotation.z = -0.9;
   const mossDrape = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 0.14), mossMat); mossDrape.position.set(1.25, 2.4, 0.2);
   const shroom = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.22, 6), glowShroomMat); shroom.position.set(0.55, 0.22, 0.45);
   t.add(br1, mossDrape, shroom); t.scale.setScalar(scale); return t;
 }

 function makeCactus(scale) {
   const c = new THREE.Group();
   const main = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 2.8, 6), cactusMat); main.position.y = 1.4;
   const arm1 = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 1.1, 6), cactusMat); arm1.position.set(0.45, 1.65, 0); arm1.rotation.z = -0.45;
   c.add(main, arm1); c.scale.setScalar(scale); return c;
 }

 const placedSnowProps = [];
 let desertPlantCount = 0;
 for (let i = 0; i < 215; i++) {
   const px = (Math.random() - 0.5) * 196, pz = (Math.random() - 0.5) * 192;
   if (getWaterDistance(px, pz) < 3.4) continue;
   if (Math.abs(px) < 22 && pz < -18 && pz > -78) continue;
   if (Math.abs(pz - WEST_GATE_POS.z) < 6.5 && px < -14 && px > -42) continue;
   if (Math.abs(px) < 7.5 && pz > -24 && pz < 28) continue;
   if (Math.abs(pz - BRIDGE_Z) < 6 && px < 2 && px > BRIDGE_X - 11) continue;
   if (Math.hypot(px - WATERFALL_POOL.x, pz - WATERFALL_POOL.z) < 15.5) continue;
   if (Math.hypot(px - DESERT_TEMPLE_POS.x, pz - DESERT_TEMPLE_POS.z) < 21) continue;
   if (Math.hypot(px - DESERT_OASIS_POS.x, pz - DESERT_OASIS_POS.z) < 8) continue;
   if (Math.hypot(px - SNOW_MONUMENT_POS.x, pz - SNOW_MONUMENT_POS.z) < 18) continue;
   if (Math.hypot(px - SHELTER_POS.x, pz - SHELTER_POS.z) < 12) continue;
   if (Math.hypot(px - SNOW_SPAWN.x, pz - SNOW_SPAWN.z) < 9) continue;
   if (Math.hypot(px - JUNGLE_RUINS_POS.x, pz - JUNGLE_RUINS_POS.z) < 14) continue;
   if (Math.hypot(px - CALDERA_POS.x, pz - CALDERA_POS.z) < 22) continue;

   const b = getBiomeWeights(px, pz), py = getGroundY(px, pz);
   let obj = null, colR = 1.0;

   if (b.caldera > 0.4) {
     const sc = 1.0 + Math.random() * 1.4;
     obj = new THREE.Group();
     const spire = new THREE.Mesh(new THREE.ConeGeometry(0.95 * sc, 2.8 * sc, 5), basaltMat); spire.position.y = 1.4 * sc;
     obj.add(spire);
     if (Math.random() < 0.5) {
       const crack = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 1.4 * sc), emberMat); crack.position.y = 0.08; obj.add(crack);
     }
     colR = sc * 0.9;
   } else if (b.desert > 0.45) {
     if (desertPlantCount < 7 && Math.random() < 0.32) {
       desertPlantCount++;
       obj = makeCactus(0.8 + Math.random() * 0.55); colR = 0.6;
     } else if (Math.random() < 0.55) {
       const sc = 1.2 + Math.random() * 1.5;
       obj = new THREE.Mesh(new THREE.DodecahedronGeometry(1.0, 0), desertRockMat);
       obj.scale.set(sc * 1.45, sc * 0.8, sc); obj.position.y = sc * 0.35; colR = sc * 1.05;
     }
   } else if (b.steppe > 0.45) {
     const sc = 0.9 + Math.random() * 1.1;
     obj = Math.random() < 0.35 ? makeSwampTree(0.7) : new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), desertRockMat);
     if (obj.isMesh) { obj.scale.set(sc * 1.2, sc * 0.6, sc); obj.position.y = sc * 0.3; }
     colR = 0.9;
   } else if (b.ice > 0.4 || b.frost > 0.45) {
     if (placedSnowProps.length > 18 || placedSnowProps.some((p) => Math.hypot(p.x - px, p.z - pz) < 11.5)) continue;
     placedSnowProps.push({ x: px, z: pz });
     if (Math.random() < 0.58) obj = makePine(0.9 + Math.random() * 0.48, true);
     else {
       const sc = 1.0 + Math.random() * 1.2;
       obj = new THREE.Mesh(new THREE.OctahedronGeometry(1.0, 0), iceRockMat);
       obj.scale.set(sc, sc * 1.4, sc); obj.position.y = sc * 0.6;
     }
   } else if (b.swamp > 0.42) {
     obj = makeSwampTree(0.9 + Math.random() * 0.6);
   } else if (b.jungle > 0.36) {
     obj = makeJungleGiant(0.95 + Math.random() * 0.5); colR = 1.25;
   } else {
     if (Math.random() < 0.78) obj = makePine(0.95 + Math.random() * 0.65, false);
     else {
       const sc = 0.8 + Math.random() * 1.0;
       obj = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 1), rockMat);
       obj.scale.set(sc * 1.2, sc * 0.65, sc); obj.position.y = sc * 0.35; colR = sc * 0.85;
     }
   }
   if (obj) { obj.position.x = px; obj.position.z = pz; obj.position.y += py; obj.rotation.y = Math.random() * Math.PI * 2; scene.add(obj); colliders.push({ x: px, z: pz, r: colR }); }
 }

 // --- 10. 7,500 GPU WIND-PHYSICS GRASS BLADES ---
 const grassUniforms = { uTime: { value: 0 }, uWindDir: { value: new THREE.Vector2(0.85, 0.52).normalize() }, uWindStr: { value: 1.0 }, uPlayerPos: { value: new THREE.Vector3(0, 0, 12) } };
 const grassCount = 7500;
 const bladeGeo = new THREE.ConeGeometry(0.075, 0.76, 3); bladeGeo.translate(0, 0.38, 0);
 const bladeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
 bladeMat.onBeforeCompile = (shader) => {
   shader.uniforms.uTime = grassUniforms.uTime; shader.uniforms.uWindDir = grassUniforms.uWindDir;
   shader.uniforms.uWindStr = grassUniforms.uWindStr; shader.uniforms.uPlayerPos = grassUniforms.uPlayerPos;
   shader.vertexShader = `uniform float uTime; uniform vec2 uWindDir; uniform float uWindStr; uniform vec3 uPlayerPos;\n` + shader.vertexShader;
   shader.vertexShader = shader.vertexShader.replace(
     '#include <project_vertex>',
     `
     vec4 mvPosition = vec4( transformed, 1.0 );
     #ifdef USE_INSTANCING
       mvPosition = instanceMatrix * mvPosition;
     #endif
     float tipW = clamp(transformed.y / 0.76, 0.0, 1.0); tipW = tipW * tipW;
     float wave = sin(dot(mvPosition.xz, uWindDir) * 0.24 - uTime * 3.1) * 0.5 + 0.5;
     float gust = 0.65 + 0.35 * sin(dot(mvPosition.xz, uWindDir) * 0.08 - uTime * 1.15);
     vec2 windBend = uWindDir * (0.14 + wave * 0.44 * gust) * uWindStr * tipW;
     vec2 away = mvPosition.xz - uPlayerPos.xz; float pDist = length(away);
     float push = smoothstep(2.6, 0.25, pDist) * tipW * 0.75;
     vec2 pushVec = (pDist > 0.001 ? normalize(away) : vec2(1.0, 0.0)) * push;
     mvPosition.xz += windBend + pushVec; mvPosition.y -= (length(windBend) + push) * 0.26;
     mvPosition = modelViewMatrix * mvPosition; gl_Position = projectionMatrix * mvPosition;
     `
   );
 };
 const grassMesh = new THREE.InstancedMesh(bladeGeo, bladeMat, grassCount); grassMesh.receiveShadow = true;
 const dummy = new THREE.Object3D(), gCol = new THREE.Color();
 for (let i = 0; i < grassCount; i++) {
   let gx = (Math.random() - 0.5) * 196, gz = (Math.random() - 0.5) * 192;
   let b = getBiomeWeights(gx, gz);
   if (b.desert > 0.4 || b.ice > 0.5 || b.caldera > 0.45 || getWaterDistance(gx, gz) < 1.2 || isOnBridge(gx, gz) || (Math.abs(gx) < 2.8 && gz > -68 && gz < 28) || Math.hypot(gx, gz + 41) < 8.2) {
     gx = -12 + Math.random() * 58; gz = 24 + Math.random() * 64;
     if (getWaterDistance(gx, gz) < 1.5) gx += 12;
     b = getBiomeWeights(gx, gz);
   }
   const s = (0.65 + Math.random() * 1.05) * (b.jungle > 0.35 ? 1.5 : 1.0);
   dummy.position.set(gx, getGroundY(gx, gz), gz); dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
   dummy.scale.set(s, s, s); dummy.updateMatrix(); grassMesh.setMatrixAt(i, dummy.matrix);
   if (b.steppe > 0.4) gCol.setHex(0x6e5c39); else if (b.frost > 0.35) gCol.setHex(0x4b6a70);
   else if (b.swamp > 0.4) gCol.setHex(0x284733); else if (b.jungle > 0.35) gCol.setHex(Math.random() > 0.4 ? 0x176b38 : 0x248246);
   else gCol.setHex(Math.random() > 0.5 ? 0x225732 : 0x194226);
   grassMesh.setColorAt(i, gCol);
 }
 grassMesh.instanceMatrix.needsUpdate = true; grassMesh.instanceColor.needsUpdate = true; scene.add(grassMesh);

 // --- 11. WEATHER + JUNGLE FIREFLIES ---
 const weatherCount = 300;
 const weatherGeo = new THREE.BufferGeometry();
 const weatherPos = new Float32Array(weatherCount * 3);
 for (let i = 0; i < weatherCount; i++) { weatherPos[i * 3] = (Math.random() - 0.5) * 64; weatherPos[i * 3 + 1] = Math.random() * 20; weatherPos[i * 3 + 2] = (Math.random() - 0.5) * 64; }
 weatherGeo.setAttribute('position', new THREE.BufferAttribute(weatherPos, 3));
 const weatherMat = new THREE.PointsMaterial({ color: 0xbce2ff, size: 0.21, transparent: true, opacity: 0.85 });
 const weatherPoints = new THREE.Points(weatherGeo, weatherMat); scene.add(weatherPoints);

 const ffCount = 140;
 const ffGeo = new THREE.BufferGeometry();
 const ffPos = new Float32Array(ffCount * 3);
 for (let i = 0; i < ffCount; i++) {
   const fx = -16 + Math.random() * 64, fz = 26 + Math.random() * 64;
   ffPos[i * 3] = fx; ffPos[i * 3 + 1] = getGroundY(fx, fz) + 0.8 + Math.random() * 4.5; ffPos[i * 3 + 2] = fz;
 }
 ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
 const fireflies = new THREE.Points(ffGeo, new THREE.PointsMaterial({ color: 0x9bff70, size: 0.28, transparent: true, opacity: 0.9 }));
 scene.add(fireflies);

 // --- 12. BIOME-SPECIFIC NON-HOSTILE WILDLIFE (ZERO LAG) ---
 const deerCoat = new THREE.MeshStandardMaterial({ color: 0x7d5a42, roughness: 0.85 });
 const antlerMat = new THREE.MeshStandardMaterial({ color: 0xd9cdb8, roughness: 0.7 });
 const deerList = [[16, 12], [22, 6], [-11, 20], [-36, 10], [18, -12]].map(([dx, dz]) => {
   const g = new THREE.Group();
   const body = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.52, 1.25), deerCoat); body.position.y = 1.05;
   const neckPivot = new THREE.Group(); neckPivot.position.set(0, 1.18, 0.55);
   const neck = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.68, 0.26), deerCoat); neck.position.set(0, 0.32, 0.14); neck.rotation.x = 0.35;
   const head = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.24, 0.48), deerCoat); head.position.set(0, 0.62, 0.36);
   const antL = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.45, 4), antlerMat); antL.position.set(-0.14, 0.88, 0.24); antL.rotation.z = 0.45;
   const antR = antL.clone(); antR.position.x = 0.14; antR.rotation.z = -0.45;
   neckPivot.add(neck, head, antL, antR); g.add(body, neckPivot);
   const legs = [[-0.18, 0.42], [0.18, 0.42], [-0.18, -0.45], [0.18, -0.45]].map(([lx, lz]) => {
     const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.85, 0.12), deerCoat); leg.position.set(lx, 0.45, lz); g.add(leg); return leg;
   });
   g.position.set(dx, getGroundY(dx, dz), dz); scene.add(g);
   return { g, neckPivot, legs, yaw: Math.random() * 6, speed: 0, phase: Math.random() * 10 };
 });

 const polarFur = new THREE.MeshStandardMaterial({ color: 0xeaf4fa, roughness: 0.9 });
 const darkNose = new THREE.MeshStandardMaterial({ color: 0x1a2026 });
 const polarBears = [[-72, -46], [-45, -60], [-82, -56]].map(([bx, bz]) => {
   const g = new THREE.Group();
   const body = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.95, 1.85), polarFur); body.position.y = 1.0; body.castShadow = true;
   const head = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.56, 0.72), polarFur); head.position.set(0, 1.22, 1.15);
   const snout = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 0.34), polarFur); snout.position.set(0, 1.12, 1.56);
   const nose = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.08), darkNose); nose.position.set(0, 1.18, 1.74);
   const earL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.1), polarFur); earL.position.set(-0.24, 1.55, 1.0);
   const earR = earL.clone(); earR.position.x = 0.24;
   g.add(body, head, snout, nose, earL, earR);
   const legs = [[-0.38, 0.6], [0.38, 0.6], [-0.38, -0.62], [0.38, -0.62]].map(([lx, lz]) => {
     const leg = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.62, 0.28), polarFur); leg.position.set(lx, 0.31, lz); g.add(leg); return leg;
   });
   g.position.set(bx, getGroundY(bx, bz), bz); scene.add(g);
   return { g, legs, cx: bx, cz: bz, r: 5 + Math.random() * 3.5, ang: Math.random() * 6, spd: 0.26 + Math.random() * 0.14 };
 });

 const pantherMat = new THREE.MeshStandardMaterial({ color: 0x161a1e, roughness: 0.6 });
 const pantherEye = new THREE.MeshBasicMaterial({ color: 0xffd244 });
 const panthers = [[6, 48], [22, 64], [-6, 62]].map(([px, pz]) => {
   const g = new THREE.Group();
   const body = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.42, 1.35), pantherMat); body.position.y = 0.68;
   const head = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 0.38), pantherMat); head.position.set(0, 0.82, 0.78);
   const eL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.05), pantherEye); eL.position.set(-0.1, 0.86, 0.96);
   const eR = eL.clone(); eR.position.x = 0.1;
   const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.95, 5), pantherMat); tail.position.set(0, 0.78, -0.95); tail.rotation.x = 1.1;
   g.add(body, head, eL, eR, tail);
   g.position.set(px, getGroundY(px, pz), pz); scene.add(g);
   return { g, cx: px, cz: pz, r: 6 + Math.random() * 4, ang: Math.random() * 6, spd: 0.45 + Math.random() * 0.25 };
 });

 const salMat = new THREE.MeshStandardMaterial({ color: 0x261a1c, roughness: 0.6 });
 const sandLizMat = new THREE.MeshStandardMaterial({ color: 0xc29e68, roughness: 0.8 });
 const critterLizards = [
   [54, -50, true], [72, -52, true], [60, -68, true],
   [50, 24, false], [60, 26, false], [74, 4, false],
 ].map(([lx, lz, isVolcanic]) => {
   const g = new THREE.Group();
   const mat = isVolcanic ? salMat : sandLizMat;
   const body = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.78), mat); body.position.y = 0.14;
   const tail = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.65, 4), mat); tail.rotation.x = -Math.PI / 2; tail.position.set(0, 0.13, -0.68);
   g.add(body, tail);
   if (isVolcanic) {
     const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.62), emberMat); stripe.position.set(0, 0.23, 0); g.add(stripe);
   }
   g.position.set(lx, getGroundY(lx, lz), lz); scene.add(g);
   return { g, cx: lx, cz: lz, r: 4.5 + Math.random() * 3.5, ang: Math.random() * 6, spd: 0.65 + Math.random() * 0.35 };
 });

 const rabbitMat = new THREE.MeshStandardMaterial({ color: 0xc2b9ae, roughness: 0.9 });
 const arcticHareMat = new THREE.MeshStandardMaterial({ color: 0xf0f8ff, roughness: 0.85 });
 const frogMat = new THREE.MeshStandardMaterial({ color: 0x35d477, roughness: 0.6 });
 const rabbitList = [
   [8, 16, 'rabbit'], [14, 2, 'rabbit'], [-8, 17, 'rabbit'],
   [-76, -64, 'hare'], [-60, -56, 'hare'], [-50, -34, 'hare'],
   [18, 44, 'frog'], [26, 52, 'frog'], [14, 62, 'frog'], [29, 39, 'frog'],
   [-52, 46, 'frog'], [-62, 58, 'frog'], [-56, 64, 'frog'], [-68, 48, 'frog'],
 ].map(([rx, rz, kind]) => {
   const g = new THREE.Group();
   const isFrog = kind === 'frog';
   const mat = isFrog ? frogMat : kind === 'hare' ? arcticHareMat : rabbitMat;
   const body = new THREE.Mesh(new THREE.SphereGeometry(isFrog ? 0.2 : 0.24, 6, 6), mat);
   body.scale.set(isFrog ? 1.15 : 0.9, isFrog ? 0.68 : 0.85, 1.2); body.position.y = 0.2; g.add(body);
   if (!isFrog) {
     const earL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.06), mat); earL.position.set(-0.08, 0.42, 0.15);
     const earR = earL.clone(); earR.position.x = 0.08; g.add(earL, earR);
   }
   g.position.set(rx, getGroundY(rx, rz), rz); scene.add(g);
   return { g, yaw: Math.random() * 6, hopTimer: Math.random() * 2.5, hopPhase: 0, isFrog };
 });

 const wingGeo = new THREE.PlaneGeometry(0.68, 0.24); wingGeo.translate(0.34, 0, 0);
 const skyBirdMat = new THREE.MeshBasicMaterial({ color: 0xcfe8ff, side: THREE.DoubleSide });
 const macawMats = [0xff5544, 0x33e5ff, 0xffd233].map((c) => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
 const birds = Array.from({ length: 18 }, (_, i) => {
   const isMacaw = i >= 9, b = new THREE.Group();
   const mat = isMacaw ? macawMats[i % 3] : skyBirdMat;
   const wL = new THREE.Mesh(wingGeo, mat); wL.rotation.x = -Math.PI / 2;
   const wR = new THREE.Mesh(wingGeo, mat); wR.rotation.x = -Math.PI / 2; wR.scale.x = -1;
   b.add(wL, wR); scene.add(b);
   return {
     g: b, wL, wR,
     cx: isMacaw ? JUNGLE_RUINS_POS.x + ((i % 3) - 1) * 16 : -20 + (i % 4) * 20,
     cz: isMacaw ? JUNGLE_RUINS_POS.z + ((i % 2) - 0.5) * 16 : -30 + (i % 3) * 26,
     radius: isMacaw ? 8 + Math.random() * 10 : 12 + Math.random() * 14,
     height: isMacaw ? 9.0 + Math.random() * 4.5 : 13 + Math.random() * 6,
     speed: (isMacaw ? 0.44 : 0.26) + Math.random() * 0.2, angle: Math.random() * Math.PI * 2, phase: Math.random() * 10,
   };
 });

 const koiGeo = new THREE.ConeGeometry(0.14, 0.58, 4); koiGeo.rotateX(Math.PI / 2);
 const koiList = Array.from({ length: 8 }, (_, i) => {
   const inJungle = i >= 5;
   const k = new THREE.Mesh(koiGeo, new THREE.MeshBasicMaterial({ color: inJungle ? 0x55ffcc : i % 2 === 0 ? 0xff8c42 : 0xffe4b5 }));
   scene.add(k);
   const center = inJungle ? JUNGLE_POND_POS : WATERFALL_POOL;
   return { mesh: k, cx: center.x, cz: center.z, r: 2.2 + Math.random() * 3.8, angle: Math.random() * Math.PI * 2, speed: (i % 2 === 0 ? 1 : -1) * (0.35 + Math.random() * 0.25) };
 });
 // --- CARTOGRAPHIC MAP PRE-RENDERER ---
 const mapBiomeColors = {
  meadow: new THREE.Color(0x284d32), frost: new THREE.Color(0x526b75), ice: new THREE.Color(0xb4cfde),
  caldera: new THREE.Color(0x59302e), swamp: new THREE.Color(0x264232), jungle: new THREE.Color(0x195e36),
  steppe: new THREE.Color(0x705d3f), desert: new THREE.Color(0xb38c59),
};

function drawStaticMinimap(ctx, size) {
  const span = WORLD_HALF * 2;
  const img = ctx.createImageData(size, size);
  const data = img.data, c = new THREE.Color();
  for (let py = 0; py < size; py++) {
    const z = (py / size) * span - WORLD_HALF;
    for (let px = 0; px < size; px++) {
      const x = (px / size) * span - WORLD_HALF;
      const idx = (py * size + px) * 4;
      const wDist = getWaterDistance(x, z);
      if (isOnBridge(x, z)) c.setHex(0xd9b077);
      else if (wDist < 0) c.setHex(wDist > -0.9 ? 0x5ab2de : 0x266a96);
      else if (Math.abs(x) < 2.6 && z > -68 && z < 26) c.setHex(0x8e99a3);
      else if (Math.abs(z - WEST_GATE_POS.z) < 1.8 && x > -30 && x < -4) c.setHex(0x8e99a3);
      else if (Math.abs(z - BRIDGE_Z) < 1.8 && x > BRIDGE_X + 6 && x < 2) c.setHex(0x8e99a3);
      else if (Math.hypot(x, z + 41) < 7.5) c.setHex(0x7d8891);
      else {
        blendBiomeColor(c, mapBiomeColors, getBiomeWeights(x, z));
        const h = getGroundY(x, z);
        if (h > 0.3 && Math.abs((h % 0.8) - 0.4) < 0.05) c.multiplyScalar(1.15);
      }
      data[idx] = Math.min(255, Math.floor(c.r * 255)); data[idx + 1] = Math.min(255, Math.floor(c.g * 255));
      data[idx + 2] = Math.min(255, Math.floor(c.b * 255)); data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const toMap = (wx, wz) => [((wx + WORLD_HALF) / span) * size, ((wz + WORLD_HALF) / span) * size];
  ctx.strokeStyle = 'rgba(200, 225, 240, 0.08)'; ctx.lineWidth = 1;
  for (let g = 1; g < 6; g++) {
    const p = (g / 6) * size;
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke();
  }
  ctx.fillStyle = '#e8c78e';
  [[-13, -32], [13, -33], [-14.5, -58.5], [13.5, -45], [-12.5, -68], [12.5, -56], [16.5, -39.5]].forEach(([hx, hz]) => {
    const [mx, my] = toMap(hx, hz); ctx.fillRect(mx - 2.5, my - 2.5, 5, 5);
  });
  const [cx, cy] = toMap(CALDERA_POS.x, CALDERA_POS.z); ctx.fillStyle = '#ff5522'; ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2); ctx.fill();
  const [shx, shy] = toMap(SHELTER_POS.x, SHELTER_POS.z); ctx.fillStyle = '#ffcb77'; ctx.fillRect(shx - 3, shy - 3, 6, 6);
  const [tx, ty] = toMap(DESERT_TEMPLE_POS.x, DESERT_TEMPLE_POS.z); ctx.fillStyle = '#ffbe66'; ctx.fillRect(tx - 6, ty - 6, 12, 12);
  const [sx, sy] = toMap(SNOW_MONUMENT_POS.x, SNOW_MONUMENT_POS.z); ctx.strokeStyle = '#99f0ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sx, sy, 6, 0, Math.PI * 2); ctx.stroke();
  const [jx, jy] = toMap(JUNGLE_RUINS_POS.x, JUNGLE_RUINS_POS.z); ctx.fillStyle = '#66ffaa'; ctx.fillRect(jx - 4, jy - 4, 8, 8);

  ctx.font = `bold ${Math.max(9, Math.floor(size / 36))}px Georgia, serif`;
  ctx.textAlign = 'center';
  [
    ['VILLAGE', 0, -42, '#ffe4ad'], ['FALLS', -24, -27, '#bdf2ff'], ['SHELTER', SHELTER_POS.x, SHELTER_POS.z - 8, '#ffe099'],
    ['FROST SANCTUM', SNOW_MONUMENT_POS.x, SNOW_MONUMENT_POS.z - 12, '#d4f6ff'],
    ['ASHEN CALDERA', CALDERA_POS.x, CALDERA_POS.z - 14, '#ff9866'],
    ['SAND TEMPLE', DESERT_TEMPLE_POS.x, DESERT_TEMPLE_POS.z - 13, '#ffd48a'],
    ['DEEPWOOD JUNGLE', JUNGLE_RUINS_POS.x, JUNGLE_RUINS_POS.z - 12, '#7affb2'],
    ['SWAMP', SWAMP_CENTER.x, SWAMP_CENTER.z + 4, '#8bc49c'],
  ].forEach(([txt, lx, lz, col]) => {
    const [mx, my] = toMap(lx, lz);
    ctx.fillStyle = 'rgba(4, 8, 12, 0.82)'; ctx.fillText(txt, mx + 1, my + 1);
    ctx.fillStyle = col; ctx.fillText(txt, mx, my);
  });
}

// --- PER-FRAME WORLD UPDATE ---
let lightSortTimer = 0, villageCheeringTimer = 0;
function setVillageCheering(sec) { villageCheeringTimer = sec; }

function updateWorld(dt, t, playerPos, windX, windZ, isPlaying) {
  grassUniforms.uTime.value = t; grassUniforms.uWindDir.value.set(windX, windZ);
  grassUniforms.uWindStr.value = 0.85 + Math.sin(t * 0.6) * 0.28; grassUniforms.uPlayerPos.value.copy(playerPos);

  wfTex.offset.y += dt * 1.45; cenoteWfTex.offset.y += dt * 1.2; riverTex.offset.y -= dt * 0.62;
  moonReflection.scale.set(1 + Math.sin(t * 2.4) * 0.04, 1 + Math.cos(t * 2.0) * 0.04, 1);
  windmillBlades.rotation.x += dt * 0.72;
  doorPortal.material.opacity = 0.55 + Math.sin(t * 3.2) * 0.2;
  geyserColumn.scale.set(1 + Math.sin(t * 7) * 0.14, 0.9 + Math.sin(t * 5) * 0.18, 1 + Math.cos(t * 7) * 0.14);

  // Rising Caldera Magma Sparks
  const lsp = lavaSparks.geometry.attributes.position.array;
  for (let i = 0; i < lavaSparkCount; i++) {
    lsp[i * 3 + 1] += (4.5 + (i % 4) * 1.6) * dt;
    if (lsp[i * 3 + 1] > 14) {
      lsp[i * 3] = CALDERA_POS.x + (Math.random() - 0.5) * 32;
      lsp[i * 3 + 1] = 0.4;
      lsp[i * 3 + 2] = CALDERA_POS.z + (Math.random() - 0.5) * 32;
    }
  }
  lavaSparks.geometry.attributes.position.needsUpdate = true;

  // Swamp Wisps & Sulfuric Stink Bubbles
  swampWisps.forEach((w) => {
    w.mesh.position.set(w.bx + Math.sin(t * 1.2 + w.phase) * 1.6, 1.3 + Math.sin(t * 2.5 + w.phase) * 0.45, w.bz + Math.cos(t * 1.0 + w.phase) * 1.6);
    w.mesh.rotation.y = t * 2.2;
  });
  swampBubbles.forEach((b) => {
    const cyc = ((t * 0.65 + b.phase) % 2.4) / 2.4;
    b.mesh.position.set(b.bx + Math.sin(t * 2 + b.phase) * 0.22, 0.12 + cyc * 2.4, b.bz + Math.cos(t * 2 + b.phase) * 0.22);
    b.mesh.scale.setScalar(0.55 + Math.sin(cyc * Math.PI) * 0.85);
  });

  relics.forEach((r) => {
    if (!r.group.visible || r.collected) return;
    r.crys.rotation.y = t * 2.0; r.crys.position.y = 1.9 + Math.sin(t * 2.8) * 0.2; r.ring.rotation.z = t * 1.4;
  });

  const wfp = wfDrops.geometry.attributes.position.array;
  for (let i = 0; i < wfDropCount; i++) {
    wfp[i * 3 + 1] -= (12 + (i % 5) * 1.4) * dt;
    if (wfp[i * 3 + 1] < 0.15) { wfp[i * 3] = -24 + (Math.random() - 0.5) * 9.0; wfp[i * 3 + 1] = 12.6; wfp[i * 3 + 2] = -20.6 + Math.random() * 4.0; }
  }
  wfDrops.geometry.attributes.position.needsUpdate = true;

  wfMistClouds.forEach((m) => {
    m.sp.position.x = m.bx + Math.sin(t * 0.7 + m.phase) * 1.8;
    m.sp.position.y = 1.1 + Math.abs(Math.sin(t * 0.9 + m.phase)) * 2.0;
    m.sp.material.opacity = 0.25 + Math.sin(t * 1.2 + m.phase) * 0.12;
  });

  animatedFlames.forEach((f) => { f.mesh.rotation.y = t * 3.2 + f.phase; f.mesh.scale.y = 0.88 + Math.sin(t * 14 + f.phase) * 0.2; });
  smokePuffs.forEach((sp) => {
    const cycle = ((t * 0.45 + sp.phase) % 3.0) / 3.0;
    sp.mesh.position.set(sp.bx + Math.sin(t + sp.phase) * 0.4, sp.by + cycle * 4.2, sp.bz + cycle * 0.9);
    sp.mesh.scale.setScalar(0.55 + cycle * 1.25); sp.mesh.material.opacity = (1 - cycle) * 0.34;
  });
  banners.forEach((bn) => { bn.mesh.rotation.y = Math.sin(t * 2.6 + bn.phase) * 0.28; });

  const fp = fireflies.geometry.attributes.position.array;
  for (let i = 0; i < ffCount; i++) fp[i * 3 + 1] += Math.sin(t * 2.2 + i) * 0.01;
  fireflies.geometry.attributes.position.needsUpdate = true;

  lightSortTimer -= dt;
  if (lightSortTimer <= 0) {
    lightSortTimer = 0.15;
    lightSources.sort((a, b) => a.pos.distanceToSquared(playerPos) - b.pos.distanceToSquared(playerPos));
    for (let i = 0; i < envLightPool.length; i++) {
      const src = lightSources[i];
      envLightPool[i].position.copy(src.pos); envLightPool[i].color.setHex(src.color);
      envLightPool[i].distance = src.distance; envLightPool[i].intensity = src.intensity + Math.sin(t * 14 + src.phase) * 3.5;
    }
  }

  const inArena = isInTempleArena(playerPos.x, playerPos.z);
  weatherPoints.visible = !inArena;
  if (!inArena) {
    const curB = getBiomeWeights(playerPos.x, playerPos.z);
    const isSnow = curB.ice + curB.frost > 0.45, isDust = curB.desert + curB.steppe > 0.5;
    const isCaldera = curB.caldera > 0.4, isSwamp = curB.swamp > 0.42, isJungle = curB.jungle > 0.45;
    const fallSpeed = isCaldera ? -2.6 : isSwamp ? -0.9 : isSnow ? 3.8 : isDust ? 1.2 : isJungle ? 5.5 : 20.5;
    weatherMat.color.setHex(isCaldera ? 0xff7733 : isSwamp ? 0x88ff66 : isSnow ? 0xeaf6ff : isDust ? 0xd9b37c : isJungle ? 0x9bff9e : 0xbce2ff);
    const wp = weatherPoints.geometry.attributes.position.array;
    for (let i = 0; i < weatherCount; i++) {
      wp[i * 3] += windX * (isDust ? 5.5 : isSnow ? 1.8 : 0.6) * dt;
      wp[i * 3 + 1] -= fallSpeed * dt;
      wp[i * 3 + 2] += windZ * (isDust ? 5.5 : isSnow ? 1.8 : 0.6) * dt;
      if (wp[i * 3 + 1] < 0 || wp[i * 3 + 1] > 22 || Math.abs(wp[i * 3] - playerPos.x) > 36 || Math.abs(wp[i * 3 + 2] - playerPos.z) > 36) {
        wp[i * 3] = playerPos.x + (Math.random() - 0.5) * 60;
        wp[i * 3 + 1] = (isCaldera || isSwamp) ? 0.4 + Math.random() * 4 : 16 + Math.random() * 6;
        wp[i * 3 + 2] = playerPos.z + (Math.random() - 0.5) * 60;
      }
    }
    weatherPoints.geometry.attributes.position.needsUpdate = true;
  }

  if (villageCheeringTimer > 0) villageCheeringTimer -= dt;
  if (playerPos.distanceTo(VILLAGE_CENTER) < 48) {
    villagers.forEach((v) => {
      if (villageCheeringTimer > 0) {
        v.g.lookAt(playerPos.x, 0, playerPos.z);
        v.g.position.y = Math.abs(Math.sin(t * 10 + v.phase)) * 0.42;
        v.armR.rotation.x = -2.7 + Math.sin(t * 14 + v.phase) * 0.45;
        return;
      }
      v.g.position.y = 0;
      if (v.job === 'smith') { v.g.rotation.y = v.facing; v.armR.rotation.x = -1.1 + Math.max(0, Math.sin(t * 5.2 + v.phase)) * 1.4; }
      else if (v.job === 'herbalist') { v.g.rotation.y = v.facing + Math.sin(t * 1.2 + v.phase) * 0.25; v.armR.rotation.x = -0.4 + Math.sin(t * 3 + v.phase) * 0.2; }
      else if (v.job === 'merchant') { v.g.rotation.y = v.facing + Math.sin(t * 0.9 + v.phase) * 0.35; }
      else if (v.job === 'carrier' || v.job === 'patrol') {
        const cycle = (Math.sin(t * (v.job === 'patrol' ? 0.38 : 0.45) + v.phase) + 1) * 0.5;
        const nx = THREE.MathUtils.lerp(v.ax, v.bx, cycle), nz = THREE.MathUtils.lerp(v.az, v.bz, cycle);
        const dx = nx - v.g.position.x, dz = nz - v.g.position.z;
        if (Math.hypot(dx, dz) > 0.001) v.g.rotation.y = Math.atan2(dx, dz);
        v.g.position.set(nx, 0, nz); v.legL.rotation.x = Math.sin(t * 7.5 + v.phase) * 0.45; v.legR.rotation.x = -Math.sin(t * 7.5 + v.phase) * 0.45;
      }
    });
  }

  // Peaceful Polar Bears lumbering across Snow Highlands
  polarBears.forEach((pb) => {
    pb.ang += pb.spd * dt;
    const nx = pb.cx + Math.cos(pb.ang) * pb.r, nz = pb.cz + Math.sin(pb.ang) * pb.r;
    pb.g.position.set(nx, getGroundY(nx, nz), nz);
    pb.g.rotation.y = -pb.ang;
    pb.legs.forEach((l, idx) => { l.rotation.x = Math.sin(t * 4.5 + idx * 1.5) * 0.35; });
  });

  panthers.forEach((p) => {
    p.ang += p.spd * dt;
    const nx = p.cx + Math.cos(p.ang) * p.r, nz = p.cz + Math.sin(p.ang) * p.r;
    p.g.position.set(nx, getGroundY(nx, nz), nz); p.g.rotation.y = -p.ang;
  });

  critterLizards.forEach((lz) => {
    lz.ang += lz.spd * dt;
    const nx = lz.cx + Math.cos(lz.ang) * lz.r, nz = lz.cz + Math.sin(lz.ang) * lz.r;
    lz.g.position.set(nx, getGroundY(nx, nz), nz); lz.g.rotation.y = -lz.ang;
  });

  birds.forEach((b) => {
    b.angle += b.speed * dt;
    b.g.position.set(b.cx + Math.cos(b.angle) * b.radius, b.height + Math.sin(t * 1.4 + b.phase) * 1.1, b.cz + Math.sin(b.angle) * b.radius);
    b.g.rotation.y = -b.angle; const flap = Math.sin(t * 7.5 + b.phase) * 0.55; b.wL.rotation.z = flap; b.wR.rotation.z = -flap;
  });

  koiList.forEach((k) => {
    k.angle += k.speed * dt;
    k.mesh.position.set(k.cx + Math.cos(k.angle) * k.r, 0.1, k.cz + Math.sin(k.angle) * k.r);
    k.mesh.rotation.y = -k.angle + (k.speed > 0 ? 0 : Math.PI);
  });

  deerList.forEach((d) => {
    const dist = d.g.position.distanceTo(playerPos); if (dist > 45) return;
    if (dist < 8.5 && isPlaying) {
      const awayYaw = Math.atan2(d.g.position.x - playerPos.x, d.g.position.z - playerPos.z);
      let diff = awayYaw - d.yaw; while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2;
      d.yaw += THREE.MathUtils.clamp(diff, -3.5 * dt, 3.5 * dt); d.speed = THREE.MathUtils.lerp(d.speed, 5.2, 1 - Math.exp(-4 * dt));
    } else d.speed = THREE.MathUtils.lerp(d.speed, 0, 1 - Math.exp(-3 * dt));
    if (d.speed > 0.2) {
      const nx = THREE.MathUtils.clamp(d.g.position.x + Math.sin(d.yaw) * d.speed * dt, -96, 96);
      const nz = THREE.MathUtils.clamp(d.g.position.z + Math.cos(d.yaw) * d.speed * dt, -96, 96);
      if (!isInWater(nx, nz)) d.g.position.set(nx, getGroundY(nx, nz), nz);
      d.g.rotation.y = d.yaw; d.neckPivot.rotation.x = THREE.MathUtils.lerp(d.neckPivot.rotation.x, 0, 0.1);
      d.legs.forEach((l, idx) => { l.rotation.x = Math.sin(t * 11 + idx * 1.6) * 0.45; });
    } else { d.neckPivot.rotation.x = THREE.MathUtils.lerp(d.neckPivot.rotation.x, Math.max(0, Math.sin(t * 0.45 + d.phase)) * 0.95, 0.05); d.legs.forEach((l) => { l.rotation.x *= 0.85; }); }
  });

  rabbitList.forEach((rb) => {
    const dist = rb.g.position.distanceTo(playerPos); if (dist > 38) return;
    rb.hopTimer -= dt;
    if (rb.hopTimer <= 0) {
      rb.hopTimer = (rb.isFrog ? 1.1 : 1.6) + Math.random() * 2.0; rb.hopPhase = 1.0;
      rb.yaw = dist < 7 ? Math.atan2(rb.g.position.x - playerPos.x, rb.g.position.z - playerPos.z) : rb.yaw + (Math.random() - 0.5) * 2.0;
      rb.g.rotation.y = rb.yaw;
    }
    if (rb.hopPhase > 0) {
      rb.hopPhase = Math.max(0, rb.hopPhase - dt * 2.6);
      const nx = THREE.MathUtils.clamp(rb.g.position.x + Math.sin(rb.yaw) * 2.6 * dt, -95, 95);
      const nz = THREE.MathUtils.clamp(rb.g.position.z + Math.cos(rb.yaw) * 2.6 * dt, -95, 95);
      if (!isInWater(nx, nz)) { rb.g.position.x = nx; rb.g.position.z = nz; }
      rb.g.position.y = getGroundY(rb.g.position.x, rb.g.position.z) + Math.sin(rb.hopPhase * Math.PI) * 0.45;
    }
  });
}

return {
  colliders, shelterLoot, smithBeacon, herbBeacon, tavernBeacon,
  doorPortal, frostBeaconMesh: iceShard, relics,
  drawStaticMinimap, updateWorld, setVillageCheering,
};
}