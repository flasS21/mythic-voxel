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

function clampByte(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

// Smooth tileable value-noise used to build height fields for the PBR maps
function makeValueNoise(rand, grid) {
  const data = new Float32Array(grid * grid);
  for (let i = 0; i < data.length; i++) data[i] = rand();

  const sample = (x, y) => {
    const sx = ((x % grid) + grid) % grid;
    const sy = ((y % grid) + grid) % grid;
    return data[sy * grid + sx];
  };

  return (u, v) => {
    const x = u * grid;
    const y = v * grid;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const tx = x - x0;
    const ty = y - y0;
    const fx = tx * tx * (3 - 2 * tx);
    const fy = ty * ty * (3 - 2 * ty);
    const a = sample(x0, y0);
    const b = sample(x0 + 1, y0);
    const c = sample(x0, y0 + 1);
    const d = sample(x0 + 1, y0 + 1);
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  };
}

function makeCanvas(size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

// Generate procedural PBR textures (albedo + roughness + normal) for voxel surfaces
function makeProceduralMaterial(baseHex, options = {}) {
  const {
    noiseStrength = 28,
    roughness = 0.85,
    metalness = 0.05,
    emissiveHex = 0x000000,
    kind = 'stone',
    timeUniform = null,
    causticRegistry = null
  } = options;

  const size = 96;
  const rand = createSeededRandom(`${kind}_${baseHex.toString(16)}`);

  const baseR = (baseHex >> 16) & 255;
  const baseG = (baseHex >> 8) & 255;
  const baseB = baseHex & 255;

  const noiseA = makeValueNoise(rand, 4);
  const noiseB = makeValueNoise(rand, 8);
  const noiseC = makeValueNoise(rand, 16);

  const heightField = new Float32Array(size * size);

  const mapCanvas = makeCanvas(size);
  const mapCtx = mapCanvas.getContext('2d');
  const mapImage = mapCtx.createImageData(size, size);

  const roughCanvas = makeCanvas(size);
  const roughCtx = roughCanvas.getContext('2d');
  const roughImage = roughCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const idx = y * size + x;
      const p = idx * 4;

      // Multi-octave grain + surface-specific features
      let height = noiseA(u, v) * 0.5 + noiseB(u, v) * 0.32 + noiseC(u, v) * 0.18;

      if (kind === 'wood') {
        // Damp bark: vertical grain with knots
        height += Math.sin(v * Math.PI * 18 + Math.sin(u * Math.PI * 4) * 2.5) * 0.14;
        height += Math.sin(u * Math.PI * 9) * 0.06;
      } else if (kind === 'rust') {
        // Pitted corroded metal
        height += noiseC(u * 1.7, v * 1.7) * 0.28;
        height -= 0.1;
      } else if (kind === 'stone' || kind === 'concrete') {
        // Cracks in wet sea stone / grunge concrete
        const crack = 1 - Math.abs(noiseB(u * 1.3, v * 1.3) * 2 - 1);
        height -= Math.pow(crack, 6) * 0.35;
      } else if (kind === 'sand') {
        height += noiseC(u * 3, v * 3) * 0.12;
      } else if (kind === 'coral') {
        height += Math.pow(noiseB(u * 2, v * 2), 2) * 0.25;
      } else if (kind === 'grass' || kind === 'leaves') {
        height += noiseC(u * 2, v * 2) * 0.2;
      }

      heightField[idx] = height;

      const shade = (height - 0.5) * noiseStrength;
      let r = baseR + shade;
      let g = baseG + shade;
      let b = baseB + shade;

      if (kind === 'rust') {
        const rustMask = noiseB(u * 1.6, v * 1.6);
        r += rustMask * 44;
        g += rustMask * 12;
        b -= rustMask * 8;
      } else if (kind === 'wood') {
        const grain = Math.sin(v * Math.PI * 18 + Math.sin(u * Math.PI * 4) * 2.5);
        r += grain * 12;
        g += grain * 8;
        b += grain * 4;
      } else if (kind === 'stone' || kind === 'concrete') {
        if (height < 0.4) {
          r *= 0.72;
          g *= 0.74;
          b *= 0.78;
        }
      } else if (kind === 'coral') {
        r += noiseC(u, v) * 32;
        g += noiseC(u * 0.7, v * 0.7) * 6;
      } else if (kind === 'grass' || kind === 'leaves') {
        g += noiseC(u, v) * 22;
      } else if (kind === 'glow') {
        r = baseR + shade * 0.3;
        g = baseG + shade * 0.3;
        b = baseB + shade * 0.3;
      }

      mapImage.data[p] = clampByte(r);
      mapImage.data[p + 1] = clampByte(g);
      mapImage.data[p + 2] = clampByte(b);
      mapImage.data[p + 3] = 255;

      // Roughness map: encode base roughness plus surface pitting / wetness
      let rough = roughness + (height - 0.5) * 0.22;
      if (kind === 'stone' && height < 0.45) rough -= 0.22; // wet polished patches
      if (kind === 'rust') rough += noiseC(u * 2.4, v * 2.4) * 0.18 - 0.05;
      if (kind === 'wood') rough -= 0.06;
      rough = clamp01(rough) * 255;

      roughImage.data[p] = rough;
      roughImage.data[p + 1] = rough;
      roughImage.data[p + 2] = rough;
      roughImage.data[p + 3] = 255;
    }
  }

  mapCtx.putImageData(mapImage, 0, 0);
  roughCtx.putImageData(roughImage, 0, 0);

  // Derive a tangent-space normal map from the height field
  const normalCanvas = makeCanvas(size);
  const normalCtx = normalCanvas.getContext('2d');
  const normalImage = normalCtx.createImageData(size, size);
  const normalStrength =
    kind === 'wood' ? 0.75 : kind === 'rust' ? 1.05 : kind === 'stone' ? 0.95 :
      kind === 'glow' ? 0.25 : 0.65;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const p = idx * 4;

      const left = heightField[y * size + ((x - 1 + size) % size)];
      const right = heightField[y * size + ((x + 1) % size)];
      const down = heightField[((y + 1) % size) * size + x];
      const up = heightField[((y - 1 + size) % size) * size + x];

      let nx = (left - right) * 2.2 * normalStrength;
      let ny = (down - up) * 2.2 * normalStrength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      normalImage.data[p] = clampByte((nx * 0.5 + 0.5) * 255);
      normalImage.data[p + 1] = clampByte((ny * 0.5 + 0.5) * 255);
      normalImage.data[p + 2] = clampByte((nz * 0.5 + 0.5) * 255);
      normalImage.data[p + 3] = 255;
    }
  }
  normalCtx.putImageData(normalImage, 0, 0);

  const mapTex = new THREE.CanvasTexture(mapCanvas);
  mapTex.colorSpace = THREE.SRGBColorSpace;
  mapTex.wrapS = mapTex.wrapT = THREE.RepeatWrapping;

  const roughTex = new THREE.CanvasTexture(roughCanvas);
  roughTex.wrapS = roughTex.wrapT = THREE.RepeatWrapping;

  const normalTex = new THREE.CanvasTexture(normalCanvas);
  normalTex.wrapS = normalTex.wrapT = THREE.RepeatWrapping;

  const material = new THREE.MeshStandardMaterial({
    map: mapTex,
    roughnessMap: roughTex,
    normalMap: normalTex,
    normalScale: new THREE.Vector2(normalStrength, normalStrength),
    roughness: 1.0,
    metalness,
    emissive: new THREE.Color(emissiveHex),
    emissiveIntensity: emissiveHex ? (kind === 'glow' ? 2.4 : 0.75) : 0
  });

  // Inject animated underwater caustics into the emissive term of every PBR
  // surface. Toggled per-biome through a shared uniform.
  if (timeUniform) {
    const causticUniform = { value: 0 };
    if (causticRegistry) causticRegistry.push(causticUniform);

    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = timeUniform;
      shader.uniforms.uCaustic = causticUniform;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vCausticWorld;
varying vec3 vCausticNormal;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
vCausticWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
vCausticNormal = normalize(mat3(modelMatrix) * objectNormal);`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uTime;
uniform float uCaustic;
varying vec3 vCausticWorld;
varying vec3 vCausticNormal;
float mythicCaustic(vec2 p, float t) {
  float c = sin(p.x * 1.7 + t * 0.9) * sin(p.y * 2.1 - t * 1.1) * 0.9;
  c += sin((p.x + p.y) * 1.4 - t * 0.7) * 0.55;
  c += sin((p.x - p.y) * 2.6 + t * 1.4) * 0.3;
  return smoothstep(0.3, 1.35, c);
}`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
float causticMask = smoothstep(0.3, 0.85, vCausticNormal.y) * uCaustic;
if (causticMask > 0.001) {
  float caustic = mythicCaustic(vCausticWorld.xz * 2.0, uTime);
  totalEmissiveRadiance += vec3(0.01, 0.18, 0.22) * caustic * causticMask * 0.5;
}`
        );
    };
    material.customProgramCacheKey = () => 'mythic-caustic-pbr';
  }

  return material;
}

function makeParticleTexture() {
  const canvas = makeCanvas(64);
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const WATER_VERTEX = `
uniform float uTime;
varying vec3 vWaterWorld;
varying vec3 vWaterNormal;
varying vec2 vWaterUv;

void main() {
  vWaterUv = uv;
  vec3 p = position;
  float t = uTime;

  float a1 = p.x * 0.16 + t * 1.15;
  float a2 = p.y * 0.21 - t * 0.95;
  float a3 = (p.x + p.y) * 0.09 + t * 0.7;
  float a4 = (p.x - p.y) * 0.27 + t * 1.6;

  p.z += sin(a1) * 0.55 + sin(a2) * 0.38 + sin(a3) * 0.5 + sin(a4) * 0.16;

  float dwdx = 0.55 * 0.16 * cos(a1) + 0.5 * 0.09 * cos(a3) + 0.16 * 0.27 * cos(a4);
  float dwdy = 0.38 * 0.21 * cos(a2) + 0.5 * 0.09 * cos(a3) - 0.16 * 0.27 * cos(a4);

  vec3 localNormal = normalize(vec3(-dwdx * 3.4, -dwdy * 3.4, 1.0));
  vWaterNormal = normalize(mat3(modelMatrix) * localNormal);

  vec4 world = modelMatrix * vec4(p, 1.0);
  vWaterWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const WATER_FRAGMENT = `
uniform float uTime;
uniform vec3 uSkyColor;
uniform vec3 uDeepColor;
uniform vec3 uShallowColor;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uFogColor;
uniform float uFogDensity;
varying vec3 vWaterWorld;
varying vec3 vWaterNormal;
varying vec2 vWaterUv;

void main() {
  vec3 N = normalize(vWaterNormal);
  if (!gl_FrontFacing) N = -N;

  vec3 V = normalize(cameraPosition - vWaterWorld);
  float ndv = max(dot(N, V), 0.0);
  float fresnel = clamp(pow(1.0 - ndv, 3.0), 0.0, 0.95);

  float ripple = sin(vWaterWorld.x * 2.0 + uTime * 1.6) * sin(vWaterWorld.z * 2.3 - uTime * 1.25);
  ripple = smoothstep(0.6, 1.0, ripple) * 0.1;

  vec3 body = mix(uDeepColor, uShallowColor, 0.42 + 0.28 * N.y);
  vec3 color = mix(body, uSkyColor, fresnel * 0.72);
  color += uSunColor * ripple;

  vec3 H = normalize(uSunDir + V);
  float spec = pow(max(dot(N, H), 0.0), 90.0);
  color += uSunColor * spec * 0.85;

  float dist = length(cameraPosition - vWaterWorld);
  float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
  color = mix(color, uFogColor, clamp(fogFactor, 0.0, 0.9));

  float alpha = mix(0.55, 0.9, fresnel);
  gl_FragColor = vec4(color, alpha);
}
`;

export class VoxelWorld {
  constructor(scene) {
    this.scene = scene;
    this.blocks = new Map();
    this.meshes = [];
    this.boxGeo = new THREE.BoxGeometry(1, 1, 1);
    this.waterSurface = null;
    this.biome = 'sea';
    this.time = 0;

    // Shared time uniform drives the water shader and the caustic injection
    this.timeUniform = { value: 0 };
    this.causticUniforms = [];

    this.materials = {
      stone: makeProceduralMaterial(0x52525b, { noiseStrength: 35, roughness: 0.9, metalness: 0.1, kind: 'stone', timeUniform: this.timeUniform, causticRegistry: this.causticUniforms }),
      sand: makeProceduralMaterial(0xd6c298, { noiseStrength: 22, roughness: 0.95, metalness: 0.0, kind: 'sand', timeUniform: this.timeUniform, causticRegistry: this.causticUniforms }),
      coral: makeProceduralMaterial(0xe11d48, { noiseStrength: 40, roughness: 0.75, metalness: 0.05, kind: 'coral', timeUniform: this.timeUniform, causticRegistry: this.causticUniforms }),
      grass: makeProceduralMaterial(0x2f6f3e, { noiseStrength: 32, roughness: 0.85, metalness: 0.0, kind: 'grass', timeUniform: this.timeUniform, causticRegistry: this.causticUniforms }),
      wood: makeProceduralMaterial(0x5c3a21, { noiseStrength: 30, roughness: 0.9, metalness: 0.0, kind: 'wood', timeUniform: this.timeUniform, causticRegistry: this.causticUniforms }),
      leaves: makeProceduralMaterial(0x1b4332, { noiseStrength: 38, roughness: 0.8, metalness: 0.0, kind: 'leaves', timeUniform: this.timeUniform, causticRegistry: this.causticUniforms }),
      rust: makeProceduralMaterial(0x4a2c20, { noiseStrength: 45, roughness: 0.65, metalness: 0.55, kind: 'rust', timeUniform: this.timeUniform, causticRegistry: this.causticUniforms }),
      concrete: makeProceduralMaterial(0x27272a, { noiseStrength: 30, roughness: 0.92, metalness: 0.1, kind: 'concrete', timeUniform: this.timeUniform, causticRegistry: this.causticUniforms }),
      glow: makeProceduralMaterial(0xfbbf24, { noiseStrength: 15, roughness: 0.3, metalness: 0.1, emissiveHex: 0xf59e0b, kind: 'glow', timeUniform: this.timeUniform, causticRegistry: this.causticUniforms })
    };

    // High-segment ocean mesh + shader (geometry/material cached & reused)
    this.waterGeometry = new THREE.PlaneGeometry(140, 140, 80, 80);
    this.waterMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: this.timeUniform,
        uSkyColor: { value: new THREE.Color(0x7dd3fc) },
        uDeepColor: { value: new THREE.Color(0x042f49) },
        uShallowColor: { value: new THREE.Color(0x0e7490) },
        uSunDir: { value: new THREE.Vector3(0.45, 0.8, 0.35).normalize() },
        uSunColor: { value: new THREE.Color(0xfff4d6) },
        uFogColor: { value: new THREE.Color(0x042f49) },
        uFogDensity: { value: 0.036 }
      },
      vertexShader: WATER_VERTEX,
      fragmentShader: WATER_FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide
    });

    // Reusable ambient particle system (one Points object, per-biome materials)
    this.particleTexture = makeParticleTexture();
    const makePointsMaterial = (color, size, opacity, additive) => new THREE.PointsMaterial({
      color,
      size,
      map: this.particleTexture,
      transparent: true,
      opacity,
      depthWrite: false,
      sizeAttenuation: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      alphaTest: 0.02,
      fog: true
    });

    this.particleMaterials = {
      sea: makePointsMaterial(0x9fe8ff, 0.34, 0.6, true),
      jungle: makePointsMaterial(0xc6ff8a, 0.3, 0.5, true),
      grunge: makePointsMaterial(0xaab4c4, 0.24, 0.4, false)
    };

    this.particleCount = 420;
    this.particlePositions = new Float32Array(this.particleCount * 3);
    this.particleMeta = [];
    this.particleGeo = new THREE.BufferGeometry();
    this.particleGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.particlePositions, 3).setUsage(THREE.DynamicDrawUsage)
    );
    this.particles = new THREE.Points(this.particleGeo, this.particleMaterials.sea);
    this.particles.frustumCulled = false;
    this.particles.visible = false;
    this.scene.add(this.particles);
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

    this.particles.visible = false;
    for (const u of this.causticUniforms) u.value = 0;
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
    this.biome = biome;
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

    // Animated underwater caustics only make sense in Sea Mode
    for (const u of this.causticUniforms) u.value = biome === 'sea' ? 1 : 0;

    // Translucent animated ocean canopy in Sea Mode
    if (biome === 'sea') {
      this.waterSurface = new THREE.Mesh(this.waterGeometry, this.waterMaterial);
      this.waterSurface.rotation.x = -Math.PI / 2;
      this.waterSurface.position.y = 14;
      this.waterSurface.renderOrder = 2;
      this.scene.add(this.waterSurface);
    }

    this.spawnParticles(biome, rand);
  }

  spawnParticles(biome, rand) {
    this.particleMeta = [];
    const arr = this.particlePositions;

    for (let i = 0; i < this.particleCount; i++) {
      const bx = (rand() * 2 - 1) * 27;
      const bz = (rand() * 2 - 1) * 27;
      let y;
      if (biome === 'sea') y = 0.8 + rand() * 12.2;
      else if (biome === 'jungle') y = 1.5 + rand() * 12;
      else y = 0.8 + rand() * 12.5;

      const phase = rand() * Math.PI * 2;
      const speed = 0.4 + rand() * 1.3;
      const drift = 0.4 + rand() * 1.8;

      this.particleMeta.push({ bx, bz, y, phase, speed, drift });
      arr[i * 3] = bx;
      arr[i * 3 + 1] = y;
      arr[i * 3 + 2] = bz;
    }

    this.particleGeo.attributes.position.needsUpdate = true;
    this.particles.material = this.particleMaterials[biome] || this.particleMaterials.sea;
    this.particles.visible = true;
  }

  update(dt) {
    this.time += dt;
    this.timeUniform.value = this.time;

    if (!this.particles.visible || this.particleMeta.length === 0) return;

    const arr = this.particlePositions;
    const t = this.time;

    for (let i = 0; i < this.particleMeta.length; i++) {
      const m = this.particleMeta[i];
      const i3 = i * 3;

      if (this.biome === 'sea') {
        // Rising bubbles & plankton
        m.y += m.speed * dt * 1.8;
        if (m.y > 13.5) m.y = 0.4;
        arr[i3] = m.bx + Math.sin(t * 0.8 + m.phase) * m.drift;
        arr[i3 + 1] = m.y;
        arr[i3 + 2] = m.bz + Math.cos(t * 0.6 + m.phase) * m.drift;
      } else if (this.biome === 'jungle') {
        // Drifting spores
        arr[i3] = m.bx + Math.sin(t * 0.25 + m.phase) * m.drift * 1.4;
        arr[i3 + 1] = m.y + Math.sin(t * 0.5 + m.phase) * 1.2;
        arr[i3 + 2] = m.bz + Math.cos(t * 0.22 + m.phase) * m.drift * 1.4;
      } else {
        // Falling ash & dust motes
        m.y -= m.speed * dt * 0.5;
        if (m.y < 0.3) m.y = 13.5;
        arr[i3] = m.bx + Math.sin(t * 0.4 + m.phase) * m.drift;
        arr[i3 + 1] = m.y;
        arr[i3 + 2] = m.bz + Math.cos(t * 0.33 + m.phase) * m.drift;
      }
    }

    this.particleGeo.attributes.position.needsUpdate = true;
  }
}
