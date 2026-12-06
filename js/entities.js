import * as THREE from 'three';

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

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

export class MythicEntities {
  constructor(scene) {
    this.scene = scene;
    this.activeEntity = null;
    this.biome = 'sea';
    this.time = 0;
    this.parts = {};
  }

  clear() {
    if (this.activeEntity) {
      this.scene.remove(this.activeEntity);
      this.activeEntity = null;
    }
    this.parts = {};
  }

  spawnForBiome(biome) {
    this.clear();
    this.biome = biome;

    if (biome === 'sea') {
      this.activeEntity = this.createTheBloop();
      this.activeEntity.position.set(16, 4, -18);
    } else if (biome === 'jungle') {
      this.activeEntity = this.createCatnip();
      this.activeEntity.position.set(-15, 0.1, -16);
    } else {
      this.activeEntity = this.createSirenHead();
      this.activeEntity.position.set(15, 0.05, -18);
    }

    this.scene.add(this.activeEntity);
  }

  // 1. THE BLOOP: Colossal deep-sea leviathan with a segmented spine
  createTheBloop() {
    const group = new THREE.Group();
    const body = new THREE.Group();
    group.add(body);

    const skinMat = new THREE.MeshStandardMaterial({ color: 0x0f293a, roughness: 0.38, metalness: 0.28 });
    const bellyMat = new THREE.MeshStandardMaterial({ color: 0x143546, roughness: 0.52, metalness: 0.15 });
    const jawMat = new THREE.MeshStandardMaterial({ color: 0x1e1b2e, roughness: 0.65 });
    const toothMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.5 });
    const eyeMat = makeGlowMaterial(0x38bdf8, 5);

    // Giant leviathan head & torso
    const head = new THREE.Mesh(new THREE.BoxGeometry(6.5, 5.2, 8.5), skinMat);
    head.position.set(0, 3, 0);
    body.add(head);

    // Heavy brow ridges above the abyssal eyes
    const browGeo = new THREE.BoxGeometry(2.3, 0.8, 0.9);
    const browL = new THREE.Mesh(browGeo, skinMat);
    browL.position.set(-1.9, 4.95, 3.35);
    const browR = browL.clone();
    browR.position.x = 1.9;
    body.add(browL, browR);

    // Hinged lower jaw with a row of teeth
    const jawPivot = new THREE.Group();
    jawPivot.position.set(0, 1.3, -2.2);
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.4, 6.2), jawMat);
    jaw.position.set(0, -0.5, 3.4);
    jawPivot.add(jaw);

    const toothGeo = new THREE.BoxGeometry(0.42, 0.75, 0.42);
    for (let i = 0; i < 7; i++) {
      const tooth = new THREE.Mesh(toothGeo, toothMat);
      tooth.position.set(-2.1 + i * 0.7, 0.3, 6.35);
      jawPivot.add(tooth);
    }
    body.add(jawPivot);

    // Glowing abyssal eyes
    const eyeGeo = new THREE.BoxGeometry(0.9, 0.9, 0.4);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-2.0, 4.3, 4.32);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(2.0, 4.3, 4.32);
    body.add(eyeL, eyeR);

    // Segmented, undulating tail chain
    const tailPivots = [];
    let parent = body;
    const segLen = 2.7;
    for (let i = 0; i < 6; i++) {
      const pivot = new THREE.Group();
      pivot.position.set(0, i === 0 ? 2.4 : 0, i === 0 ? -4.1 : -segLen);

      const w = Math.max(0.7, 4.6 - i * 0.6);
      const h = Math.max(0.6, 3.9 - i * 0.42);
      const seg = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, segLen + 0.25),
        i % 2 === 0 ? skinMat : bellyMat
      );
      seg.position.set(0, 0, -segLen / 2);
      pivot.add(seg);

      parent.add(pivot);
      parent = pivot;
      tailPivots.push(pivot);
    }

    const tailFin = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.7, 3.0), skinMat);
    tailFin.position.set(0, 0, -segLen - 1.1);
    tailFin.rotation.x = 0.08;
    parent.add(tailFin);

    this.parts = { kind: 'bloop', body, head, jawPivot, tailPivots, eyeMat, bank: 0 };
    return group;
  }

  // 2. SIREN HEAD: ~15 block tall articulated horror with rotating megaphones
  createSirenHead() {
    const group = new THREE.Group();

    const rustSkin = new THREE.MeshStandardMaterial({
      color: 0x3b1d14,
      roughness: 0.85,
      metalness: 0.3,
      emissive: 0x1c0a05,
      emissiveIntensity: 0.35
    });
    const boneMat = new THREE.MeshStandardMaterial({
      color: 0x55402f,
      roughness: 0.75,
      metalness: 0.2,
      emissive: 0x140b06,
      emissiveIntensity: 0.25
    });
    const sirenMat = new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.35, metalness: 0.8 });
    const sirenGlow = makeGlowMaterial(0xef4444, 2.5);

    // Articulated legs: hip -> upper leg -> knee -> lower leg -> foot
    const legPivots = [];
    const kneePivots = [];
    for (const side of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(side * 0.9, 7.0, 0);
      group.add(hip);

      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.55, 3.5, 0.55), rustSkin);
      upper.position.y = -1.75;
      hip.add(upper);

      const knee = new THREE.Group();
      knee.position.y = -3.5;
      hip.add(knee);

      const lower = new THREE.Mesh(new THREE.BoxGeometry(0.48, 3.5, 0.48), boneMat);
      lower.position.y = -1.75;
      knee.add(lower);

      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.3, 1.25), rustSkin);
      foot.position.set(0, -3.5, 0.3);
      knee.add(foot);

      legPivots.push(hip);
      kneePivots.push(knee);
    }

    // Hunched torso
    const torso = new THREE.Group();
    torso.position.y = 7.0;
    group.add(torso);

    const chest = new THREE.Mesh(new THREE.BoxGeometry(2.1, 4.5, 0.9), rustSkin);
    chest.position.y = 2.25;
    torso.add(chest);

    const ribGeo = new THREE.BoxGeometry(2.5, 0.18, 1.05);
    for (let i = 0; i < 4; i++) {
      const rib = new THREE.Mesh(ribGeo, boneMat);
      rib.position.set(0, 0.9 + i * 0.85, 0);
      torso.add(rib);
    }

    // Long swaying arms with elbows
    const armPivots = [];
    const elbowPivots = [];
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 1.25, 4.3, 0.15);
      torso.add(shoulder);

      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.4, 0.45), rustSkin);
      upper.position.y = -1.7;
      shoulder.add(upper);

      const elbow = new THREE.Group();
      elbow.position.y = -3.4;
      shoulder.add(elbow);

      const fore = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3.4, 0.4), boneMat);
      fore.position.y = -1.7;
      elbow.add(fore);

      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.5, 0.55), rustSkin);
      hand.position.y = -3.5;
      elbow.add(hand);

      armPivots.push(shoulder);
      elbowPivots.push(elbow);
    }

    // Head rig: pole + dual megaphone sirens (tops out well above 14 blocks)
    const headRig = new THREE.Group();
    headRig.position.y = 5.1; // world y ~12.1 relative to root
    torso.add(headRig);

    const pole = new THREE.Mesh(new THREE.BoxGeometry(0.5, 3.0, 0.5), sirenMat);
    pole.position.y = 1.2;
    headRig.add(pole);

    const sirenL = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.2, 1.4), sirenMat);
    sirenL.position.set(-1.0, 2.8, 0.15);
    headRig.add(sirenL);

    const sirenR = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.2, 1.4), sirenMat);
    sirenR.position.set(1.0, 2.6, 0.15);
    headRig.add(sirenR);

    const glowL = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.55, 0.08), sirenGlow);
    glowL.position.set(-1.0, 2.8, 0.86);
    headRig.add(glowL);

    const glowR = glowL.clone();
    glowR.position.set(1.0, 2.6, 0.86);
    headRig.add(glowR);

    this.parts = {
      kind: 'siren',
      torso,
      headRig,
      sirenL,
      sirenR,
      legPivots,
      kneePivots,
      armPivots,
      elbowPivots
    };
    return group;
  }

  // 3. CATNIP / CARTOON CAT: rubber-hose stalker with head-tilt tracking
  createCatnip() {
    const group = new THREE.Group();

    const furMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0c, roughness: 0.9 });
    const gloveMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
    const eyeMat = makeGlowMaterial(0xfacc15, 5);
    const grinMat = makeGlowMaterial(0xef4444, 3);

    // Legs
    const legs = [];
    for (const side of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(side * 0.62, 3.2, 0);
      group.add(hip);

      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.2, 0.45), furMat);
      leg.position.y = -1.6;
      hip.add(leg);

      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.35, 1.05), furMat);
      foot.position.set(0, -3.25, 0.18);
      hip.add(foot);

      legs.push(hip);
    }

    // Chest (lowers when stalking)
    const chest = new THREE.Group();
    chest.position.y = 3.1;
    group.add(chest);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.8, 1.0), furMat);
    torso.position.y = 1.4;
    chest.add(torso);

    // Oversized head on a neck pivot for eerie tilting
    const headPivot = new THREE.Group();
    headPivot.position.y = 2.8;
    chest.add(headPivot);

    const head = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.0, 1.9), furMat);
    head.position.y = 1.0;
    headPivot.add(head);

    const earGeo = new THREE.BoxGeometry(0.6, 0.9, 0.4);
    const lEar = new THREE.Mesh(earGeo, furMat);
    lEar.position.set(-0.75, 2.2, 0);
    const rEar = new THREE.Mesh(earGeo, furMat);
    rEar.position.set(0.75, 2.2, 0);
    headPivot.add(lEar, rEar);

    const eyeGeo = new THREE.BoxGeometry(0.45, 0.45, 0.1);
    const lEye = new THREE.Mesh(eyeGeo, eyeMat);
    lEye.position.set(-0.5, 1.15, 0.98);
    const rEye = new THREE.Mesh(eyeGeo, eyeMat);
    rEye.position.set(0.5, 1.15, 0.98);
    headPivot.add(lEye, rEye);

    const smile = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.35, 0.1), grinMat);
    smile.position.set(0, 0.45, 0.98);
    headPivot.add(smile);

    // Rubber-hose arms with elbows and oversized gloves
    const shoulders = [];
    const elbows = [];
    const armSegs = [];
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 1.0, 2.4, 0.2);
      chest.add(shoulder);

      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.38, 1.9, 0.38), furMat);
      upper.position.y = -0.95;
      shoulder.add(upper);

      const elbow = new THREE.Group();
      elbow.position.y = -1.9;
      shoulder.add(elbow);

      const fore = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.9, 0.34), furMat);
      fore.position.y = -0.95;
      elbow.add(fore);

      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.66, 0.66), gloveMat);
      hand.position.y = -1.95;
      elbow.add(hand);

      shoulders.push(shoulder);
      elbows.push(elbow);
      armSegs.push(upper, fore);
    }

    this.parts = {
      kind: 'cat',
      chest,
      torso,
      headPivot,
      legs,
      shoulders,
      elbows,
      armSegs,
      crouch: 0
    };
    return group;
  }

  update(dt, playerPos, isCrouching, camera) {
    if (!this.activeEntity) return Infinity;
    this.time += dt;

    const t = this.time;
    const p = this.parts;
    const entPos = this.activeEntity.position;

    const dx = playerPos.x - entPos.x;
    const dz = playerPos.z - entPos.z;
    const dist = Math.hypot(dx, dz);

    // Detection radius shrinks if player sneaks (Ctrl/C)
    const aggroRange = isCrouching ? 11 : 24;
    const chasing = dist < aggroRange;

    let desiredYaw = chasing || dist < 7 ? Math.atan2(dx, dz) : t * 0.3;
    const yawDelta = wrapAngle(desiredYaw - this.activeEntity.rotation.y);

    if (dist > 4.5) {
      const speed = chasing
        ? (this.biome === 'sea' ? 3.6 : this.biome === 'grunge' ? 3.1 : 3.3)
        : 1.25;

      entPos.x += Math.sin(desiredYaw) * speed * dt;
      entPos.z += Math.cos(desiredYaw) * speed * dt;
      entPos.x = clamp(entPos.x, -18, 18);
      entPos.z = clamp(entPos.z, -18, 18);
    }

    this.activeEntity.rotation.y += yawDelta * Math.min(1, dt * (chasing ? 4.5 : 2.2));

    if (p.kind === 'bloop') {
      this.updateBloop(dt, t, chasing, yawDelta);
    } else if (p.kind === 'siren') {
      this.updateSiren(dt, t, chasing, dist, playerPos, camera);
    } else {
      this.updateCat(dt, t, chasing, playerPos, camera);
    }

    return dist;
  }

  updateBloop(dt, t, chasing, yawDelta) {
    const p = this.parts;
    const ent = this.activeEntity;

    // Heavy body pitch + rolling bank when turning
    ent.position.y = 4.2 + Math.sin(t * 1.6) * 1.0;
    p.body.rotation.x = Math.sin(t * 1.3) * 0.06;

    const bankTarget = clamp(yawDelta * 1.6, -0.4, 0.4);
    p.bank += (bankTarget - p.bank) * Math.min(1, dt * 3);
    p.body.rotation.z = p.bank;

    // Travelling wave down the segmented spine/tail
    for (let i = 0; i < p.tailPivots.length; i++) {
      const phase = t * 2.1 - i * 0.55;
      p.tailPivots[i].rotation.y = Math.sin(phase) * (0.14 + i * 0.035);
      p.tailPivots[i].rotation.x = Math.sin(phase * 0.5 + i) * 0.04;
    }

    // Rhythmic jaw snaps inside aggro range, idle breath otherwise
    let jawTarget;
    if (chasing) {
      const snap = Math.max(0, Math.sin(t * 9.5));
      jawTarget = snap * snap * 0.7 + 0.05;
    } else {
      jawTarget = 0.06 + Math.max(0, Math.sin(t * 1.4)) * 0.06;
    }
    p.jawPivot.rotation.x += (jawTarget - p.jawPivot.rotation.x) * Math.min(1, dt * 10);

    // Abyssal eyes pulse brighter as it closes in
    const pulse = 0.9 + Math.sin(t * 3.2) * 0.15 + (chasing ? 0.6 : 0);
    p.eyeMat.emissiveIntensity = 3.6 + pulse;
  }

  updateSiren(dt, t, chasing, dist, playerPos, camera) {
    const p = this.parts;

    const strideSpeed = chasing ? 3.2 : 1.4;
    const stride = t * strideSpeed;
    const amp = chasing ? 0.55 : 0.32;

    // Hip / knee stride cycle
    p.legPivots[0].rotation.x = Math.sin(stride) * amp;
    p.legPivots[1].rotation.x = -Math.sin(stride) * amp;
    p.kneePivots[0].rotation.x = Math.max(0, -Math.sin(stride)) * 0.9;
    p.kneePivots[1].rotation.x = Math.max(0, Math.sin(stride)) * 0.9;

    // Heavy gait bob
    p.torso.position.y = 7.0 + Math.abs(Math.sin(stride)) * 0.16;

    // Torso hunching, deeper when chasing
    const hunchTarget = 0.14 + (chasing ? 0.14 : 0);
    p.torso.rotation.x += (hunchTarget - p.torso.rotation.x) * Math.min(1, dt * 2);

    // Swaying long arms counter-swing the legs
    p.armPivots[0].rotation.x = -Math.sin(stride) * 0.35;
    p.armPivots[1].rotation.x = Math.sin(stride) * 0.35;
    p.armPivots[0].rotation.z = 0.08 + Math.sin(t * 1.1) * 0.05;
    p.armPivots[1].rotation.z = -0.08 - Math.sin(t * 1.1 + 0.5) * 0.05;
    p.elbowPivots[0].rotation.x = 0.1 + Math.max(0, Math.sin(stride)) * 0.3;
    p.elbowPivots[1].rotation.x = 0.1 + Math.max(0, -Math.sin(stride)) * 0.3;

    // Megaphone head tilts toward the player while hunting
    if (chasing) {
      const rel = wrapAngle(
        Math.atan2(playerPos.x - this.activeEntity.position.x, playerPos.z - this.activeEntity.position.z) -
        this.activeEntity.rotation.y
      );
      const eyeY = camera ? camera.position.y : playerPos.y + 1.6;
      const sirenWorldY = this.activeEntity.position.y + 12.1 + 2.7;
      const pitch = Math.atan2(eyeY - sirenWorldY, Math.max(0.001, dist));

      p.headRig.rotation.x += (pitch * 0.8 - p.headRig.rotation.x) * Math.min(1, dt * 4);
      p.headRig.rotation.y += (clamp(rel, -0.5, 0.5) - p.headRig.rotation.y) * Math.min(1, dt * 4);

      p.sirenL.rotation.y *= 0.9;
      p.sirenR.rotation.y *= 0.9;
    } else {
      p.headRig.rotation.x += (0.05 - p.headRig.rotation.x) * Math.min(1, dt * 1.5);
      p.headRig.rotation.y = Math.sin(t * 0.5) * 0.28;
      p.sirenL.rotation.y = Math.sin(t * 1.2) * 0.25;
      p.sirenR.rotation.y = -Math.sin(t * 1.2) * 0.25;
    }
  }

  updateCat(dt, t, chasing, playerPos, camera) {
    const p = this.parts;

    // Stalking crouch posture when approaching
    p.crouch += ((chasing ? 1 : 0) - p.crouch) * Math.min(1, dt * 3);
    const crouch = p.crouch;

    const stride = t * (chasing ? 4.5 : 2.0);
    p.legs[0].rotation.x = Math.sin(stride) * 0.5 * (0.4 + 0.6 * crouch);
    p.legs[1].rotation.x = -Math.sin(stride) * 0.5 * (0.4 + 0.6 * crouch);

    p.chest.position.y = 3.1 - crouch * 0.5 + Math.abs(Math.sin(stride)) * 0.1;
    p.chest.rotation.x = crouch * 0.3;

    // Rubber-hose arm swing with stretchy forearms
    const armPhase = t * (chasing ? 5.5 : 3.0);
    const swing = 0.15 + crouch * 0.2;

    p.shoulders[0].rotation.z = 0.18 + Math.sin(armPhase) * swing;
    p.shoulders[1].rotation.z = -0.18 - Math.sin(armPhase + 0.7) * swing;
    p.shoulders[0].rotation.x = -0.15 + Math.cos(armPhase) * 0.2;
    p.shoulders[1].rotation.x = -0.15 + Math.cos(armPhase + 0.7) * 0.2;

    const stretch = 1 + Math.sin(armPhase * 1.6) * 0.14;
    for (const seg of p.armSegs) seg.scale.y = stretch;

    p.elbows[0].rotation.z = Math.sin(armPhase + 1.1) * 0.45;
    p.elbows[1].rotation.z = -Math.sin(armPhase + 1.8) * 0.45;

    // Head-tilt tracking toward the player's camera
    const entPos = this.activeEntity.position;
    const rel = wrapAngle(
      Math.atan2(playerPos.x - entPos.x, playerPos.z - entPos.z) - this.activeEntity.rotation.y
    );
    const eyeY = camera ? camera.position.y : playerPos.y + 1.6;
    const dy = eyeY - (entPos.y + 6.9);

    const tiltTarget = clamp(rel * 0.9, -0.45, 0.45) + Math.sin(t * 0.9) * 0.04;
    p.headPivot.rotation.z += (tiltTarget - p.headPivot.rotation.z) * Math.min(1, dt * 3);
    p.headPivot.rotation.x += (clamp(-dy * 0.06, -0.35, 0.35) - p.headPivot.rotation.x) * Math.min(1, dt * 3);
    p.headPivot.rotation.y = clamp(rel * 0.4, -0.3, 0.3);
  }
}
