import * as THREE from 'three';

// Seeded PRNG so friends sharing the same seed get the exact same terrain
function createSeededRandom(seedStr) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return function () {
    h += 0x6D2B79F5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Generate procedural PBR canvas textures for realistic voxel surfaces
function makeProceduralMaterial(baseHex, noiseStrength = 28, roughness = 0.85, metalness = 0.05, emissiveHex = 0x000000) {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const baseColor = new THREE.Color(baseHex);
  const r = Math.floor(baseColor.r * 255);
  const g = Math.floor(baseColor.g * 255);
  const b = Math.floor(baseColor.b * 255);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = (Math.random() - 0.5) * noiseStrength;
      const border = (x === 0 || y === 0 || x === size - 1 || y === size - 1) ? -14 : 0;
      ctx.fillStyle = `rgb(${clamp(r + n + border)}, ${clamp(g + n + border)}, ${clamp(b + n + border)})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;

  return new THREE.MeshStandardMaterial({
    map: tex,
    bumpMap: tex,
    bumpScale: 0.04,
    roughness,
    metalness,
    emissive: new THREE.Color(emissiveHex),
    emissiveIntensity: emissiveHex ? 0.65 : 0
  });
}

function clamp(v) {
  return Math.max(0, Math.min(255, Math.floor(v)));
}

export class VoxelWorld {
  constructor(scene) {
    this.scene = scene;
    this.blocks = new Map();
    this.meshes = [];
    this.boxGeo = new THREE.BoxGeometry(1, 1, 1);
    this.waterSurface = null;

    this.materials = {
      stone: makeProceduralMaterial(0x52525b, 35, 0.9, 0.1),
      sand: makeProceduralMaterial(0xd6c298, 22, 0.95, 0.0),
      coral: makeProceduralMaterial(0xe11d48, 40, 0.75, 0.05),
      grass: makeProceduralMaterial(0x2f6f3e, 32, 0.85, 0.0),
      wood: makeProceduralMaterial(0x5c3a21, 30, 0.9, 0.0),
      leaves: makeProceduralMaterial(0x1b4332, 38, 0.8, 0.0),
      rust: makeProceduralMaterial(0x4a2c20, 45, 0.65, 0.55),
      concrete: makeProceduralMaterial(0x27272a, 30, 0.92, 0.1),
      glow: makeProceduralMaterial(0xfbbf24, 15, 0.3, 0.1, 0xf59e0b)
    };
  }

  key(x, y, z) {
    return `${Math.round(x)},${Math.round(y)},${Math.round(z)}`;
  }

  clear() {
    for (const m of this.meshes) {
      this.scene.remove(m);
    }
    this.meshes = [];
    this.blocks.clear();
    if (this.waterSurface) {
      this.scene.remove(this.waterSurface);
      this.waterSurface = null;
    }
  }

  addBlock(x, y, z, type) {
    const k = this.key(x, y, z);
    if (this.blocks.has(k)) return;
    const mat = this.materials[type] || this.materials.stone;
    const mesh = new THREE.Mesh(this.boxGeo, mat);
    mesh.position.set(Math.round(x), Math.round(y), Math.round(z));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { isBlock: true, type };
    this.scene.add(mesh);
    this.blocks.set(k, mesh);
    this.meshes.push(mesh);
  }

  removeBlock(mesh) {
    if (!mesh || !mesh.userData?.isBlock) return false;
    const k = this.key(mesh.position.x, mesh.position.y, mesh.position.z);
    this.blocks.delete(k);
    this.scene.remove(mesh);
    this.meshes = this.meshes.filter((m) => m !== mesh);
    return true;
  }

  getGroundHeight(x, z) {
    for (let y = 20; y >= -5; y--) {
      if (this.blocks.has(this.key(x, y, z))) return y + 1;
    }
    return 1;
  }

  generate(biome, seedStr = 'MYTHIC-2026') {
    this.clear();
    const rand = createSeededRandom(seedStr + '_' + biome);
    const radius = 16;

    for (let x = -radius; x <= radius; x++) {
      for (let z = -radius; z <= radius; z++) {
        const wave = Math.sin(x * 0.22 + rand() * 0.4) * Math.cos(z * 0.22) * 2.2;
        const height = Math.round(wave);

        if (biome === 'sea') {
          this.addBlock(x, height - 1, z, 'stone');
          this.addBlock(x, height, z, 'sand');
          if (rand() < 0.045 && Math.abs(x) > 3) {
            this.addBlock(x, height + 1, z, 'coral');
            if (rand() < 0.5) this.addBlock(x, height + 2, z, 'coral');
          }
        } else if (biome === 'jungle') {
          this.addBlock(x, height - 1, z, 'stone');
          this.addBlock(x, height, z, 'grass');
          // Tall voxel trees (Siren Head will still tower above these)
          if (rand() < 0.032 && Math.abs(x) > 3 && Math.abs(z) > 3) {
            const trunkH = 5 + Math.floor(rand() * 2);
            for (let ty = 1; ty <= trunkH; ty++) {
              this.addBlock(x, height + ty, z, 'wood');
            }
            for (let lx = -2; lx <= 2; lx++) {
              for (let lz = -2; lz <= 2; lz++) {
                if (Math.abs(lx) + Math.abs(lz) <= 3) {
                  this.addBlock(x + lx, height + trunkH + 1, z + lz, 'leaves');
                }
              }
            }
          }
        } else {
          // Dark Grunge industrial ruins
          this.addBlock(x, height - 1, z, 'concrete');
          this.addBlock(x, height, z, rand() < 0.35 ? 'rust' : 'concrete');
          if (rand() < 0.035 && Math.abs(x) > 4) {
            const pillarH = 4 + Math.floor(rand() * 3);
            for (let py = 1; py <= pillarH; py++) {
              this.addBlock(x, height + py, z, 'rust');
            }
          }
        }
      }
    }

    // Realistic ocean water canopy in Sea Mode
    if (biome === 'sea') {
      const waterGeo = new THREE.PlaneGeometry(140, 140);
      const waterMat = new THREE.MeshStandardMaterial({
        color: 0x0284c7,
        transparent: true,
        opacity: 0.58,
        roughness: 0.15,
        metalness: 0.6,
        side: THREE.DoubleSide
      });
      this.waterSurface = new THREE.Mesh(waterGeo, waterMat);
      this.waterSurface.rotation.x = -Math.PI / 2;
      this.waterSurface.position.y = 14;
      this.scene.add(this.waterSurface);
    }
  }
}