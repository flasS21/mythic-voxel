import * as THREE from 'three';

export class MythicEntities {
  constructor(scene) {
    this.scene = scene;
    this.activeEntity = null;
    this.biome = 'sea';
    this.time = 0;
  }

  clear() {
    if (this.activeEntity) {
      this.scene.remove(this.activeEntity);
      this.activeEntity = null;
    }
  }

  spawnForBiome(biome) {
    this.clear();
    this.biome = biome;

    if (biome === 'sea') {
      this.activeEntity = this.createTheBloop();
      this.activeEntity.position.set(16, 4, -18);
    } else if (biome === 'jungle') {
      this.activeEntity = this.createCatnip();
      this.activeEntity.position.set(-15, 2, -16);
    } else {
      this.activeEntity = this.createSirenHead();
      this.activeEntity.position.set(15, 1, -18);
    }

    this.scene.add(this.activeEntity);
  }

  // 1. THE BLOOP: Colossal Deep-Sea Leviathan (Massive scale)
  createTheBloop() {
    const group = new THREE.Group();
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0x0f293a,
      roughness: 0.35,
      metalness: 0.25
    });
    const jawMat = new THREE.MeshStandardMaterial({
      color: 0x1e1b2e,
      roughness: 0.6
    });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

    // Giant Leviathan Head & Torso (14 units long!)
    const head = new THREE.Mesh(new THREE.BoxGeometry(6.5, 5.2, 8.5), skinMat);
    head.position.y = 3;
    group.add(head);

    // Massive Articulated Lower Jaw
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(5.8, 2.0, 8.0), jawMat);
    jaw.position.set(0, 0.3, 0.4);
    jaw.name = 'bloopJaw';
    group.add(jaw);

    // Glowing Abyssal Eyes
    const leftEye = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.7), eyeMat);
    leftEye.position.set(-3.1, 4.1, 3.0);
    const rightEye = leftEye.clone();
    rightEye.position.x = 3.1;
    group.add(leftEye, rightEye);

    // Segmented Colossal Tail
    const tail1 = new THREE.Mesh(new THREE.BoxGeometry(4.5, 3.8, 7.0), skinMat);
    tail1.position.set(0, 2.8, -7.2);
    tail1.name = 'bloopTail';
    const tailFin = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.8, 4.0), skinMat);
    tailFin.position.set(0, 2.8, -11.5);
    group.add(tail1, tailFin);

    return group;
  }

  // 2. SIREN HEAD: Towering 14-block tall entity (Taller than all trees)
  createSirenHead() {
    const group = new THREE.Group();
    const rustSkin = new THREE.MeshStandardMaterial({
      color: 0x3b1d14,
      roughness: 0.85,
      metalness: 0.3
    });
    const sirenMat = new THREE.MeshStandardMaterial({
      color: 0x27272a,
      roughness: 0.4,
      metalness: 0.75
    });

    // Long Skeletal Legs (6.5 blocks tall)
    const legGeo = new THREE.BoxGeometry(0.55, 6.5, 0.55);
    const leftLeg = new THREE.Mesh(legGeo, rustSkin);
    leftLeg.position.set(-0.9, 3.25, 0);
    leftLeg.name = 'leftLeg';
    const rightLeg = new THREE.Mesh(legGeo, rustSkin);
    rightLeg.position.set(0.9, 3.25, 0);
    rightLeg.name = 'rightLeg';
    group.add(leftLeg, rightLeg);

    // Gaunt Ribcage Torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(2.1, 4.5, 0.9), rustSkin);
    torso.position.y = 8.7;
    group.add(torso);

    // Extremely Long Arms reaching knees
    const armGeo = new THREE.BoxGeometry(0.45, 7.2, 0.45);
    const leftArm = new THREE.Mesh(armGeo, rustSkin);
    leftArm.position.set(-1.55, 7.2, 0.2);
    const rightArm = new THREE.Mesh(armGeo, rustSkin);
    rightArm.position.set(1.55, 7.2, 0.2);
    group.add(leftArm, rightArm);

    // Central Pole & Dual Megaphone Sirens (Reaches ~14 units high!)
    const pole = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.2, 0.45), sirenMat);
    pole.position.y = 12.4;
    const sirenLeft = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 1.3), sirenMat);
    sirenLeft.position.set(-0.95, 13.2, 0.2);
    const sirenRight = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 1.3), sirenMat);
    sirenRight.position.set(0.95, 13.5, -0.1);
    group.add(pole, sirenLeft, sirenRight);

    return group;
  }

  // 3. CATNIP / CARTOON CAT: Stretchy eerie feline stalker
  createCatnip() {
    const group = new THREE.Group();
    const furMat = new THREE.MeshStandardMaterial({
      color: 0x09090b,
      roughness: 0.9
    });
    const gloveMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
    const glowEye = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const grinMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

    // Stretchy Legs & Torso
    const legGeo = new THREE.BoxGeometry(0.45, 3.2, 0.45);
    const lLeg = new THREE.Mesh(legGeo, furMat);
    lLeg.position.set(-0.65, 1.6, 0);
    const rLeg = new THREE.Mesh(legGeo, furMat);
    rLeg.position.set(0.65, 1.6, 0);
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.8, 1.0), furMat);
    body.position.y = 4.5;

    // Oversized Cartoon Head & Ears
    const head = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.0, 1.9), furMat);
    head.position.y = 6.9;
    const earGeo = new THREE.BoxGeometry(0.6, 0.9, 0.4);
    const lEar = new THREE.Mesh(earGeo, furMat);
    lEar.position.set(-0.75, 8.2, 0);
    const rEar = new THREE.Mesh(earGeo, furMat);
    rEar.position.set(0.75, 8.2, 0);

    // Uncanny Eyes & Grin
    const eyeGeo = new THREE.BoxGeometry(0.45, 0.45, 0.1);
    const lEye = new THREE.Mesh(eyeGeo, glowEye);
    lEye.position.set(-0.5, 7.1, 0.98);
    const rEye = new THREE.Mesh(eyeGeo, glowEye);
    rEye.position.set(0.5, 7.1, 0.98);
    const smile = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.35, 0.1), grinMat);
    smile.position.set(0, 6.35, 0.98);

    // Long White-Gloved Arms
    const armGeo = new THREE.BoxGeometry(0.38, 4.0, 0.38);
    const lArm = new THREE.Mesh(armGeo, furMat);
    lArm.position.set(-1.15, 3.8, 0.3);
    const rArm = new THREE.Mesh(armGeo, furMat);
    rArm.position.set(1.15, 3.8, 0.3);
    const lHand = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.65, 0.65), gloveMat);
    lHand.position.set(-1.15, 1.7, 0.3);
    const rHand = lHand.clone();
    rHand.position.x = 1.15;

    group.add(lLeg, rLeg, body, head, lEar, rEar, lEye, rEye, smile, lArm, rArm, lHand, rHand);
    return group;
  }

  update(dt, playerPos, isCrouching) {
    if (!this.activeEntity) return Infinity;
    this.time += dt;

    const entPos = this.activeEntity.position;
    const dx = playerPos.x - entPos.x;
    const dz = playerPos.z - entPos.z;
    const dist = Math.hypot(dx, dz);

    // Detection radius shrinks if player sneaks (Ctrl/C)
    const aggroRange = isCrouching ? 11 : 24;
    const speed = dist < aggroRange ? 3.4 : 1.4;

    if (dist > 4.5) {
      // Stalk towards player or patrol circle
      const targetAngle = dist < aggroRange
        ? Math.atan2(dx, dz)
        : this.time * 0.35;

      entPos.x += Math.sin(targetAngle) * speed * dt;
      entPos.z += Math.cos(targetAngle) * speed * dt;
      this.activeEntity.rotation.y = targetAngle;
    }

    // Creature-specific animations
    if (this.biome === 'sea') {
      entPos.y = 4.2 + Math.sin(this.time * 1.8) * 1.1;
      const jaw = this.activeEntity.getObjectByName('bloopJaw');
      if (jaw) jaw.rotation.x = Math.abs(Math.sin(this.time * 2.2)) * 0.35;
    } else if (this.biome === 'grunge') {
      const lLeg = this.activeEntity.getObjectByName('leftLeg');
      const rLeg = this.activeEntity.getObjectByName('rightLeg');
      if (lLeg && rLeg) {
        lLeg.rotation.x = Math.sin(this.time * 4) * 0.35;
        rLeg.rotation.x = -Math.sin(this.time * 4) * 0.35;
      }
    } else {
      entPos.y = 1.2 + Math.abs(Math.sin(this.time * 5)) * 0.35;
    }

    return dist;
  }
}