import * as THREE from 'three';

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const randRange = (min, max) => min + Math.random() * (max - min);

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// Emissive material that pushes past the bloom threshold
function makeGlowMaterial(hex, intensity = 4) {
  return new THREE.MeshStandardMaterial({
    color: 0x000000,
    emissive: new THREE.Color(hex),
    emissiveIntensity: intensity,
    roughness: 0.25,
    metalness: 0.05
  });
}

// ---------------------------------------------------------------------------
// Multi-entity ecosystem manager
// ---------------------------------------------------------------------------
export class MythicEntities {
  constructor(scene, world = null) {
    this.scene = scene;
    this.world = world;
    this.biome = 'sea';
    this.time = 0;
    this.entities = [];
    this.spawnTimer = 0;

    // One shared unit cube is scaled for every part, keeping allocation low.
    this.box = new THREE.BoxGeometry(1, 1, 1);
    this.materials = this.createMaterials();

    this.speciesConfig = {
      sea: { bloop: 2, shark: 3, whale: 1, octopus: 2, starfish: 5, fishschool: 3 },
      jungle: { catnip: 2, siren: 1, croc: 2, jaguar: 2, birds: 3 },
      grunge: { siren: 2, catnip: 2, crawler: 2 }
    };
  }

  createMaterials() {
    const std = (color, roughness, metalness, extra = {}) => new THREE.MeshStandardMaterial({
      color, roughness, metalness, ...extra
    });
    return {
      bloopSkin: std(0x0f293a, 0.38, 0.28),
      bloopBelly: std(0x143546, 0.52, 0.15),
      bloopJaw: std(0x1e1b2e, 0.65, 0.1),
      tooth: std(0xd8d2c4, 0.5, 0.05),

      rust: std(0x3b1d14, 0.85, 0.3, { emissive: 0x1c0a05, emissiveIntensity: 0.35 }),
      bone: std(0x55402f, 0.75, 0.2, { emissive: 0x140b06, emissiveIntensity: 0.25 }),
      sirenMetal: std(0x27272a, 0.35, 0.8),

      catFur: std(0x0a0a0c, 0.9, 0.05),
      glove: std(0xf8fafc, 0.45, 0.1),

      sharkTop: std(0x334155, 0.55, 0.12),
      sharkBelly: std(0xcbd5e1, 0.7, 0.05),
      sharkEye: makeGlowMaterial(0x94a3b8, 1.2),

      whaleSkin: std(0x1e3a5f, 0.6, 0.1),
      whaleBelly: std(0xa5b4c4, 0.7, 0.05),

      octoSkin: std(0x4c1d95, 0.7, 0.08),
      octoBelly: std(0x7c3aed, 0.65, 0.08),
      octoEye: makeGlowMaterial(0xfbbf24, 3),

      starfish: std(0xf97316, 0.8, 0.05, { emissive: 0x7c2d12, emissiveIntensity: 0.25 }),
      fish: std(0x38bdf8, 0.5, 0.1, { emissive: 0x0ea5e9, emissiveIntensity: 0.35 }),

      crocSkin: std(0x365314, 0.8, 0.08),
      crocBelly: std(0x4d7c0f, 0.75, 0.05),
      crocEye: makeGlowMaterial(0xfacc15, 2.5),

      jaguarFur: std(0x292524, 0.9, 0.03),
      jaguarSpot: std(0x57534e, 0.92, 0.02),
      jaguarEye: makeGlowMaterial(0xfacc15, 3),

      bird: std(0x0f172a, 0.8, 0.05),
      birdEye: makeGlowMaterial(0xf87171, 1.5),

      shadow: std(0x050505, 0.95, 0.02),
      shadowEye: makeGlowMaterial(0xef4444, 4),

      eyeCyan: makeGlowMaterial(0x38bdf8, 5),
      catEye: makeGlowMaterial(0xfacc15, 5),
      catGrin: makeGlowMaterial(0xef4444, 3),
      sirenGlow: makeGlowMaterial(0xef4444, 2.5)
    };
  }

  boxMesh(w, h, d, mat, x = 0, y = 0, z = 0) {
    const mesh = new THREE.Mesh(this.box, mat);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    return mesh;
  }

  addShadows(group, cast = true) {
    group.traverse((m) => {
      if (m.isMesh) {
        m.castShadow = cast;
        m.receiveShadow = true;
      }
    });
  }

  clear() {
    for (const e of this.entities) {
      this.scene.remove(e.group);
      if (e.parts && e.parts.mesh && e.parts.mesh.dispose) e.parts.mesh.dispose();
    }
    this.entities = [];
    this.spawnTimer = 0;
  }

  countType(type) {
    let n = 0;
    for (const e of this.entities) if (e.type === type) n++;
    return n;
  }

  countNearType(type, center, radius = 50) {
    let n = 0;
    for (const e of this.entities) {
      if (e.type !== type) continue;
      if (Math.hypot(center.x - e.group.position.x, center.z - e.group.position.z) <= radius) n++;
    }
    return n;
  }

  groundHeight(x, z) {
    if (!this.world) return 1;
    // Terrain height ignores tree canopies and ruins, so creatures stand on the ground.
    if (this.world.terrainHeight) return this.world.terrainHeight(x, z) + 1;
    return this.world.getGroundHeight(x, z, 42);
  }

  spawnForBiome(biome) {
    this.clear();
    this.biome = biome;
    this.populateAround(new THREE.Vector3(0, 4, 6), true);
  }

  populateAround(center, immediate = false) {
    const targets = this.speciesConfig[this.biome] || {};
    let budget = immediate ? 99 : 3;

    for (const type of Object.keys(targets)) {
      let count = this.countNearType(type, center, 48);
      while (count < targets[type] && budget > 0 && this.entities.length < 42) {
        const spawn = this.pickSpawn(type, center);
        this.spawnEntity(type, spawn.x, spawn.z, spawn.g);
        count++;
        budget--;
      }
    }
  }

  pickSpawn(type, center) {
    const tries = type === 'bloop' ? 8 : 6;
    let best = null;
    let bestScore = Infinity;

    for (let i = 0; i < tries; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = randRange(20, 32);
      const x = center.x + Math.cos(angle) * radius;
      const z = center.z + Math.sin(angle) * radius;

      // Only spawn inside loaded chunks so we can query the real terrain height.
      if (this.world && this.world.getChunkAt && !this.world.getChunkAt(x, z)) continue;

      const g = this.groundHeight(x, z);
      const score = type === 'bloop' ? g : type === 'croc' ? Math.abs(g - 1.4) : 0;

      if (!best || score < bestScore) {
        best = { x, z, g };
        bestScore = score;
      }
      if (type !== 'bloop' && type !== 'croc' && best) break;
    }

    if (!best) {
      const g = this.groundHeight(center.x + 8, center.z + 8);
      return { x: center.x + 8, z: center.z + 8, g };
    }
    return best;
  }

  spawnEntity(type, x, z, g) {
    let built;
    let baseY;
    let apex = false;

    switch (type) {
      case 'bloop':
        built = this.createBloop();
        baseY = clamp(g + 3.5, -11, 8);
        apex = true;
        break;
      case 'siren':
        built = this.createSirenHead();
        baseY = g;
        apex = true;
        break;
      case 'catnip':
        built = this.createCatnip();
        baseY = g;
        apex = true;
        break;
      case 'shark':
        built = this.createShark();
        baseY = clamp(g + 6, -2, 10);
        break;
      case 'whale':
        built = this.createWhale();
        baseY = clamp(g + 7, 0, 11);
        break;
      case 'octopus':
        built = this.createOctopus();
        baseY = g + 1.3;
        break;
      case 'starfish':
        built = this.createStarfish();
        baseY = g + 0.3;
        break;
      case 'fishschool':
        built = this.createFishSchool();
        baseY = clamp(g + 5, 0, 9);
        break;
      case 'croc':
        built = this.createCrocodile();
        baseY = g + 0.35;
        break;
      case 'jaguar':
        built = this.createJaguar();
        baseY = g;
        break;
      case 'birds':
        built = this.createBirdFlock();
        baseY = g + randRange(11, 18);
        break;
      case 'crawler':
        built = this.createShadowCrawler();
        baseY = g + 0.55;
        break;
      default:
        return;
    }

    const group = built.group;
    const parts = built.parts;
    group.position.set(x, baseY, z);
    group.rotation.y = Math.random() * Math.PI * 2;

    if (type !== 'fishschool' && type !== 'birds') this.addShadows(group);

    this.scene.add(group);
    this.entities.push({
      type,
      group,
      parts,
      apex,
      baseY,
      phase: Math.random() * Math.PI * 2,
      center: new THREE.Vector3(x, baseY, z),
      radius: type === 'whale' ? randRange(10, 17)
        : type === 'shark' ? randRange(5, 9)
        : type === 'bloop' ? randRange(8, 15)
        : type === 'fishschool' ? randRange(3, 6)
        : type === 'birds' ? randRange(7, 13)
        : randRange(3, 7),
      orbit: Math.random() * Math.PI * 2,
      scatter: 0
    });
  }

  // -------------------------------------------------------------------------
  // Apex mythicals
  // -------------------------------------------------------------------------
  createBloop() {
    const M = this.materials;
    const group = new THREE.Group();
    const body = new THREE.Group();
    group.add(body);

    body.add(this.boxMesh(6.5, 5.2, 8.5, M.bloopSkin, 0, 3, 0));
    body.add(this.boxMesh(2.3, 0.8, 0.9, M.bloopSkin, -1.9, 4.95, 3.35));
    body.add(this.boxMesh(2.3, 0.8, 0.9, M.bloopSkin, 1.9, 4.95, 3.35));

    const jawPivot = new THREE.Group();
    jawPivot.position.set(0, 1.3, -2.2);
    jawPivot.add(this.boxMesh(5.8, 1.4, 6.2, M.bloopJaw, 0, -0.5, 3.4));
    for (let i = 0; i < 7; i++) {
      jawPivot.add(this.boxMesh(0.42, 0.75, 0.42, M.tooth, -2.1 + i * 0.7, 0.3, 6.35));
    }
    body.add(jawPivot);

    body.add(this.boxMesh(0.9, 0.9, 0.4, M.eyeCyan, -2, 4.3, 4.32));
    body.add(this.boxMesh(0.9, 0.9, 0.4, M.eyeCyan, 2, 4.3, 4.32));

    const tailPivots = [];
    let parent = body;
    const segLen = 2.7;
    for (let i = 0; i < 6; i++) {
      const pivot = new THREE.Group();
      pivot.position.set(0, i === 0 ? 2.4 : 0, i === 0 ? -4.1 : -segLen);
      const w = Math.max(0.7, 4.6 - i * 0.6);
      const h = Math.max(0.6, 3.9 - i * 0.42);
      pivot.add(this.boxMesh(w, h, segLen + 0.25, i % 2 === 0 ? M.bloopSkin : M.bloopBelly, 0, 0, -segLen / 2));
      parent.add(pivot);
      parent = pivot;
      tailPivots.push(pivot);
    }
    const tailFin = this.boxMesh(6.4, 0.7, 3.0, M.bloopSkin, 0, 0, -segLen - 1.1);
    tailFin.rotation.x = 0.08;
    parent.add(tailFin);

    return { group, parts: { kind: 'bloop', body, jawPivot, tailPivots, bank: 0 } };
  }

  createSirenHead() {
    const M = this.materials;
    const group = new THREE.Group();

    const legPivots = [];
    const kneePivots = [];
    for (const side of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(side * 0.9, 7.0, 0);
      group.add(hip);
      hip.add(this.boxMesh(0.55, 3.5, 0.55, M.rust, 0, -1.75, 0));

      const knee = new THREE.Group();
      knee.position.y = -3.5;
      hip.add(knee);
      knee.add(this.boxMesh(0.48, 3.5, 0.48, M.bone, 0, -1.75, 0));
      knee.add(this.boxMesh(0.72, 0.3, 1.25, M.rust, 0, -3.5, 0.3));

      legPivots.push(hip);
      kneePivots.push(knee);
    }

    const torso = new THREE.Group();
    torso.position.y = 7.0;
    group.add(torso);
    torso.add(this.boxMesh(2.1, 4.5, 0.9, M.rust, 0, 2.25, 0));
    for (let i = 0; i < 4; i++) {
      torso.add(this.boxMesh(2.5, 0.18, 1.05, M.bone, 0, 0.9 + i * 0.85, 0));
    }

    const armPivots = [];
    const elbowPivots = [];
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 1.25, 4.3, 0.15);
      torso.add(shoulder);
      shoulder.add(this.boxMesh(0.45, 3.4, 0.45, M.rust, 0, -1.7, 0));

      const elbow = new THREE.Group();
      elbow.position.y = -3.4;
      shoulder.add(elbow);
      elbow.add(this.boxMesh(0.4, 3.4, 0.4, M.bone, 0, -1.7, 0));
      elbow.add(this.boxMesh(0.55, 0.5, 0.55, M.rust, 0, -3.5, 0));

      armPivots.push(shoulder);
      elbowPivots.push(elbow);
    }

    const headRig = new THREE.Group();
    headRig.position.y = 5.1;
    torso.add(headRig);
    headRig.add(this.boxMesh(0.5, 3.0, 0.5, M.sirenMetal, 0, 1.2, 0));

    const sirenL = this.boxMesh(1.7, 1.2, 1.4, M.sirenMetal, -1.0, 2.8, 0.15);
    const sirenR = this.boxMesh(1.7, 1.2, 1.4, M.sirenMetal, 1.0, 2.6, 0.15);
    headRig.add(sirenL, sirenR);
    headRig.add(this.boxMesh(0.9, 0.55, 0.08, M.sirenGlow, -1.0, 2.8, 0.86));
    headRig.add(this.boxMesh(0.9, 0.55, 0.08, M.sirenGlow, 1.0, 2.6, 0.86));

    return {
      group,
      parts: { kind: 'siren', torso, headRig, sirenL, sirenR, legPivots, kneePivots, armPivots, elbowPivots }
    };
  }

  createCatnip() {
    const M = this.materials;
    const group = new THREE.Group();

    const legs = [];
    for (const side of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(side * 0.62, 3.2, 0);
      group.add(hip);
      hip.add(this.boxMesh(0.45, 3.2, 0.45, M.catFur, 0, -1.6, 0));
      hip.add(this.boxMesh(0.62, 0.35, 1.05, M.catFur, 0, -3.25, 0.18));
      legs.push(hip);
    }

    const chest = new THREE.Group();
    chest.position.y = 3.1;
    group.add(chest);
    chest.add(this.boxMesh(1.7, 2.8, 1.0, M.catFur, 0, 1.4, 0));

    const headPivot = new THREE.Group();
    headPivot.position.y = 2.8;
    chest.add(headPivot);
    headPivot.add(this.boxMesh(2.3, 2.0, 1.9, M.catFur, 0, 1.0, 0));
    headPivot.add(this.boxMesh(0.6, 0.9, 0.4, M.catFur, -0.75, 2.2, 0));
    headPivot.add(this.boxMesh(0.6, 0.9, 0.4, M.catFur, 0.75, 2.2, 0));
    headPivot.add(this.boxMesh(0.45, 0.45, 0.1, M.catEye, -0.5, 1.15, 0.98));
    headPivot.add(this.boxMesh(0.45, 0.45, 0.1, M.catEye, 0.5, 1.15, 0.98));
    headPivot.add(this.boxMesh(1.4, 0.35, 0.1, M.catGrin, 0, 0.45, 0.98));

    const shoulders = [];
    const elbows = [];
    const armSegs = [];
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 1.0, 2.4, 0.2);
      chest.add(shoulder);
      const upper = this.boxMesh(0.38, 1.9, 0.38, M.catFur, 0, -0.95, 0);
      shoulder.add(upper);

      const elbow = new THREE.Group();
      elbow.position.y = -1.9;
      shoulder.add(elbow);
      const fore = this.boxMesh(0.34, 1.9, 0.34, M.catFur, 0, -0.95, 0);
      elbow.add(fore);
      elbow.add(this.boxMesh(0.66, 0.66, 0.66, M.glove, 0, -1.95, 0));

      shoulders.push(shoulder);
      elbows.push(elbow);
      armSegs.push(upper, fore);
    }

    return { group, parts: { kind: 'cat', chest, headPivot, legs, shoulders, elbows, armSegs, crouch: 0 } };
  }

  // -------------------------------------------------------------------------
  // Realistic marine wildlife
  // -------------------------------------------------------------------------
  createShark() {
    const M = this.materials;
    const group = new THREE.Group();

    const body = new THREE.Group();
    group.add(body);
    body.add(this.boxMesh(1.45, 1.15, 3.6, M.sharkTop, 0, 0, 0));
    body.add(this.boxMesh(1.0, 0.75, 1.25, M.sharkTop, 0, 0.05, 2.2));
    body.add(this.boxMesh(1.15, 0.5, 3.0, M.sharkBelly, 0, -0.48, 0.1));
    body.add(this.boxMesh(0.16, 1.0, 1.15, M.sharkTop, 0, 0.9, 0.25));

    const finL = this.boxMesh(0.14, 0.5, 0.95, M.sharkTop, -0.95, -0.1, 0.7);
    finL.rotation.z = -0.35;
    const finR = this.boxMesh(0.14, 0.5, 0.95, M.sharkTop, 0.95, -0.1, 0.7);
    finR.rotation.z = 0.35;
    body.add(finL, finR);

    body.add(this.boxMesh(0.16, 0.18, 0.16, M.sharkEye, -0.48, 0.3, 2.0));
    body.add(this.boxMesh(0.16, 0.18, 0.16, M.sharkEye, 0.48, 0.3, 2.0));

    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0, -1.9);
    tailPivot.add(this.boxMesh(0.3, 0.35, 1.0, M.sharkTop, 0, 0, -0.5));
    tailPivot.add(this.boxMesh(0.14, 1.15, 0.9, M.sharkTop, 0, 0, -1.0));
    body.add(tailPivot);

    return { group, parts: { kind: 'shark', body, tailPivot, finL, finR } };
  }

  createWhale() {
    const M = this.materials;
    const group = new THREE.Group();

    const body = new THREE.Group();
    group.add(body);
    body.add(this.boxMesh(4.6, 3.8, 13.0, M.whaleSkin, 0, 0, 0));
    body.add(this.boxMesh(4.0, 3.0, 3.4, M.whaleSkin, 0, 0.2, 6.8));
    body.add(this.boxMesh(3.9, 1.3, 10.5, M.whaleBelly, 0, -1.45, 0.3));
    body.add(this.boxMesh(2.6, 1.1, 1.9, M.whaleSkin, 0, 1.7, 2.0));

    const finL = this.boxMesh(3.0, 0.36, 1.9, M.whaleSkin, -2.6, -0.7, 2.9);
    finL.rotation.z = -0.28;
    finL.rotation.y = 0.18;
    const finR = this.boxMesh(3.0, 0.36, 1.9, M.whaleSkin, 2.6, -0.7, 2.9);
    finR.rotation.z = 0.28;
    finR.rotation.y = -0.18;
    body.add(finL, finR);

    body.add(this.boxMesh(0.4, 0.34, 0.26, M.sharkEye, -2.15, 0.85, 6.35));
    body.add(this.boxMesh(0.4, 0.34, 0.26, M.sharkEye, 2.15, 0.85, 6.35));

    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0, -6.9);
    tailPivot.add(this.boxMesh(1.4, 1.2, 3.2, M.whaleSkin, 0, 0, -1.5));
    const fluke = this.boxMesh(7.0, 0.4, 2.6, M.whaleBelly, 0, 0, -3.0);
    tailPivot.add(fluke);
    body.add(tailPivot);

    return { group, parts: { kind: 'whale', body, tailPivot, fluke, finL, finR } };
  }

  createOctopus() {
    const M = this.materials;
    const group = new THREE.Group();

    const body = new THREE.Group();
    group.add(body);
    body.add(this.boxMesh(2.2, 2.1, 2.0, M.octoSkin, 0, 1.15, 0));
    body.add(this.boxMesh(1.9, 0.55, 1.7, M.octoBelly, 0, 0.25, 0.1));
    body.add(this.boxMesh(0.34, 0.34, 0.12, M.octoEye, -0.5, 1.3, 1.02));
    body.add(this.boxMesh(0.34, 0.34, 0.12, M.octoEye, 0.5, 1.3, 1.02));

    const tentacles = [];
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const root = new THREE.Group();
      root.position.set(Math.cos(angle) * 0.85, 0.05, Math.sin(angle) * 0.85);
      root.rotation.y = angle;
      root.rotation.x = 0.2;
      body.add(root);

      const chain = [];
      let parent = root;
      for (let s = 0; s < 3; s++) {
        const pivot = new THREE.Group();
        pivot.position.z = s === 0 ? 0 : 1.05;
        const width = 0.38 - s * 0.07;
        pivot.add(this.boxMesh(width, width * 0.9, 1.1, s % 2 === 0 ? M.octoSkin : M.octoBelly, 0, 0, 0.55));
        parent.add(pivot);
        parent = pivot;
        chain.push(pivot);
      }
      tentacles.push(chain);
    }

    return { group, parts: { kind: 'octopus', body, tentacles } };
  }

  createStarfish() {
    const M = this.materials;
    const group = new THREE.Group();
    const body = new THREE.Group();
    group.add(body);
    body.add(this.boxMesh(0.8, 0.28, 0.8, M.starfish, 0, 0, 0));

    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2;
      const arm = this.boxMesh(1.5, 0.2, 0.42, M.starfish, 0, 0, 0);
      arm.position.set(Math.cos(angle) * 0.62, 0, Math.sin(angle) * 0.62);
      arm.rotation.y = -angle;
      arm.rotation.z = Math.sin(angle) * 0.08;
      body.add(arm);
    }

    return { group, parts: { kind: 'starfish', body } };
  }

  createFishSchool() {
    const M = this.materials;
    const group = new THREE.Group();
    const count = 18;
    const mesh = new THREE.InstancedMesh(this.box, M.fish, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    group.add(mesh);

    const offsets = [];
    for (let i = 0; i < count; i++) {
      offsets.push({
        angle: (i / count) * Math.PI * 2,
        radius: 0.8 + (i % 6) * 0.4,
        phase: Math.random() * Math.PI * 2,
        tilt: randRange(-0.25, 0.25)
      });
    }

    return { group, parts: { kind: 'fishschool', mesh, count, offsets } };
  }

  createCrocodile() {
    const M = this.materials;
    const group = new THREE.Group();

    const body = new THREE.Group();
    group.add(body);
    body.add(this.boxMesh(1.1, 0.65, 3.0, M.crocSkin, 0, 0.65, 0));
    body.add(this.boxMesh(0.95, 0.45, 1.9, M.crocSkin, 0, 0.6, 1.9));
    body.add(this.boxMesh(1.0, 0.25, 1.7, M.crocBelly, 0, 0.3, 1.95));
    body.add(this.boxMesh(0.9, 0.22, 2.8, M.crocBelly, 0, 0.28, 0));

    for (let i = 0; i < 5; i++) {
      body.add(this.boxMesh(0.28, 0.22, 0.3, M.crocBelly, 0, 1.0, -0.8 + i * 0.5));
      body.add(this.boxMesh(0.22, 0.18, 0.25, M.crocBelly, -0.3, 1.0, -0.8 + i * 0.5));
      body.add(this.boxMesh(0.22, 0.18, 0.25, M.crocBelly, 0.3, 1.0, -0.8 + i * 0.5));
    }

    body.add(this.boxMesh(0.18, 0.2, 0.18, M.crocEye, -0.36, 0.9, 1.6));
    body.add(this.boxMesh(0.18, 0.2, 0.18, M.crocEye, 0.36, 0.9, 1.6));

    const legs = [];
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = new THREE.Group();
        leg.position.set(sx * 0.62, 0.55, sz * 0.9);
        leg.add(this.boxMesh(0.26, 0.7, 0.34, M.crocSkin, 0, -0.3, 0));
        body.add(leg);
        legs.push(leg);
      }
    }

    const tail = [];
    let parent = body;
    for (let i = 0; i < 2; i++) {
      const pivot = new THREE.Group();
      pivot.position.set(0, 0.6, i === 0 ? -1.6 : -1.3);
      pivot.add(this.boxMesh(0.9 - i * 0.22, 0.45 - i * 0.12, 1.4, M.crocSkin, 0, 0, -0.6));
      parent.add(pivot);
      parent = pivot;
      tail.push(pivot);
    }

    return { group, parts: { kind: 'croc', body, legs, tail } };
  }

  createJaguar() {
    const M = this.materials;
    const group = new THREE.Group();

    const body = new THREE.Group();
    group.add(body);
    body.add(this.boxMesh(1.0, 0.85, 2.0, M.jaguarFur, 0, 1.0, 0));
    body.add(this.boxMesh(0.8, 0.72, 0.85, M.jaguarFur, 0, 1.35, 1.15));
    body.add(this.boxMesh(0.28, 0.28, 0.12, M.jaguarEye, -0.42, 1.45, 1.52));
    body.add(this.boxMesh(0.28, 0.28, 0.12, M.jaguarEye, 0.42, 1.45, 1.52));
    body.add(this.boxMesh(0.28, 0.32, 0.16, M.jaguarFur, -0.3, 1.82, 1.1));
    body.add(this.boxMesh(0.28, 0.32, 0.16, M.jaguarFur, 0.3, 1.82, 1.1));

    // Subtle rosettes break up the silhouette against dark brush.
    for (let i = 0; i < 3; i++) {
      for (const side of [-1, 1]) {
        body.add(this.boxMesh(
          0.05, 0.18, 0.24, M.jaguarSpot,
          side * 0.51, 1.15 + (i % 2) * 0.2, -0.55 + i * 0.55
        ));
      }
    }

    const legs = [];
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = new THREE.Group();
        leg.position.set(sx * 0.42, 0.95, sz * 0.68);
        leg.add(this.boxMesh(0.24, 0.95, 0.3, M.jaguarFur, 0, -0.47, 0));
        leg.add(this.boxMesh(0.3, 0.18, 0.42, M.jaguarFur, 0, -0.92, 0.05));
        body.add(leg);
        legs.push(leg);
      }
    }

    const tail = [];
    let parent = body;
    for (let i = 0; i < 3; i++) {
      const pivot = new THREE.Group();
      pivot.position.set(0, 1.1, i === 0 ? -1.0 : -0.55);
      pivot.add(this.boxMesh(0.16, 0.16, 0.65, M.jaguarFur, 0, 0, -0.3));
      parent.add(pivot);
      parent = pivot;
      tail.push(pivot);
    }

    return { group, parts: { kind: 'jaguar', body, legs, tail } };
  }

  createBirdFlock() {
    const M = this.materials;
    const group = new THREE.Group();
    const count = 14;
    const mesh = new THREE.InstancedMesh(this.box, M.bird, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    group.add(mesh);

    const offsets = [];
    for (let i = 0; i < count; i++) {
      offsets.push({
        angle: (i / count) * Math.PI * 2,
        radius: 1.2 + (i % 5) * 0.7,
        phase: Math.random() * Math.PI * 2,
        height: randRange(-0.6, 0.9)
      });
    }

    return { group, parts: { kind: 'birds', mesh, count, offsets } };
  }

  createShadowCrawler() {
    const M = this.materials;
    const group = new THREE.Group();

    const body = new THREE.Group();
    group.add(body);
    body.add(this.boxMesh(1.3, 0.55, 2.0, M.shadow, 0, 0.5, 0));
    body.add(this.boxMesh(0.72, 0.62, 0.8, M.shadow, 0, 0.55, 1.15));
    body.add(this.boxMesh(0.2, 0.2, 0.12, M.shadowEye, -0.22, 0.65, 1.58));
    body.add(this.boxMesh(0.2, 0.2, 0.12, M.shadowEye, 0.22, 0.65, 1.58));

    const legs = [];
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const leg = new THREE.Group();
        leg.position.set(sx * 0.62, 0.5, -0.7 + i * 0.7);
        leg.rotation.z = sx * 0.35;
        leg.add(this.boxMesh(0.12, 1.0, 0.14, M.shadow, 0, -0.45, 0));
        body.add(leg);
        legs.push(leg);
      }
    }

    return { group, parts: { kind: 'crawler', body, legs } };
  }

  // -------------------------------------------------------------------------
  // Update loop & AI
  // -------------------------------------------------------------------------
  removeEntity(e) {
    this.scene.remove(e.group);
    if (e.parts && e.parts.mesh && e.parts.mesh.dispose) e.parts.mesh.dispose();
  }

  update(dt, playerPos, isCrouching = false, camera = null) {
    this.time += dt;
    this.spawnTimer -= dt;
    let nearestApex = Infinity;

    for (let i = this.entities.length - 1; i >= 0; i--) {
      const e = this.entities[i];
      const dist = Math.hypot(
        playerPos.x - e.group.position.x,
        playerPos.z - e.group.position.z
      );

      if (dist > 92) {
        this.removeEntity(e);
        this.entities.splice(i, 1);
        continue;
      }

      this.updateEntity(e, dt, playerPos, isCrouching, camera, dist);
      if (e.apex) nearestApex = Math.min(nearestApex, dist);
    }

    if (this.spawnTimer <= 0) {
      this.populateAround(playerPos, false);
      this.spawnTimer = 1.2;
    }

    return nearestApex;
  }

  moveToward(e, tx, tz, speed, dt, turnRate = 3) {
    const dx = tx - e.group.position.x;
    const dz = tz - e.group.position.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 0.05) return 0;

    const desired = Math.atan2(dx, dz);
    const delta = wrapAngle(desired - e.group.rotation.y);
    e.group.rotation.y += delta * Math.min(1, dt * turnRate);

    const step = Math.min(distance, speed * dt);
    e.group.position.x += Math.sin(e.group.rotation.y) * step;
    e.group.position.z += Math.cos(e.group.rotation.y) * step;
    return delta;
  }

  updateEntity(e, dt, playerPos, isCrouching, camera, dist) {
    switch (e.type) {
      case 'bloop': this.updateBloop(e, dt, playerPos, isCrouching, dist); break;
      case 'siren': this.updateSiren(e, dt, playerPos, isCrouching, camera, dist); break;
      case 'catnip': this.updateCatnip(e, dt, playerPos, isCrouching, camera, dist); break;
      case 'shark': this.updateShark(e, dt, playerPos, dist); break;
      case 'whale': this.updateWhale(e, dt); break;
      case 'octopus': this.updateOctopus(e, dt); break;
      case 'starfish': this.updateStarfish(e, dt); break;
      case 'fishschool': this.updateFishSchool(e, dt, playerPos, dist); break;
      case 'croc': this.updateCroc(e, dt, playerPos, dist); break;
      case 'jaguar': this.updateJaguar(e, dt, playerPos, dist); break;
      case 'birds': this.updateBirds(e, dt, playerPos); break;
      case 'crawler': this.updateCrawler(e, dt, playerPos, dist); break;
    }
  }

  updateBloop(e, dt, playerPos, isCrouching, dist) {
    const p = e.parts;
    const t = this.time;
    const chasing = dist < (isCrouching ? 15 : 30);

    let tx;
    let tz;
    if (chasing) {
      tx = playerPos.x;
      tz = playerPos.z;
    } else {
      const a = t * 0.14 + e.phase;
      tx = e.center.x + Math.cos(a) * e.radius;
      tz = e.center.z + Math.sin(a) * e.radius;
    }

    const yawDelta = this.moveToward(e, tx, tz, chasing ? 3.5 : 1.25, dt, chasing ? 4.2 : 2.0);
    e.group.position.y = e.baseY + Math.sin(t * 1.4 + e.phase) * 0.9;

    p.body.rotation.x = Math.sin(t * 1.2 + e.phase) * 0.06;
    p.bank += (clamp(yawDelta * 1.4, -0.38, 0.38) - p.bank) * Math.min(1, dt * 3);
    p.body.rotation.z = p.bank;

    for (let i = 0; i < p.tailPivots.length; i++) {
      const phase = t * 2.0 - i * 0.5 + e.phase;
      p.tailPivots[i].rotation.y = Math.sin(phase) * (0.14 + i * 0.035);
      p.tailPivots[i].rotation.x = Math.sin(phase * 0.5 + i) * 0.04;
    }

    let jawTarget = 0.06 + Math.max(0, Math.sin(t * 1.4 + e.phase)) * 0.06;
    if (chasing) {
      const snap = Math.max(0, Math.sin(t * 9.5 + e.phase));
      jawTarget = snap * snap * 0.7 + 0.05;
    }
    p.jawPivot.rotation.x += (jawTarget - p.jawPivot.rotation.x) * Math.min(1, dt * 10);
    this.materials.eyeCyan.emissiveIntensity = 4.5 + Math.sin(t * 3.2) * 0.15 + (chasing ? 0.8 : 0);
  }

  updateSiren(e, dt, playerPos, isCrouching, camera, dist) {
    const p = e.parts;
    const t = this.time;
    const chasing = dist < (isCrouching ? 13 : 26);

    let tx;
    let tz;
    if (chasing) {
      tx = playerPos.x;
      tz = playerPos.z;
    } else {
      const a = t * 0.08 + e.phase;
      tx = e.center.x + Math.cos(a) * e.radius;
      tz = e.center.z + Math.sin(a) * e.radius;
    }
    this.moveToward(e, tx, tz, chasing ? 3.0 : 1.2, dt, chasing ? 3.2 : 1.6);
    e.group.position.y = this.groundHeight(e.group.position.x, e.group.position.z);

    const stride = t * (chasing ? 3.2 : 1.4) + e.phase;
    const amp = chasing ? 0.55 : 0.32;
    p.legPivots[0].rotation.x = Math.sin(stride) * amp;
    p.legPivots[1].rotation.x = -Math.sin(stride) * amp;
    p.kneePivots[0].rotation.x = Math.max(0, -Math.sin(stride)) * 0.9;
    p.kneePivots[1].rotation.x = Math.max(0, Math.sin(stride)) * 0.9;
    p.torso.position.y = 7.0 + Math.abs(Math.sin(stride)) * 0.16;

    const hunchTarget = 0.14 + (chasing ? 0.14 : 0);
    p.torso.rotation.x += (hunchTarget - p.torso.rotation.x) * Math.min(1, dt * 2);

    p.armPivots[0].rotation.x = -Math.sin(stride) * 0.35;
    p.armPivots[1].rotation.x = Math.sin(stride) * 0.35;
    p.armPivots[0].rotation.z = 0.08 + Math.sin(t * 1.1 + e.phase) * 0.05;
    p.armPivots[1].rotation.z = -0.08 - Math.sin(t * 1.1 + e.phase + 0.5) * 0.05;
    p.elbowPivots[0].rotation.x = 0.1 + Math.max(0, Math.sin(stride)) * 0.3;
    p.elbowPivots[1].rotation.x = 0.1 + Math.max(0, -Math.sin(stride)) * 0.3;

    if (chasing) {
      const rel = wrapAngle(
        Math.atan2(playerPos.x - e.group.position.x, playerPos.z - e.group.position.z) - e.group.rotation.y
      );
      const eyeY = camera ? camera.position.y : playerPos.y + 1.6;
      const sirenWorldY = e.group.position.y + 12.1 + 2.7;
      const pitch = Math.atan2(eyeY - sirenWorldY, Math.max(0.001, dist));

      p.headRig.rotation.x += (pitch * 0.8 - p.headRig.rotation.x) * Math.min(1, dt * 4);
      p.headRig.rotation.y += (clamp(rel, -0.5, 0.5) - p.headRig.rotation.y) * Math.min(1, dt * 4);
      p.sirenL.rotation.y *= 0.9;
      p.sirenR.rotation.y *= 0.9;
    } else {
      p.headRig.rotation.x += (0.05 - p.headRig.rotation.x) * Math.min(1, dt * 1.5);
      p.headRig.rotation.y = Math.sin(t * 0.5 + e.phase) * 0.28;
      p.sirenL.rotation.y = Math.sin(t * 1.2 + e.phase) * 0.25;
      p.sirenR.rotation.y = -Math.sin(t * 1.2 + e.phase) * 0.25;
    }
  }

  updateCatnip(e, dt, playerPos, isCrouching, camera, dist) {
    const p = e.parts;
    const t = this.time;
    const chasing = dist < (isCrouching ? 11 : 24);

    let tx;
    let tz;
    if (chasing) {
      tx = playerPos.x;
      tz = playerPos.z;
    } else {
      const a = t * 0.16 + e.phase;
      tx = e.center.x + Math.cos(a) * e.radius;
      tz = e.center.z + Math.sin(a) * e.radius;
    }
    this.moveToward(e, tx, tz, chasing ? 3.3 : 1.3, dt, chasing ? 4.0 : 2.0);
    e.group.position.y = this.groundHeight(e.group.position.x, e.group.position.z);

    p.crouch += ((chasing ? 1 : 0) - p.crouch) * Math.min(1, dt * 3);
    const crouch = p.crouch;
    const stride = t * (chasing ? 4.5 : 2.0) + e.phase;

    p.legs[0].rotation.x = Math.sin(stride) * 0.5 * (0.4 + 0.6 * crouch);
    p.legs[1].rotation.x = -Math.sin(stride) * 0.5 * (0.4 + 0.6 * crouch);
    p.chest.position.y = 3.1 - crouch * 0.5 + Math.abs(Math.sin(stride)) * 0.1;
    p.chest.rotation.x = crouch * 0.3;

    const armPhase = t * (chasing ? 5.5 : 3.0) + e.phase;
    const swing = 0.15 + crouch * 0.2;
    p.shoulders[0].rotation.z = 0.18 + Math.sin(armPhase) * swing;
    p.shoulders[1].rotation.z = -0.18 - Math.sin(armPhase + 0.7) * swing;
    p.shoulders[0].rotation.x = -0.15 + Math.cos(armPhase) * 0.2;
    p.shoulders[1].rotation.x = -0.15 + Math.cos(armPhase + 0.7) * 0.2;

    const stretch = 1 + Math.sin(armPhase * 1.6) * 0.14;
    for (const seg of p.armSegs) seg.scale.y = stretch;

    p.elbows[0].rotation.z = Math.sin(armPhase + 1.1) * 0.45;
    p.elbows[1].rotation.z = -Math.sin(armPhase + 1.8) * 0.45;

    const rel = wrapAngle(
      Math.atan2(playerPos.x - e.group.position.x, playerPos.z - e.group.position.z) - e.group.rotation.y
    );
    const eyeY = camera ? camera.position.y : playerPos.y + 1.6;
    const dy = eyeY - (e.group.position.y + 6.9);

    const tiltTarget = clamp(rel * 0.9, -0.45, 0.45) + Math.sin(t * 0.9 + e.phase) * 0.04;
    p.headPivot.rotation.z += (tiltTarget - p.headPivot.rotation.z) * Math.min(1, dt * 3);
    p.headPivot.rotation.x += (clamp(-dy * 0.06, -0.35, 0.35) - p.headPivot.rotation.x) * Math.min(1, dt * 3);
    p.headPivot.rotation.y = clamp(rel * 0.4, -0.3, 0.3);
  }

  updateShark(e, dt, playerPos, dist) {
    const p = e.parts;
    const t = this.time;
    const hunting = dist < 18;
    const center = hunting ? playerPos : e.center;
    const radius = hunting ? Math.max(5, e.radius * 0.7) : e.radius;

    e.orbit += dt * (hunting ? 1.05 : 0.4);
    const tx = center.x + Math.cos(e.orbit) * radius;
    const tz = center.z + Math.sin(e.orbit) * radius;
    this.moveToward(e, tx, tz, hunting ? 2.6 : 1.5, dt, 3.2);

    e.group.position.y = e.baseY + Math.sin(t * 1.5 + e.phase) * 0.55;
    p.tailPivot.rotation.y = Math.sin(t * 6 + e.phase) * 0.55;
    p.finL.rotation.z = -0.35 + Math.sin(t * 3 + e.phase) * 0.12;
    p.finR.rotation.z = 0.35 - Math.sin(t * 3 + e.phase) * 0.12;
    p.body.rotation.z = Math.sin(t * 1.1 + e.phase) * 0.08;
  }

  updateWhale(e, dt) {
    const p = e.parts;
    const t = this.time;
    e.orbit += dt * 0.12;
    const tx = e.center.x + Math.cos(e.orbit) * e.radius;
    const tz = e.center.z + Math.sin(e.orbit) * e.radius;
    this.moveToward(e, tx, tz, 1.0, dt, 1.2);

    e.group.position.y = e.baseY + Math.sin(t * 0.7 + e.phase) * 0.7;
    p.tailPivot.rotation.x = Math.sin(t * 1.1 + e.phase) * 0.35;
    p.finL.rotation.z = -0.28 + Math.sin(t * 0.8 + e.phase) * 0.1;
    p.finR.rotation.z = 0.28 - Math.sin(t * 0.8 + e.phase) * 0.1;
    p.body.rotation.x = Math.sin(t * 0.6 + e.phase) * 0.04;
  }

  updateOctopus(e, dt) {
    const p = e.parts;
    const t = this.time;
    e.orbit += dt * 0.15;
    const tx = e.center.x + Math.cos(e.orbit) * e.radius;
    const tz = e.center.z + Math.sin(e.orbit) * e.radius;
    this.moveToward(e, tx, tz, 0.4, dt, 0.8);

    e.group.position.y = e.baseY + Math.sin(t * 0.9 + e.phase) * 0.1;
    for (let ti = 0; ti < p.tentacles.length; ti++) {
      const chain = p.tentacles[ti];
      for (let s = 0; s < chain.length; s++) {
        const phase = t * 1.7 + ti * 0.9 + s * 0.6;
        chain[s].rotation.x = 0.2 + Math.sin(phase) * (0.18 + s * 0.09);
        chain[s].rotation.y = Math.sin(phase * 0.8 + ti) * 0.16;
      }
    }
  }

  updateStarfish(e, dt) {
    const t = this.time;
    const s = 1 + Math.sin(t * 0.7 + e.phase) * 0.035;
    e.parts.body.scale.set(s, 1, s);
    e.group.rotation.y = e.phase + Math.sin(t * 0.15 + e.phase) * 0.1;
  }

  updateFishSchool(e, dt, playerPos, dist) {
    const p = e.parts;
    const t = this.time;
    e.orbit += dt * 0.12;
    const tx = e.center.x + Math.cos(e.orbit) * e.radius;
    const tz = e.center.z + Math.sin(e.orbit) * e.radius;
    this.moveToward(e, tx, tz, 0.9, dt, 1.2);
    e.group.position.y = e.baseY + Math.sin(t * 0.8 + e.phase) * 0.4;

    const targetScatter = dist < 7 ? 1 : 0;
    e.scatter += (targetScatter - e.scatter) * Math.min(1, dt * (dist < 7 ? 4 : 0.8));

    const awayX = e.group.position.x - playerPos.x;
    const awayZ = e.group.position.z - playerPos.z;
    const awayLen = Math.max(0.001, Math.hypot(awayX, awayZ));

    const mesh = p.mesh;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3(0.22, 0.12, 0.5);
    const euler = new THREE.Euler();

    for (let i = 0; i < p.count; i++) {
      const o = p.offsets[i];
      const ang = t * 1.4 + o.angle + Math.sin(t * 0.7 + o.phase) * 0.18;
      const radius = o.radius * (1 + e.scatter * 2.2);
      const x = Math.cos(ang) * radius + (awayX / awayLen) * e.scatter * 2.4;
      const z = Math.sin(ang) * radius * 0.7 + (awayZ / awayLen) * e.scatter * 2.4;
      const y = Math.sin(t * 2.2 + o.phase) * 0.28;

      pos.set(x, y, z);
      euler.set(0, -ang, o.tilt);
      q.setFromEuler(euler);
      m.compose(pos, q, scale);
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  updateCroc(e, dt, playerPos, dist) {
    const p = e.parts;
    const t = this.time;
    const hunting = dist < 12;

    let tx;
    let tz;
    if (hunting) {
      tx = playerPos.x;
      tz = playerPos.z;
    } else {
      const a = t * 0.1 + e.phase;
      tx = e.center.x + Math.cos(a) * e.radius;
      tz = e.center.z + Math.sin(a) * e.radius;
    }
    this.moveToward(e, tx, tz, hunting ? 1.8 : 0.8, dt, 2.2);
    e.group.position.y = this.groundHeight(e.group.position.x, e.group.position.z) + 0.35;

    p.tail[0].rotation.y = Math.sin(t * 3 + e.phase) * 0.35;
    p.tail[1].rotation.y = Math.sin(t * 3 - 0.6 + e.phase) * 0.4;
    for (let i = 0; i < p.legs.length; i++) {
      p.legs[i].rotation.x = Math.sin(t * 4 + i * Math.PI / 2 + e.phase) * 0.35;
    }
    p.body.rotation.z = Math.sin(t * 1.5 + e.phase) * 0.04;
  }

  updateJaguar(e, dt, playerPos, dist) {
    const p = e.parts;
    const t = this.time;
    const stalking = dist < 20;

    let tx;
    let tz;
    if (stalking) {
      tx = playerPos.x;
      tz = playerPos.z;
    } else {
      const a = t * 0.16 + e.phase;
      tx = e.center.x + Math.cos(a) * e.radius;
      tz = e.center.z + Math.sin(a) * e.radius;
    }

    const speed = stalking ? (dist < 7 ? 1.2 : 1.9) : 0.9;
    this.moveToward(e, tx, tz, speed, dt, 3);
    e.group.position.y = this.groundHeight(e.group.position.x, e.group.position.z);

    const stride = t * (stalking ? 3.4 : 1.8) + e.phase;
    for (let i = 0; i < p.legs.length; i++) {
      p.legs[i].rotation.x = Math.sin(stride + (i % 2) * Math.PI + (i > 1 ? Math.PI : 0)) * 0.5;
    }
    for (let i = 0; i < p.tail.length; i++) {
      p.tail[i].rotation.y = Math.sin(t * 1.4 - i * 0.6 + e.phase) * 0.25;
    }
    p.body.position.y = 1.0 + Math.abs(Math.sin(stride)) * 0.05;
  }

  updateBirds(e, dt, playerPos) {
    const p = e.parts;
    const t = this.time;
    e.orbit += dt * 0.25;

    const cx = playerPos.x + Math.cos(e.orbit) * e.radius;
    const cz = playerPos.z + Math.sin(e.orbit) * e.radius;
    e.group.position.x += (cx - e.group.position.x) * Math.min(1, dt * 0.5);
    e.group.position.z += (cz - e.group.position.z) * Math.min(1, dt * 0.5);
    const birdY = this.groundHeight(playerPos.x, playerPos.z) + 12 + Math.sin(t * 0.9 + e.phase) * 0.8;
    e.group.position.y += (birdY - e.group.position.y) * Math.min(1, dt * 0.5);

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3(0.75, 0.08, 0.3);
    const euler = new THREE.Euler();

    for (let i = 0; i < p.count; i++) {
      const o = p.offsets[i];
      const ang = t * 1.2 + o.angle;
      const flap = Math.sin(t * 12 + o.phase) * 0.9;
      pos.set(Math.cos(ang) * o.radius, o.height + Math.sin(t * 2 + o.phase) * 0.2, Math.sin(ang) * o.radius);
      euler.set(0, -ang, flap);
      q.setFromEuler(euler);
      m.compose(pos, q, scale);
      p.mesh.setMatrixAt(i, m);
    }
    p.mesh.instanceMatrix.needsUpdate = true;
  }

  updateCrawler(e, dt, playerPos, dist) {
    const p = e.parts;
    const t = this.time;
    const hunting = dist < 26;

    let tx;
    let tz;
    if (hunting) {
      tx = playerPos.x;
      tz = playerPos.z;
    } else {
      const a = t * 0.2 + e.phase;
      tx = e.center.x + Math.cos(a) * e.radius;
      tz = e.center.z + Math.sin(a) * e.radius;
    }
    this.moveToward(e, tx, tz, hunting ? 2.6 : 1.2, dt, 3.5);
    e.group.position.y = this.groundHeight(e.group.position.x, e.group.position.z) + 0.55;

    p.body.position.y = 0.5 + Math.abs(Math.sin(t * 4 + e.phase)) * 0.08;
    for (let i = 0; i < p.legs.length; i++) {
      p.legs[i].rotation.x = Math.sin(t * 7 + i * 1.2 + e.phase) * 0.5;
      p.legs[i].rotation.z = (i % 2 === 0 ? 1 : -1) * 0.35;
    }
    p.body.rotation.y = Math.sin(t * 2 + e.phase) * 0.06;
  }
}
