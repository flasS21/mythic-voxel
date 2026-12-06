import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { VoxelWorld } from './world.js';
import { MythicEntities } from './entities.js';
import { PlayerControls } from './controls.js';
import { SoundEngine } from './audio.js';

const container = document.getElementById('game-container');
const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 140);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
container.appendChild(renderer.domElement);

// Post-processing: subtle bloom for emissive abyss eyes, glow blocks and flashlight
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.42, // strength
  0.55, // radius
  0.9   // threshold
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// Render the bloom mips at half resolution for mid-range mobile GPUs
function resizeBloomTargets() {
  const pr = renderer.getPixelRatio();
  bloomPass.setSize(
    Math.max(1, Math.floor(window.innerWidth * pr * 0.5)),
    Math.max(1, Math.floor(window.innerHeight * pr * 0.5))
  );
}
resizeBloomTargets();

// Lighting Setup
const hemiLight = new THREE.HemisphereLight(0x87ceeb, 0x1e293b, 0.9);
scene.add(hemiLight);

const dirLight = new THREE.DirectionalLight(0xffffff, 1.35);
dirLight.position.set(18, 32, 14);
dirLight.castShadow = true;
dirLight.shadow.mapSize.set(1024, 1024);
scene.add(dirLight);

const playerFlashlight = new THREE.SpotLight(0xfffbeb, 0, 28, Math.PI / 5, 0.45, 1.2);
camera.add(playerFlashlight);
camera.add(playerFlashlight.target);
playerFlashlight.target.position.set(0, 0, -1);
scene.add(camera);

// Core Modules
const world = new VoxelWorld(scene);
const entities = new MythicEntities(scene, world);
const sound = new SoundEngine();

// Game State
let currentBiome = 'sea';
let blocksMined = 0;
let selectedSlot = 0;
const blockTypes = ['stone', 'wood', 'coral', 'rust', 'glow'];

const player = {
  pos: new THREE.Vector3(0, 5, 6),
  velY: 0,
  onGround: false
};

// Raycaster for Mining & Building
const raycaster = new THREE.Raycaster();
raycaster.far = 7.5;

function getTargetedBlock() {
  raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
  const hits = raycaster.intersectObjects(world.meshes, false);
  if (hits.length === 0) return null;

  const hit = hits[0];
  const positions = hit.object.userData && hit.object.userData.positions;
  if (!positions || hit.instanceId === undefined) return null;

  const block = positions[hit.instanceId];
  if (!block) return null;
  return { hit, block, normal: hit.face ? hit.face.normal : null };
}

function mineBlock() {
  const target = getTargetedBlock();
  if (!target) return;
  if (world.removeBlockAt(target.block.x, target.block.y, target.block.z)) {
    blocksMined++;
    sound.playBlockSound(false);
    updateProgressionHUD();
  }
}

function placeBlock() {
  const target = getTargetedBlock();
  if (!target || !target.normal) return;

  const nx = target.block.x + Math.round(target.normal.x);
  const ny = target.block.y + Math.round(target.normal.y);
  const nz = target.block.z + Math.round(target.normal.z);

  // Prevent placing a block inside the player's own body
  if (Math.hypot(nx - player.pos.x, nz - player.pos.z) > 0.75 || Math.abs(ny - player.pos.y) > 1.4) {
    world.addBlock(nx, ny, nz, blockTypes[selectedSlot]);
    sound.playBlockSound(true);
  }
}

function updateProgressionHUD() {
  document.getElementById('score-display').textContent = `Blocks Mined: ${blocksMined}`;
  let tier = 'Wood Pick';
  if (blocksMined >= 60) tier = 'Mythic Relic';
  else if (blocksMined >= 30) tier = 'Diamond Pick';
  else if (blocksMined >= 12) tier = 'Iron Pick';
  document.getElementById('tier-display').textContent = `Tool: ${tier}`;
}

function selectSlot(idx) {
  selectedSlot = idx;
  document.querySelectorAll('.slot').forEach((el, i) => {
    el.classList.toggle('active', i === idx);
  });
}

const controls = new PlayerControls(camera, renderer.domElement, {
  onMine: mineBlock,
  onPlace: placeBlock,
  onJump: () => {
    if (currentBiome === 'sea') {
      player.velY = 6.2; // Swim upward in Sea Mode
    } else if (player.onGround) {
      player.velY = 7.8;
      player.onGround = false;
    }
  },
  onSelectSlot: selectSlot,
  onScrollSlot: (dir) => selectSlot((selectedSlot + dir + 5) % 5)
});

function setBiome(biome) {
  currentBiome = biome;
  document.querySelectorAll('.biome-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.biome === biome);
  });

  const seed = document.getElementById('seed-input').value.trim() || 'MYTHIC-2026';

  if (biome === 'sea') {
    scene.background = new THREE.Color(0x042f49);
    scene.fog = new THREE.FogExp2(0x042f49, 0.036);
    hemiLight.color.setHex(0x38bdf8);
    dirLight.intensity = 1.1;
    playerFlashlight.intensity = 28;
  } else if (biome === 'jungle') {
    scene.background = new THREE.Color(0x132a1c);
    scene.fog = new THREE.FogExp2(0x132a1c, 0.034);
    hemiLight.color.setHex(0x86efac);
    dirLight.intensity = 1.25;
    playerFlashlight.intensity = 18;
  } else {
    // Dark Grunge Mode
    scene.background = new THREE.Color(0x090a0d);
    scene.fog = new THREE.FogExp2(0x090a0d, 0.048);
    hemiLight.color.setHex(0x475569);
    dirLight.intensity = 0.45;
    playerFlashlight.intensity = 150; // Strong horror flashlight beam
  }

  world.generate(biome, seed);
  entities.spawnForBiome(biome);
  sound.setBiome(biome);

  // Spawn on the actual terrain surface (ignoring tree canopies).
  player.pos.set(0, world.terrainHeight(0, 6) + 1.2, 6);
  player.velY = 0;
}

// UI Event Listeners
document.querySelectorAll('.biome-btn').forEach((btn) => {
  btn.addEventListener('click', () => setBiome(btn.dataset.biome));
});

document.querySelectorAll('.slot').forEach((slot, idx) => {
  slot.addEventListener('click', () => selectSlot(idx));
});

document.getElementById('mute-btn').addEventListener('click', (e) => {
  const isMuted = sound.toggleMute();
  e.target.textContent = isMuted ? '🔇' : '🔊';
});

document.getElementById('start-btn').addEventListener('click', () => {
  sound.init();
  document.getElementById('overlay').style.display = 'none';
  setBiome(currentBiome);
});

window.addEventListener('resize', () => {
  const width = window.innerWidth;
  const height = window.innerHeight;

  camera.aspect = width / height;
  camera.updateProjectionMatrix();

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(width, height);

  composer.setSize(width, height);
  resizeBloomTargets();
});

// Initialize default world preview behind start modal
setBiome('sea');

// Main Animation Loop
const clock = new THREE.Clock();
const dangerAlert = document.getElementById('danger-alert');

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  // Drive water/caustic time, particles, and infinite chunk streaming
  world.update(dt, player.pos);

  if (document.getElementById('overlay').style.display === 'none') {
    controls.updateEndlessMine(dt);

    // Player Movement (endless - no boundary clamp)
    const moveDir = controls.getMovementVector();
    const baseSpeed = controls.isCrouching ? 2.6 : (controls.isSprinting ? 8.2 : 5.0);
    player.pos.x += moveDir.x * baseSpeed * dt;
    player.pos.z += moveDir.z * baseSpeed * dt;

    // Gravity / Buoyancy
    const gravity = currentBiome === 'sea' ? -7.5 : -19.5;
    player.velY += gravity * dt;
    player.pos.y += player.velY * dt;

    const groundY = world.getGroundHeight(player.pos.x, player.pos.z, player.pos.y + 2);
    if (player.pos.y <= groundY) {
      player.pos.y = groundY;
      player.velY = 0;
      player.onGround = true;
    }

    const eyeHeight = controls.isCrouching ? 1.05 : 1.65;
    camera.position.set(player.pos.x, player.pos.y + eyeHeight, player.pos.z);

    // Update the ecosystem, proximity alert, and dynamic tension layer
    const distToEntity = entities.update(dt, player.pos, controls.isCrouching, camera);
    const tension = distToEntity < 28 ? Math.max(0, 1 - distToEntity / 28) : 0;
    sound.setTension(tension);

    if (distToEntity < 18) {
      dangerAlert.style.display = 'block';
      sound.playEntityProximity(currentBiome, distToEntity);
    } else {
      dangerAlert.style.display = 'none';
    }
  } else {
    sound.setTension(0);
  }

  composer.render(dt);
}

animate();