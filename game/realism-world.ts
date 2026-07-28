"use client";

import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { GraphicsSettings } from "./types";

export interface RealismWorldRuntime {
  readonly group: THREE.Group;
  update(delta: number, elapsed: number): void;
  setReflections(enabled: boolean): void;
}

const WATER_LEVEL = 0.72;
const LAKE_CENTER = new THREE.Vector2(20, -35);
const tmpObject = new THREE.Object3D();
const tmpColor = new THREE.Color();

function seededRandom(seed: number) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function hash2D(x: number, y: number, seed = 0) {
  const value = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return value - Math.floor(value);
}

function smoothNoise(x: number, y: number, seed: number) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = x - x0;
  const ty = y - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const a = hash2D(x0, y0, seed);
  const b = hash2D(x0 + 1, y0, seed);
  const c = hash2D(x0, y0 + 1, seed);
  const d = hash2D(x0 + 1, y0 + 1, seed);
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(a, b, sx),
    THREE.MathUtils.lerp(c, d, sx),
    sy,
  );
}

function fractalNoise(x: number, y: number, seed: number, octaves = 5) {
  let value = 0;
  let amplitude = 0.54;
  let frequency = 1;
  let normalizer = 0;
  for (let octave = 0; octave < octaves; octave += 1) {
    value += smoothNoise(x * frequency, y * frequency, seed + octave * 19) * amplitude;
    normalizer += amplitude;
    amplitude *= 0.5;
    frequency *= 2.03;
  }
  return value / normalizer;
}

function smoothMask(distance: number, inner: number, outer: number) {
  return 1 - THREE.MathUtils.smoothstep(distance, inner, outer);
}

export function realismTerrainHeight(x: number, z: number) {
  const continents = fractalNoise(x * 0.018, z * 0.018, 41, 6);
  const detail = fractalNoise(x * 0.055, z * 0.055, 193, 4);
  const ridgeSource = fractalNoise(x * 0.031, z * 0.031, 907, 4);
  const ridges = Math.pow(Math.abs(ridgeSource * 2 - 1), 1.45);
  let height = 0.55 + (continents - 0.46) * 13 + (detail - 0.5) * 2.4;
  height += ridges * 2.5;

  const lakeDistance = Math.hypot(
    (x - LAKE_CENTER.x) / 24,
    (z - LAKE_CENTER.y) / 19,
  );
  const lakeBasin = 1 - THREE.MathUtils.smoothstep(lakeDistance, 0.55, 1.14);
  height = THREE.MathUtils.lerp(height, -1.5, lakeBasin * 0.94);

  const spawnMask = smoothMask(Math.hypot(x, z - 26), 0, 11);
  height = THREE.MathUtils.lerp(height, 1.15, spawnMask * 0.88);

  const beaconPlateaus = [
    { x: -22, z: -14, height: 3.25 },
    { x: 20, z: -24, height: 2.2 },
    { x: 4, z: -45, height: 1.15 },
  ];
  for (const plateau of beaconPlateaus) {
    const mask = smoothMask(
      Math.hypot(x - plateau.x, z - plateau.z),
      0,
      5.5,
    );
    height = THREE.MathUtils.lerp(height, plateau.height, mask * 0.9);
  }

  return height;
}

function isLake(x: number, z: number, margin = 0) {
  const distance = Math.hypot(
    (x - LAKE_CENTER.x) / (23 + margin),
    (z - LAKE_CENTER.y) / (18 + margin),
  );
  return distance < 1;
}

function loadMaterialTextures(
  path: string,
  repeatX: number,
  repeatY: number,
) {
  const colorMap = new THREE.TextureLoader().load(path);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(repeatX, repeatY);
  colorMap.anisotropy = 8;

  const bumpMap = new THREE.TextureLoader().load(path);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.copy(colorMap.repeat);
  bumpMap.anisotropy = 8;
  return { colorMap, bumpMap };
}

function createCloudTexture(size = 96) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const nx = (x / (size - 1)) * 2 - 1;
      const ny = (y / (size - 1)) * 2 - 1;
      const radial = Math.max(0, 1 - Math.hypot(nx, ny * 1.25));
      const detail = fractalNoise(x * 0.055, y * 0.055, 441, 4);
      const alpha = Math.pow(radial, 1.35) * THREE.MathUtils.smoothstep(detail, 0.28, 0.75);
      const index = (y * size + x) * 4;
      data[index] = 255;
      data[index + 1] = 252;
      data[index + 2] = 242;
      data[index + 3] = Math.round(alpha * 210);
    }
  }
  const texture = new THREE.DataTexture(
    data,
    size,
    size,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  );
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function createSky() {
  const geometry = new THREE.SphereGeometry(255, 48, 28);
  const positions = geometry.attributes.position;
  const colors: number[] = [];
  const zenith = new THREE.Color(0x2d73a9);
  const upper = new THREE.Color(0x8fc7df);
  const horizon = new THREE.Color(0xffd5a4);
  const ground = new THREE.Color(0x536b5e);
  for (let index = 0; index < positions.count; index += 1) {
    const normalized = THREE.MathUtils.clamp(positions.getY(index) / 255, -1, 1);
    let color: THREE.Color;
    if (normalized > 0.28) {
      color = upper.clone().lerp(zenith, (normalized - 0.28) / 0.72);
    } else if (normalized > -0.04) {
      color = horizon.clone().lerp(upper, (normalized + 0.04) / 0.32);
    } else {
      color = ground.clone().lerp(horizon, (normalized + 1) / 0.96);
    }
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    }),
  );
}

function createLakeGeometry(radiusX: number, radiusZ: number, rings: number, segments: number) {
  const vertices: number[] = [0, 0, 0];
  const indices: number[] = [];
  for (let ring = 1; ring <= rings; ring += 1) {
    const amount = ring / rings;
    for (let segment = 0; segment < segments; segment += 1) {
      const angle = (segment / segments) * Math.PI * 2;
      const organicEdge =
        ring === rings
          ? 0.96 + Math.sin(angle * 5.1) * 0.025 + Math.sin(angle * 11.7) * 0.012
          : 1;
      vertices.push(
        Math.cos(angle) * radiusX * amount * organicEdge,
        0,
        Math.sin(angle) * radiusZ * amount * organicEdge,
      );
    }
  }
  for (let segment = 0; segment < segments; segment += 1) {
    indices.push(0, 1 + segment, 1 + ((segment + 1) % segments));
  }
  for (let ring = 1; ring < rings; ring += 1) {
    const current = 1 + (ring - 1) * segments;
    const next = current + segments;
    for (let segment = 0; segment < segments; segment += 1) {
      const following = (segment + 1) % segments;
      indices.push(
        current + segment,
        next + segment,
        next + following,
        current + segment,
        next + following,
        current + following,
      );
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(vertices, 3),
  );
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function buildClouds(random: () => number) {
  const group = new THREE.Group();
  const material = new THREE.SpriteMaterial({
    map: createCloudTexture(),
    color: 0xfff7e8,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
    fog: false,
  });
  for (let index = 0; index < 46; index += 1) {
    const sprite = new THREE.Sprite(material);
    const layer = index % 3;
    sprite.position.set(
      (random() - 0.5) * 280,
      38 + layer * 11 + random() * 8,
      (random() - 0.5) * 220,
    );
    const width = 22 + random() * 34;
    sprite.scale.set(width, width * (0.28 + random() * 0.14), 1);
    sprite.userData.originX = sprite.position.x;
    sprite.userData.speed = 0.22 + layer * 0.1 + random() * 0.13;
    group.add(sprite);
  }
  return group;
}

function buildMist(random: () => number) {
  const count = 360;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const mistColor = new THREE.Color(0xd9fff5);
  for (let index = 0; index < count; index += 1) {
    const angle = random() * Math.PI * 2;
    const radius = 10 + random() * 25;
    positions[index * 3] = LAKE_CENTER.x + Math.cos(angle) * radius;
    positions[index * 3 + 1] = WATER_LEVEL + 0.18 + random() * 2.8;
    positions[index * 3 + 2] = LAKE_CENTER.y + Math.sin(angle) * radius * 0.75;
    const brightness = 0.65 + random() * 0.35;
    colors[index * 3] = mistColor.r * brightness;
    colors[index * 3 + 1] = mistColor.g * brightness;
    colors[index * 3 + 2] = mistColor.b * brightness;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return new THREE.Points(
    geometry,
    new THREE.PointsMaterial({
      vertexColors: true,
      size: 0.14,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
}

function buildBridge() {
  const group = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({
    color: 0x5a422c,
    roughness: 0.86,
    metalness: 0.02,
  });
  const darkWood = new THREE.MeshStandardMaterial({
    color: 0x30261d,
    roughness: 0.94,
  });
  for (let index = 0; index < 17; index += 1) {
    const plank = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 0.16, 0.48),
      wood,
    );
    plank.position.set(
      0,
      Math.sin((index / 16) * Math.PI) * 0.85,
      index * 0.52 - 4.15,
    );
    plank.rotation.y = Math.sin(index * 1.7) * 0.015;
    plank.castShadow = true;
    plank.receiveShadow = true;
    group.add(plank);
  }
  for (const side of [-1, 1]) {
    for (let index = 0; index < 5; index += 1) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.11, 1.75, 7),
        darkWood,
      );
      post.position.set(side * 1.72, 0.86, index * 2 - 4);
      post.castShadow = true;
      group.add(post);
    }
    const rail = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 8.5, 7),
      darkWood,
    );
    rail.rotation.x = Math.PI / 2;
    rail.position.set(side * 1.72, 1.54, 0);
    group.add(rail);
  }
  group.position.set(2.5, WATER_LEVEL + 0.24, -37.5);
  group.rotation.y = -0.18;
  return group;
}

function buildWaterfall() {
  const group = new THREE.Group();
  const waterMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xb8ecf2,
    emissive: 0x174b5a,
    emissiveIntensity: 0.35,
    metalness: 0,
    roughness: 0.08,
    transmission: 0.18,
    thickness: 0.8,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  });
  const rockMaterial = new THREE.MeshStandardMaterial({
    color: 0x3f4843,
    roughness: 0.96,
    metalness: 0.04,
  });
  for (let index = 0; index < 3; index += 1) {
    const ribbon = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2 + index * 0.4, 8.5, 8, 22),
      waterMaterial,
    );
    ribbon.position.set((index - 1) * 2, 5.25 + index * 0.18, 0.35 - index * 0.2);
    ribbon.rotation.y = Math.sin(index * 2) * 0.08;
    group.add(ribbon);
  }
  const random = seededRandom(8842);
  for (let index = 0; index < 22; index += 1) {
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1 + random() * 1.35, 0),
      rockMaterial,
    );
    rock.position.set(
      (random() - 0.5) * 10,
      random() * 8,
      -1.2 - random() * 2.4,
    );
    rock.scale.set(1 + random(), 0.65 + random(), 0.85 + random() * 0.8);
    rock.rotation.set(random() * Math.PI, random() * Math.PI, random() * Math.PI);
    rock.castShadow = true;
    group.add(rock);
  }
  group.position.set(34, 0.1, -52);
  group.rotation.y = -0.22;
  return group;
}

export function buildRealismWorld(
  quality: GraphicsSettings,
): RealismWorldRuntime {
  const group = new THREE.Group();
  const random = seededRandom(729104);

  group.add(createSky());

  const hemisphere = new THREE.HemisphereLight(0xbfe8ff, 0x33402b, 1.85);
  group.add(hemisphere);
  const sun = new THREE.DirectionalLight(0xfff0d4, 4.25);
  sun.position.set(-46, 62, 31);
  sun.castShadow = true;
  sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize);
  sun.shadow.camera.left = -64;
  sun.shadow.camera.right = 64;
  sun.shadow.camera.top = 64;
  sun.shadow.camera.bottom = -64;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 155;
  sun.shadow.bias = -0.00045;
  sun.shadow.normalBias = 0.035;
  group.add(sun, sun.target);

  const sunDisc = new THREE.Mesh(
    new THREE.CircleGeometry(6.5, 64),
    new THREE.MeshBasicMaterial({
      color: 0xfff4c8,
      transparent: true,
      opacity: 0.92,
      fog: false,
      depthWrite: false,
    }),
  );
  sunDisc.position.set(-92, 84, -155);
  sunDisc.lookAt(0, 18, 0);
  group.add(sunDisc);

  const terrainSize = 150;
  const terrainSegments =
    quality.preset === "ultra"
      ? 128
      : quality.preset === "performance"
        ? 72
        : 104;
  const terrain = new THREE.PlaneGeometry(
    terrainSize,
    terrainSize,
    terrainSegments,
    terrainSegments,
  );
  const positions = terrain.attributes.position;
  const colors: number[] = [];
  const wetSoil = new THREE.Color(0x71806a);
  const meadow = new THREE.Color(0x90a96d);
  const dryGrass = new THREE.Color(0xb4aa73);
  const stone = new THREE.Color(0x989c94);
  for (let index = 0; index < positions.count; index += 1) {
    const x = positions.getX(index);
    const z = -positions.getY(index);
    const height = realismTerrainHeight(x, z);
    positions.setZ(index, height);
    const slope =
      Math.abs(realismTerrainHeight(x + 0.65, z) - realismTerrainHeight(x - 0.65, z)) +
      Math.abs(realismTerrainHeight(x, z + 0.65) - realismTerrainHeight(x, z - 0.65));
    const moisture = 1 - THREE.MathUtils.clamp(
      Math.hypot((x - LAKE_CENTER.x) / 38, (z - LAKE_CENTER.y) / 31),
      0,
      1,
    );
    const color = wetSoil.clone().lerp(meadow, 0.48 + moisture * 0.45);
    color.lerp(dryGrass, THREE.MathUtils.smoothstep(height, 6, 12) * 0.46);
    color.lerp(stone, THREE.MathUtils.smoothstep(slope, 1.2, 3.4));
    const tint = (fractalNoise(x * 0.11, z * 0.11, 527, 3) - 0.5) * 0.13;
    color.offsetHSL(tint * 0.12, tint * 0.2, tint);
    colors.push(color.r, color.g, color.b);
  }
  terrain.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  terrain.computeVertexNormals();
  terrain.rotateX(-Math.PI / 2);
  const { colorMap, bumpMap } = loadMaterialTextures(
    "/textures/lucid-earth-ground.jpg",
    9,
    9,
  );
  const terrainMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: colorMap,
    bumpMap,
    bumpScale: 0.22,
    vertexColors: true,
    roughness: 0.93,
    metalness: 0,
  });
  const ground = new THREE.Mesh(terrain, terrainMaterial);
  ground.receiveShadow = true;
  group.add(ground);

  const waterGeometry = createLakeGeometry(23.5, 18.2, 24, 96);
  const waterPositions = waterGeometry.attributes.position as THREE.BufferAttribute;
  const waterMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x3f91a1,
    emissive: 0x071f2b,
    emissiveIntensity: 0.18,
    metalness: 0.08,
    roughness: 0.09,
    transmission: 0.12,
    thickness: 1.6,
    ior: 1.333,
    clearcoat: 1,
    clearcoatRoughness: 0.13,
    transparent: true,
    opacity: 0.86,
    side: THREE.DoubleSide,
  });
  const water = new THREE.Mesh(waterGeometry, waterMaterial);
  water.position.set(LAKE_CENTER.x, WATER_LEVEL, LAKE_CENTER.y);
  water.receiveShadow = true;
  group.add(water);

  const treeCount =
    quality.preset === "ultra"
      ? 620
      : quality.preset === "performance"
        ? 220
        : 420;
  const trunkGeometry = new THREE.CylinderGeometry(0.16, 0.42, 4.8, 8);
  const crownGeometry = new THREE.IcosahedronGeometry(1.35, 1);
  const barkTextures = loadMaterialTextures(
    "/textures/lucid-earth-bark.jpg",
    1,
    3.5,
  );
  const trunks = new THREE.InstancedMesh(
    trunkGeometry,
    new THREE.MeshStandardMaterial({
      color: 0xc8b49b,
      map: barkTextures.colorMap,
      bumpMap: barkTextures.bumpMap,
      bumpScale: 0.16,
      roughness: 0.94,
      metalness: 0,
    }),
    treeCount,
  );
  const crowns = new THREE.InstancedMesh(
    crownGeometry,
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0,
      vertexColors: false,
    }),
    treeCount * 3,
  );
  let treeIndex = 0;
  let crownIndex = 0;
  while (treeIndex < treeCount) {
    const angle = random() * Math.PI * 2;
    const radius = 13 + Math.sqrt(random()) * 60;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const height = realismTerrainHeight(x, z);
    if (height < WATER_LEVEL + 0.35 || isLake(x, z, 4)) continue;
    const scale = 0.64 + random() * 1.15;
    tmpObject.position.set(x, height + 2.05 * scale, z);
    tmpObject.rotation.set(
      (random() - 0.5) * 0.035,
      random() * Math.PI * 2,
      (random() - 0.5) * 0.065,
    );
    tmpObject.scale.set(scale, scale, scale);
    tmpObject.updateMatrix();
    trunks.setMatrixAt(treeIndex, tmpObject.matrix);
    for (let layer = 0; layer < 3; layer += 1) {
      const canopyScale = scale * (1.2 - layer * 0.15);
      tmpObject.position.set(
        x + (random() - 0.5) * 0.7 * scale,
        height + (4.15 + layer * 1.15) * scale,
        z + (random() - 0.5) * 0.7 * scale,
      );
      tmpObject.rotation.set(random(), random() * Math.PI, random());
      tmpObject.scale.set(
        canopyScale * (0.86 + random() * 0.32),
        canopyScale * (0.72 + random() * 0.28),
        canopyScale * (0.86 + random() * 0.32),
      );
      tmpObject.updateMatrix();
      crowns.setMatrixAt(crownIndex, tmpObject.matrix);
      tmpColor.setHSL(
        0.25 + random() * 0.045,
        0.42 + random() * 0.22,
        0.32 + layer * 0.045 + random() * 0.1,
      );
      crowns.setColorAt(crownIndex, tmpColor);
      crownIndex += 1;
    }
    treeIndex += 1;
  }
  trunks.castShadow = true;
  trunks.receiveShadow = true;
  crowns.castShadow = quality.preset !== "performance";
  crowns.receiveShadow = true;
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
  group.add(trunks, crowns);

  const bladeA = new THREE.BufferGeometry();
  bladeA.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [
        -0.075, 0, 0,
        0.075, 0, 0,
        0, 0.72, 0,
      ],
      3,
    ),
  );
  bladeA.setIndex([0, 1, 2]);
  bladeA.computeVertexNormals();
  const bladeB = bladeA.clone();
  bladeB.rotateY(Math.PI / 2);
  const grassGeometry = mergeGeometries([bladeA, bladeB], false);
  bladeA.dispose();
  bladeB.dispose();
  if (grassGeometry) {
    const grassCount =
      quality.preset === "ultra"
        ? 5200
        : quality.preset === "performance"
          ? 1300
          : 3200;
    const grass = new THREE.InstancedMesh(
      grassGeometry,
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.98,
        metalness: 0,
        side: THREE.DoubleSide,
      }),
      grassCount,
    );
    let placed = 0;
    while (placed < grassCount) {
      const x = (random() - 0.5) * 132;
      const z = (random() - 0.5) * 132;
      const height = realismTerrainHeight(x, z);
      if (height < WATER_LEVEL + 0.25 || isLake(x, z, 2.8)) continue;
      const scale = 0.5 + random() * 0.95;
      tmpObject.position.set(x, height, z);
      tmpObject.rotation.set(0, random() * Math.PI, (random() - 0.5) * 0.08);
      tmpObject.scale.set(scale, scale * (0.72 + random() * 0.5), scale);
      tmpObject.updateMatrix();
      grass.setMatrixAt(placed, tmpObject.matrix);
      tmpColor.setHSL(
        0.205 + random() * 0.075,
        0.38 + random() * 0.2,
        0.2 + random() * 0.13,
      );
      grass.setColorAt(placed, tmpColor);
      placed += 1;
    }
    grass.receiveShadow = true;
    grass.instanceMatrix.needsUpdate = true;
    if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
    group.add(grass);
  }

  const rockCount =
    quality.preset === "ultra"
      ? 180
      : quality.preset === "performance"
        ? 54
        : 110;
  const rocks = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(0.65, 0),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.93,
      metalness: 0.06,
    }),
    rockCount,
  );
  for (let index = 0; index < rockCount; index += 1) {
    const x = (random() - 0.5) * 140;
    const z = (random() - 0.5) * 140;
    const height = realismTerrainHeight(x, z);
    const scale = 0.4 + Math.pow(random(), 2) * 2.7;
    tmpObject.position.set(x, height + scale * 0.28, z);
    tmpObject.rotation.set(random() * Math.PI, random() * Math.PI, random() * Math.PI);
    tmpObject.scale.set(
      scale * (0.72 + random() * 0.65),
      scale * (0.4 + random() * 0.55),
      scale * (0.72 + random() * 0.65),
    );
    tmpObject.updateMatrix();
    rocks.setMatrixAt(index, tmpObject.matrix);
    tmpColor.setHSL(
      0.13 + random() * 0.08,
      0.05 + random() * 0.08,
      0.22 + random() * 0.13,
    );
    rocks.setColorAt(index, tmpColor);
  }
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  rocks.instanceMatrix.needsUpdate = true;
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  group.add(rocks);

  const pathCount = 54;
  const path = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.42, 0.54, 0.09, 9),
    new THREE.MeshStandardMaterial({
      color: 0x55594f,
      roughness: 0.96,
    }),
    pathCount,
  );
  for (let index = 0; index < pathCount; index += 1) {
    const amount = index / (pathCount - 1);
    const x = Math.sin(amount * Math.PI * 2.4) * 5 - amount * 14;
    const z = 27 - amount * 45;
    const height = realismTerrainHeight(x, z);
    tmpObject.position.set(x, height + 0.055, z);
    tmpObject.rotation.set(0, Math.sin(index * 2.1) * 0.45, 0);
    const scale = 0.7 + random() * 0.5;
    tmpObject.scale.set(scale, 1, scale * (0.72 + random() * 0.42));
    tmpObject.updateMatrix();
    path.setMatrixAt(index, tmpObject.matrix);
  }
  path.receiveShadow = true;
  path.instanceMatrix.needsUpdate = true;
  group.add(path);

  const clouds = quality.features.particles
    ? buildClouds(random)
    : new THREE.Group();
  const mist = quality.features.particles
    ? buildMist(random)
    : new THREE.Points(
        new THREE.BufferGeometry(),
        new THREE.PointsMaterial({ visible: false }),
      );
  group.add(clouds, mist, buildBridge(), buildWaterfall());

  let normalFrame = 0;
  const runtime: RealismWorldRuntime = {
    group,
    update(delta, elapsed) {
      for (let index = 0; index < waterPositions.count; index += 1) {
        const x = waterPositions.getX(index);
        const z = waterPositions.getZ(index);
        const edge = Math.min(
          1,
          Math.hypot(x / 23.5, z / 18.2),
        );
        const amplitude = THREE.MathUtils.smoothstep(1 - edge, 0, 0.32);
        const wave =
          Math.sin(x * 0.42 + elapsed * 1.25) * 0.055 +
          Math.cos(z * 0.53 - elapsed * 0.92) * 0.038 +
          Math.sin((x + z) * 0.21 + elapsed * 0.58) * 0.024;
        waterPositions.setY(index, wave * amplitude);
      }
      waterPositions.needsUpdate = true;
      normalFrame += 1;
      if (normalFrame % 12 === 0) waterGeometry.computeVertexNormals();
      for (const cloud of clouds.children) {
        cloud.position.x += delta * Number(cloud.userData.speed ?? 0.25);
        const origin = Number(cloud.userData.originX ?? 0);
        if (cloud.position.x > origin + 165) cloud.position.x = origin - 165;
      }
      mist.rotation.y += delta * 0.012;
      mist.position.y = Math.sin(elapsed * 0.18) * 0.12;
      waterMaterial.emissiveIntensity = 0.16 + Math.sin(elapsed * 0.35) * 0.025;
    },
    setReflections(enabled) {
      waterMaterial.roughness = enabled ? 0.09 : 0.34;
      waterMaterial.clearcoat = enabled ? 1 : 0.18;
      waterMaterial.transmission = enabled ? 0.12 : 0;
      waterMaterial.needsUpdate = true;
    },
  };
  runtime.setReflections(quality.features.reflections);
  return runtime;
}
