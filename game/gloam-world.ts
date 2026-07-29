"use client";

import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { AssetRegistry } from "./asset-registry";
import type {
  EnvironmentSettings,
  GraphicsSettings,
  RegionId,
  Vec3State,
  WorldCellId,
} from "./types";
import {
  DISCOVERIES,
  DUNGEONS,
  INTERIOR_ENVIRONMENTS,
  OVERWORLD_ENVIRONMENT,
  ROADS,
  SETTLEMENTS,
  WORLD_BOUNDS,
  WORLD_CELL_SIZE,
} from "./world-data";
import {
  selectActiveCells,
  streamingRadiusForPreset,
  WorldStreamer,
} from "./world-streamer";

interface CollisionBox {
  region: RegionId;
  centerX: number;
  centerZ: number;
  halfX: number;
  halfZ: number;
  owner?: THREE.Object3D;
}

interface CellRuntime {
  group: THREE.Group;
  acquired: string[];
  collisionBoxes: CollisionBox[];
  collisionMeshes: THREE.Object3D[];
}

export interface GloamWorldRuntime {
  readonly group: THREE.Group;
  readonly collisionMeshes: THREE.Object3D[];
  update(
    delta: number,
    elapsed: number,
    player: Vec3State,
    region: RegionId,
    quality: GraphicsSettings,
    dayTime: number,
    raining: boolean,
  ): WorldCellId[];
  heightAt(region: RegionId, x: number, z: number): number;
  resolveMovement(
    region: RegionId,
    position: Vec3State,
    desired: Vec3State,
  ): { movement: Vec3State; grounded: boolean; hitWall: boolean };
  environment(region: RegionId): EnvironmentSettings;
  setReflections(enabled: boolean): void;
  installAuthoredLandmark(
    kind: "cathedral" | "keep" | "port" | "dungeon",
    root: THREE.Group,
  ): void;
  dispose(): void;
}

function seededRandom(seed: number) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function hash2D(x: number, z: number, seed = 0) {
  const value = Math.sin(x * 127.1 + z * 311.7 + seed * 74.7) * 43758.5453;
  return value - Math.floor(value);
}

function noise(x: number, z: number, seed: number) {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const tx = x - x0;
  const tz = z - z0;
  const sx = tx * tx * (3 - 2 * tx);
  const sz = tz * tz * (3 - 2 * tz);
  const a = hash2D(x0, z0, seed);
  const b = hash2D(x0 + 1, z0, seed);
  const c = hash2D(x0, z0 + 1, seed);
  const d = hash2D(x0 + 1, z0 + 1, seed);
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(a, b, sx),
    THREE.MathUtils.lerp(c, d, sx),
    sz,
  );
}

function fractal(x: number, z: number, seed: number) {
  let value = 0;
  let amplitude = 0.55;
  let total = 0;
  let frequency = 1;
  for (let octave = 0; octave < 5; octave += 1) {
    value += noise(x * frequency, z * frequency, seed + octave * 23) * amplitude;
    total += amplitude;
    amplitude *= 0.5;
    frequency *= 2.04;
  }
  return value / total;
}

function smoothMask(distance: number, inner: number, outer: number) {
  return 1 - THREE.MathUtils.smoothstep(distance, inner, outer);
}

export function gloamTerrainHeight(x: number, z: number) {
  const broad = fractal(x * 0.0048, z * 0.0048, 23);
  const detail = fractal(x * 0.014, z * 0.014, 143);
  const cliff = Math.pow(Math.abs(fractal(x * 0.006, z * 0.006, 77) * 2 - 1), 1.7);
  let height = (broad - 0.46) * 25 + (detail - 0.5) * 5 + cliff * 7 + 2;
  const coast = THREE.MathUtils.smoothstep(z, 455, 570);
  height = THREE.MathUtils.lerp(height, -6, coast);
  const fen = smoothMask(Math.hypot((x + 330) / 330, (z + 220) / 260), 0.15, 1);
  height = THREE.MathUtils.lerp(height, 0.6 + (detail - 0.5), fen * 0.88);
  for (const site of SETTLEMENTS) {
    const target =
      site.id === "blackthorn" ? 16 : site.kind === "port" ? 1.2 : site.id === "vesperhold" ? 4 : 2;
    const mask = smoothMask(
      Math.hypot(x - site.position.x, z - site.position.z),
      site.radius * 0.9,
      site.radius * 1.15,
    );
    height = THREE.MathUtils.lerp(height, target, mask * 0.995);
  }
  for (const dungeon of DUNGEONS) {
    const target = dungeon.id === "blackthorn-plague-vault" ? 15 : dungeon.id === "drowned-abbey" ? 0.8 : 3;
    const mask = smoothMask(
      Math.hypot(x - dungeon.position.x, z - dungeon.position.z),
      8,
      45,
    );
    height = THREE.MathUtils.lerp(height, target, mask * 0.9);
  }
  return height;
}

function shared<T extends THREE.BufferGeometry | THREE.Material>(asset: T) {
  asset.userData.sharedAsset = true;
  return asset;
}

let surfaceDetail: THREE.Texture | null = null;
const textureCache = new Map<string, THREE.Texture>();

function loadTexture(path: string, repeatX: number, repeatY: number) {
  const key = `${path}:${repeatX}:${repeatY}`;
  const cached = textureCache.get(key);
  if (cached) return cached;
  const texture = new THREE.TextureLoader().load(path);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 8;
  textureCache.set(key, texture);
  return texture;
}

function applySurfaceTexture(
  surface: THREE.Material,
  path: string,
  repeatX: number,
  repeatY: number,
  bumpScale = 0.06,
) {
  if (!(surface instanceof THREE.MeshStandardMaterial)) return surface;
  surface.map = loadTexture(path, repeatX, repeatY);
  surface.bumpMap = surface.map;
  surface.bumpScale = bumpScale;
  surface.needsUpdate = true;
  return surface;
}

function getSurfaceDetail() {
  if (surfaceDetail) return surfaceDetail;
  surfaceDetail = new THREE.TextureLoader().load(
    "/textures/lucid-earth-ground.jpg",
  );
  surfaceDetail.colorSpace = THREE.NoColorSpace;
  surfaceDetail.wrapS = surfaceDetail.wrapT = THREE.RepeatWrapping;
  surfaceDetail.repeat.set(5, 5);
  surfaceDetail.anisotropy = 4;
  return surfaceDetail;
}

function standard(
  color: THREE.ColorRepresentation,
  roughness = 0.8,
  metalness = 0.04,
) {
  const surface = new THREE.MeshStandardMaterial({ color, roughness, metalness });
  if (roughness >= 0.9) {
    surface.bumpMap = getSurfaceDetail();
    surface.bumpScale = 0.065;
  }
  return surface;
}

function markCollision(mesh: THREE.Mesh) {
  mesh.userData.cameraCollision = true;
  return mesh;
}

function collisionBoxesForObject(
  root: THREE.Object3D,
  region: RegionId,
) {
  const boxes: CollisionBox[] = [];
  root.updateWorldMatrix(true, true);
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || !object.userData.cameraCollision) {
      return;
    }
    let ancestor: THREE.Object3D | null = object;
    while (ancestor) {
      if (!ancestor.visible) return;
      if (ancestor === root) break;
      ancestor = ancestor.parent;
    }
    const bounds = new THREE.Box3().setFromObject(object);
    const size = bounds.getSize(new THREE.Vector3());
    if (size.y < 1.2 || size.x < 0.35 || size.z < 0.35) return;
    const center = bounds.getCenter(new THREE.Vector3());
    boxes.push({
      region,
      centerX: center.x,
      centerZ: center.z,
      halfX: size.x / 2,
      halfZ: size.z / 2,
      owner: object,
    });
  });
  return boxes;
}

function createGradientSky() {
  const geometry = new THREE.SphereGeometry(2300, 32, 18);
  const positions = geometry.attributes.position;
  const colors: number[] = [];
  const zenith = new THREE.Color(0x172634);
  const horizon = new THREE.Color(0x9d8a77);
  for (let index = 0; index < positions.count; index += 1) {
    const amount = THREE.MathUtils.clamp((positions.getY(index) / 2300 + 0.08) / 0.92, 0, 1);
    const color = horizon.clone().lerp(zenith, amount);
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

function roofGeometry(width: number, height: number, depth: number) {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(0, height);
  shape.lineTo(width / 2, 0);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    steps: 1,
  });
  geometry.translate(0, 0, -depth / 2);
  return geometry;
}

function createHouse(
  width: number,
  height: number,
  depth: number,
  wallColor: number,
  roofColor: number,
) {
  const group = new THREE.Group();
  const wallSurface = applySurfaceTexture(
    standard(wallColor, 0.92),
    "/textures/gloam/limestone-ashlar.jpg",
    2,
    2,
    0.075,
  );
  const wall = markCollision(
    new THREE.Mesh(
      new THREE.BoxGeometry(width, height, depth),
      wallSurface,
    ),
  );
  wall.position.y = height / 2;
  wall.castShadow = true;
  wall.receiveShadow = true;
  const roofSurface = applySurfaceTexture(
    standard(roofColor, 0.84, 0.02),
    "/textures/gloam/wet-slate.jpg",
    3,
    3,
    0.09,
  );
  const roof = new THREE.Mesh(
    roofGeometry(width + 0.5, Math.min(2.8, height * 0.45), depth + 0.7),
    roofSurface,
  );
  roof.position.y = height;
  roof.castShadow = true;
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 1.85, 0.09),
    standard(0x34271f, 0.86),
  );
  door.position.set(0, 0.925, -depth / 2 - 0.05);
  const windowMaterial = new THREE.MeshStandardMaterial({
    color: 0xe9bb67,
    emissive: 0xb46920,
    emissiveIntensity: 1.7,
    roughness: 0.46,
  });
  for (const side of [-1, 1]) {
    const window = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.72), windowMaterial);
    window.position.set(side * width * 0.25, height * 0.58, -depth / 2 - 0.055);
    window.rotation.y = Math.PI;
    group.add(window);
  }
  group.add(wall, roof, door);
  return group;
}

function createTower(
  radius: number,
  height: number,
  stone: THREE.Material,
  roof: THREE.Material,
) {
  const group = new THREE.Group();
  const base = markCollision(
    new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.06, height, 12), stone),
  );
  base.position.y = height / 2;
  base.castShadow = true;
  base.receiveShadow = true;
  const crown = new THREE.Mesh(
    new THREE.ConeGeometry(radius * 1.28, radius * 1.8, 12),
    roof,
  );
  crown.position.y = height + radius * 0.9;
  crown.castShadow = true;
  group.add(base, crown);
  return group;
}

function createCathedral() {
  const group = new THREE.Group();
  group.name = "vesper-cathedral";
  const paleStone = applySurfaceTexture(
    standard(0x8e8d88, 0.93, 0.02),
    "/textures/gloam/limestone-ashlar.jpg",
    5,
    5,
    0.08,
  );
  const darkRoof = applySurfaceTexture(
    standard(0x393d42, 0.74, 0.12),
    "/textures/gloam/wet-slate.jpg",
    5,
    5,
    0.1,
  );
  const nave = markCollision(new THREE.Mesh(new THREE.BoxGeometry(24, 18, 46), paleStone));
  nave.position.y = 9;
  nave.castShadow = true;
  const roof = new THREE.Mesh(roofGeometry(26, 9, 48), darkRoof);
  roof.position.y = 18;
  const transept = markCollision(new THREE.Mesh(new THREE.BoxGeometry(42, 13, 15), paleStone));
  transept.position.set(0, 6.5, -7);
  const towerLeft = createTower(4.8, 35, paleStone, darkRoof);
  towerLeft.position.set(-8, 0, 19);
  const towerRight = createTower(4.8, 35, paleStone, darkRoof);
  towerRight.position.set(8, 0, 19);
  const rose = new THREE.Mesh(
    new THREE.TorusGeometry(3.3, 0.35, 10, 32),
    new THREE.MeshStandardMaterial({
      color: 0x8c2d31,
      emissive: 0x451015,
      emissiveIntensity: 1.5,
      roughness: 0.35,
    }),
  );
  rose.position.set(0, 17, 23.1);
  rose.rotation.y = Math.PI;
  const cross = new THREE.Group();
  const crossMaterial = standard(0x25292b, 0.3, 0.75);
  const vertical = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4, 0.35), crossMaterial);
  const horizontal = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.35, 0.35), crossMaterial);
  horizontal.position.y = 0.7;
  cross.add(vertical, horizontal);
  cross.position.set(0, 33, -8);
  group.add(nave, roof, transept, towerLeft, towerRight, rose, cross);
  return group;
}

function addLantern(group: THREE.Group, x: number, y: number, z: number, intensity = 3) {
  const lantern = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 8, 6),
    new THREE.MeshStandardMaterial({
      color: 0xffd38a,
      emissive: 0xff8a2e,
      emissiveIntensity: 5,
      roughness: 0.2,
    }),
  );
  lantern.position.set(x, y, z);
  const light = new THREE.PointLight(0xff9a45, intensity, 22, 2);
  light.position.copy(lantern.position);
  light.userData.lantern = true;
  group.add(lantern, light);
}

function createCity(id: string) {
  const group = new THREE.Group();
  group.name = `city-${id}`;
  const blackthorn = id === "blackthorn";
  const dunmere = id === "dunmere";
  const stone = applySurfaceTexture(
    standard(blackthorn ? 0x555a5c : dunmere ? 0x77736b : 0x85857f, 0.94, 0.03),
    "/textures/gloam/limestone-ashlar.jpg",
    5,
    5,
    0.085,
  );
  const roof = applySurfaceTexture(
    standard(blackthorn ? 0x252c31 : 0x343237, 0.82, 0.08),
    "/textures/gloam/wet-slate.jpg",
    4,
    4,
    0.1,
  );
  const radius = blackthorn ? 115 : id === "vesperhold" ? 120 : 96;
  const wallHeight = blackthorn ? 13 : 10;
  const wallSegments = [
    { x: 0, z: -radius, width: radius * 2, depth: 5 },
    { x: -radius, z: 0, width: 5, depth: radius * 2 },
    { x: radius, z: 0, width: 5, depth: radius * 2 },
    { x: -radius * 0.58, z: radius, width: radius * 0.72, depth: 5 },
    { x: radius * 0.58, z: radius, width: radius * 0.72, depth: 5 },
  ];
  for (const segment of wallSegments) {
    const wall = markCollision(
      new THREE.Mesh(
        new THREE.BoxGeometry(segment.width, wallHeight, segment.depth),
        stone,
      ),
    );
    wall.position.set(segment.x, wallHeight / 2, segment.z);
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);
  }
  for (const [x, z] of [
    [-radius, -radius],
    [radius, -radius],
    [-radius, radius],
    [radius, radius],
  ]) {
    const tower = createTower(8, blackthorn ? 24 : 20, stone, roof);
    tower.position.set(x, 0, z);
    group.add(tower);
  }

  const random = seededRandom(id === "vesperhold" ? 111 : id === "dunmere" ? 222 : 333);
  const houseCount = id === "vesperhold" ? 28 : 22;
  for (let index = 0; index < houseCount; index += 1) {
    const angle = random() * Math.PI * 2;
    const distance = 25 + random() * (radius - 42);
    const width = 6 + random() * 5;
    const height = 5 + random() * (blackthorn ? 6 : 4);
    const house = createHouse(
      width,
      height,
      7 + random() * 5,
      dunmere ? 0x696153 : blackthorn ? 0x515355 : 0x79736a,
      blackthorn ? 0x20262b : 0x373237,
    );
    house.position.set(Math.cos(angle) * distance, 0, Math.sin(angle) * distance);
    house.rotation.y = -angle + Math.PI / 2 + (random() - 0.5) * 0.45;
    group.add(house);
  }

  if (id === "vesperhold") {
    const cathedral = createCathedral();
    cathedral.position.set(0, 0, -18);
    group.add(cathedral);
  } else if (id === "dunmere") {
    const market = new THREE.Group();
    for (let index = 0; index < 9; index += 1) {
      const stall = new THREE.Mesh(
        new THREE.BoxGeometry(3.5, 0.18, 2.6),
        standard(index % 2 ? 0x6f4737 : 0x847552, 0.9),
      );
      stall.position.set((index % 3 - 1) * 8, 2.5, (Math.floor(index / 3) - 1) * 7);
      market.add(stall);
    }
    group.add(market);
  } else {
    const keep = createTower(18, 38, stone, roof);
    keep.name = "procedural-blackthorn-keep";
    keep.position.set(0, 0, -18);
    group.add(keep);
  }
  for (let index = 0; index < 12; index += 1) {
    const angle = (index / 12) * Math.PI * 2;
    addLantern(group, Math.cos(angle) * (radius - 18), 3.2, Math.sin(angle) * (radius - 18), 2.2);
  }
  return group;
}

function createPort(id: string) {
  const group = new THREE.Group();
  group.name = `port-${id}`;
  const random = seededRandom(id === "greyhaven" ? 441 : 552);
  for (let index = 0; index < 16; index += 1) {
    const house = createHouse(
      6 + random() * 5,
      5 + random() * 4,
      7 + random() * 5,
      id === "greyhaven" ? 0x655e55 : 0x596268,
      id === "greyhaven" ? 0x373034 : 0x28343a,
    );
    house.position.set(-60 + (index % 5) * 30 + random() * 6, 0, -65 + Math.floor(index / 5) * 30);
    house.rotation.y = (random() - 0.5) * 0.4;
    group.add(house);
  }
  const dockMaterial = standard(0x49382b, 0.88);
  for (let index = 0; index < 5; index += 1) {
    const pier = markCollision(
      new THREE.Mesh(new THREE.BoxGeometry(8, 0.65, 78), dockMaterial),
    );
    pier.position.set(-54 + index * 27, 0.7, 62);
    pier.castShadow = true;
    pier.receiveShadow = true;
    group.add(pier);
    for (let post = 0; post < 8; post += 1) {
      const leftPost = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 3.4, 8), dockMaterial);
      leftPost.position.set(-57 + index * 27, -0.5, 30 + post * 10);
      const rightPost = leftPost.clone();
      rightPost.position.x += 6;
      group.add(leftPost, rightPost);
    }
  }
  const landmarkKit = new THREE.Group();
  landmarkKit.name = "procedural-port-landmarks";
  const lighthouse = createTower(
    5,
    28,
    standard(id === "greyhaven" ? 0x777269 : 0x69777c, 0.9),
    standard(0x24272b, 0.72, 0.18),
  );
  lighthouse.position.set(id === "greyhaven" ? -95 : 95, 0, 18);
  landmarkKit.add(lighthouse);
  addLantern(
    landmarkKit,
    lighthouse.position.x,
    29.5,
    lighthouse.position.z,
    8,
  );
  const crane = new THREE.Group();
  const beam = new THREE.Mesh(new THREE.BoxGeometry(0.55, 15, 0.55), dockMaterial);
  beam.position.y = 7.5;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(10, 0.55, 0.55), dockMaterial);
  arm.position.set(4.5, 14.2, 0);
  crane.add(beam, arm);
  crane.position.set(65, 0, 20);
  landmarkKit.add(crane);
  group.add(landmarkKit);
  return group;
}

function createDungeonEntrance(id: string) {
  const group = new THREE.Group();
  group.name = `entrance-${id}`;
  const stone = standard(id === "drowned-abbey" ? 0x46585b : 0x4f4c49, 0.96);
  for (const side of [-1, 1]) {
    const pillar = markCollision(new THREE.Mesh(new THREE.BoxGeometry(3.2, 8.5, 4.2), stone));
    pillar.position.set(side * 3.9, 4.25, 0);
    pillar.castShadow = true;
    group.add(pillar);
  }
  const arch = new THREE.Mesh(new THREE.TorusGeometry(3.9, 1.55, 10, 24, Math.PI), stone);
  arch.position.y = 8.1;
  arch.rotation.z = Math.PI;
  arch.castShadow = true;
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(5, 7, 0.45),
    standard(0x201b19, 0.74, 0.2),
  );
  door.position.set(0, 3.5, 0.5);
  group.add(arch, door);
  addLantern(group, -5.7, 5.5, -1, 3);
  addLantern(group, 5.7, 5.5, -1, 3);
  return group;
}

function createDiscovery(id: string) {
  const group = new THREE.Group();
  group.name = id;
  const stone = standard(0x5c5d58, 0.95);
  if (id === "discovery-hanging-oak") {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.8, 15, 9), standard(0x3a2d25, 0.96));
    trunk.position.y = 7.5;
    const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.7, 10, 8), trunk.material);
    limb.position.set(3.8, 12, 0);
    limb.rotation.z = Math.PI / 2.8;
    group.add(trunk, limb);
  } else {
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 3.2, 3, 8), stone);
    plinth.position.y = 1.5;
    const marker = new THREE.Mesh(new THREE.OctahedronGeometry(2.2, 1), stone);
    marker.position.y = 5;
    group.add(plinth, marker);
  }
  return group;
}

function createRoads() {
  const group = new THREE.Group();
  group.name = "roads";
  const surface = applySurfaceTexture(
    standard(0x9b8971, 0.98, 0),
    "/textures/gloam/king-road.jpg",
    2,
    10,
    0.12,
  );
  const geometries: THREE.BufferGeometry[] = [];
  for (const road of ROADS) {
    for (let index = 1; index < road.points.length; index += 1) {
      const start = road.points[index - 1];
      const end = road.points[index];
      const dx = end.x - start.x;
      const dz = end.z - start.z;
      const horizontalLength = Math.hypot(dx, dz);
      const subdivisions = Math.max(1, Math.ceil(horizontalLength / 6));
      for (let step = 0; step < subdivisions; step += 1) {
        const t0 = step / subdivisions;
        const t1 = (step + 1) / subdivisions;
        const x0 = THREE.MathUtils.lerp(start.x, end.x, t0);
        const z0 = THREE.MathUtils.lerp(start.z, end.z, t0);
        const x1 = THREE.MathUtils.lerp(start.x, end.x, t1);
        const z1 = THREE.MathUtils.lerp(start.z, end.z, t1);
        const y0 = gloamTerrainHeight(x0, z0) + 0.11;
        const y1 = gloamTerrainHeight(x1, z1) + 0.11;
        const direction = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0);
        const length = direction.length();
        const geometry = new THREE.BoxGeometry(
          road.width,
          0.2,
          length + 0.12,
        );
        const quaternion = new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 0, 1),
          direction.normalize(),
        );
        geometry.applyMatrix4(
          new THREE.Matrix4().compose(
            new THREE.Vector3(
              (x0 + x1) / 2,
              (y0 + y1) / 2,
              (z0 + z1) / 2,
            ),
            quaternion,
            new THREE.Vector3(1, 1, 1),
          ),
        );
        geometries.push(geometry);
      }
    }
  }
  const merged = mergeGeometries(geometries, false);
  for (const geometry of geometries) geometry.dispose();
  if (merged) {
    const roads = new THREE.Mesh(merged, surface);
    roads.receiveShadow = true;
    group.add(roads);
  }
  return group;
}

function createInterior(region: Exclude<RegionId, "gloam-coast">) {
  const group = new THREE.Group();
  group.name = `interior-${region}`;
  const drowned = region === "drowned-abbey";
  const vault = region === "blackthorn-plague-vault";
  const stone = standard(drowned ? 0x34464a : vault ? 0x3c3334 : 0x44433f, 0.97);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(52, 130, 1, 1),
    standard(drowned ? 0x28393e : 0x302e2b, 0.98),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = -52;
  floor.receiveShadow = true;
  group.add(floor);
  for (const side of [-1, 1]) {
    const wall = markCollision(new THREE.Mesh(new THREE.BoxGeometry(3, 12, 130), stone));
    wall.position.set(side * 26, 6, -52);
    wall.castShadow = true;
    group.add(wall);
  }
  const back = markCollision(new THREE.Mesh(new THREE.BoxGeometry(55, 12, 3), stone));
  back.position.set(0, 6, -117);
  group.add(back);
  for (let index = 0; index < 6; index += 1) {
    const z = -10 - index * 20;
    for (const side of [-1, 1]) {
      const column = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.5, 9, 10), stone);
      column.position.set(side * 18, 4.5, z);
      column.castShadow = true;
      group.add(column);
      addLantern(group, side * 17, 5.2, z, 2.8);
    }
    const arch = new THREE.Mesh(new THREE.TorusGeometry(18, 1.15, 9, 30, Math.PI), stone);
    arch.position.set(0, 9, z);
    arch.rotation.z = Math.PI;
    group.add(arch);
  }
  const altar = markCollision(new THREE.Mesh(new THREE.BoxGeometry(vault ? 10 : 6, 2.2, 4), stone));
  altar.position.set(0, 1.1, vault ? -101 : region === "drowned-abbey" ? -70 : -58);
  group.add(altar);
  if (drowned) {
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(48, 84),
      new THREE.MeshPhysicalMaterial({
        color: 0x193b43,
        transparent: true,
        opacity: 0.72,
        roughness: 0.16,
        metalness: 0.1,
      }),
    );
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, 0.12, -72);
    group.add(water);
  }
  if (vault) {
    for (let index = 0; index < 12; index += 1) {
      const chain = new THREE.Mesh(
        new THREE.TorusGeometry(0.3, 0.07, 6, 10),
        standard(0x19191a, 0.35, 0.82),
      );
      chain.position.set((index % 4 - 1.5) * 5, 7 - Math.floor(index / 4) * 2, -86);
      group.add(chain);
    }
  }
  return group;
}

class WorldRuntime implements GloamWorldRuntime {
  readonly group = new THREE.Group();
  readonly collisionMeshes: THREE.Object3D[] = [];
  private readonly overworld = new THREE.Group();
  private readonly interiors = new Map<RegionId, THREE.Group>();
  private readonly registry = new AssetRegistry<THREE.BufferGeometry | THREE.Material>();
  private readonly streamer = new WorldStreamer();
  private readonly cells = new Map<WorldCellId, CellRuntime>();
  private readonly collisionBoxes: CollisionBox[] = [];
  private readonly authoredLandmarks = new Set<
    "cathedral" | "keep" | "port" | "dungeon"
  >();
  private readonly water: THREE.Mesh;
  private readonly waterMaterial: THREE.MeshPhysicalMaterial;
  private readonly rain: THREE.Points;
  private readonly sun = new THREE.DirectionalLight(0xcfd8dc, 3.8);
  private currentRegion: RegionId = "gloam-coast";

  private removeCollisionBoxesForRoot(root: THREE.Object3D) {
    for (let index = this.collisionBoxes.length - 1; index >= 0; index -= 1) {
      const owner = this.collisionBoxes[index].owner;
      if (owner && (owner === root || root.getObjectById(owner.id))) {
        this.collisionBoxes.splice(index, 1);
      }
    }
  }

  constructor() {
    this.group.name = "gloam-coast-runtime";
    this.overworld.name = "streamed-overworld";
    const sky = createGradientSky();
    this.overworld.add(sky);
    const hemisphere = new THREE.HemisphereLight(0xc4d2d2, 0x313027, 2.45);
    this.sun.position.set(-240, 330, 110);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.left = -120;
    this.sun.shadow.camera.right = 120;
    this.sun.shadow.camera.top = 120;
    this.sun.shadow.camera.bottom = -120;
    this.sun.shadow.camera.far = 700;
    this.overworld.add(hemisphere, this.sun, createRoads());

    this.waterMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x183c4a,
      roughness: 0.18,
      metalness: 0.12,
      transmission: 0.08,
      transparent: true,
      opacity: 0.92,
      clearcoat: 0.75,
      clearcoatRoughness: 0.14,
    });
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(2700, 900, 32, 12), this.waterMaterial);
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.set(0, 0.18, 740);
    this.water.receiveShadow = true;
    this.overworld.add(this.water);

    const rainCount = 1800;
    const positions = new Float32Array(rainCount * 3);
    const random = seededRandom(9898);
    for (let index = 0; index < rainCount; index += 1) {
      positions[index * 3] = (random() - 0.5) * 130;
      positions[index * 3 + 1] = random() * 55;
      positions[index * 3 + 2] = (random() - 0.5) * 130;
    }
    const rainGeometry = new THREE.BufferGeometry();
    rainGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    this.rain = new THREE.Points(
      rainGeometry,
      new THREE.PointsMaterial({
        color: 0xb8d2dc,
        size: 0.075,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      }),
    );
    this.overworld.add(this.rain);
    this.group.add(this.overworld);
  }

  environment(region: RegionId) {
    return region === "gloam-coast"
      ? OVERWORLD_ENVIRONMENT
      : INTERIOR_ENVIRONMENTS[region];
  }

  heightAt(region: RegionId, x: number, z: number) {
    if (region !== "gloam-coast") return 1.05;
    return gloamTerrainHeight(x, z) + 1.05;
  }

  update(
    delta: number,
    elapsed: number,
    player: Vec3State,
    region: RegionId,
    quality: GraphicsSettings,
    dayTime: number,
    raining: boolean,
  ) {
    if (region !== this.currentRegion) this.setRegion(region);
    const radius = streamingRadiusForPreset(quality.preset);
    const decision = this.streamer.update(region, player, radius);
    if (region === "gloam-coast") {
      for (const id of decision.preload) this.createCell(id);
      for (const id of decision.unload) {
        const runtime = this.cells.get(id);
        if (runtime) runtime.group.visible = false;
      }
      for (const id of decision.active) {
        const runtime = this.cells.get(id) ?? this.createCell(id);
        runtime.group.visible = true;
      }
      const retained = new Set(
        selectActiveCells(region, player, radius + 1),
      );
      for (const id of this.cells.keys()) {
        if (!retained.has(id)) this.disposeCell(id);
      }
    }

    this.rain.visible = raining && quality.features.particles;
    this.rain.position.set(player.x, 0, player.z);
    const rainPositions = this.rain.geometry.attributes.position;
    for (let index = 0; index < rainPositions.count; index += 1) {
      let y = rainPositions.getY(index) - delta * 24;
      if (y < 0) y += 55;
      rainPositions.setY(index, y);
    }
    rainPositions.needsUpdate = true;
    this.waterMaterial.normalScale?.set(
      0.15 + Math.sin(elapsed * 0.28) * 0.04,
      0.16 + Math.cos(elapsed * 0.31) * 0.04,
    );
    const sunAngle = dayTime * Math.PI * 2 - Math.PI / 2;
    this.sun.position.set(
      Math.cos(sunAngle) * 350,
      Math.max(35, Math.sin(sunAngle) * 340),
      Math.sin(sunAngle * 0.7) * 260,
    );
    this.sun.intensity = 1.45 + Math.max(0, Math.sin(sunAngle)) * 3.4;
    for (const entry of this.group.children) {
      if (!(entry instanceof THREE.PointLight) || !entry.userData.lantern) continue;
      entry.intensity = this.sun.intensity < 1.5 ? 4 : 1.5;
    }
    return decision.active;
  }

  private setRegion(region: RegionId) {
    this.currentRegion = region;
    this.overworld.visible = region === "gloam-coast";
    for (const interior of this.interiors.values()) interior.visible = false;
    if (region !== "gloam-coast") {
      let interior = this.interiors.get(region);
      if (!interior) {
        interior = createInterior(region);
        this.interiors.set(region, interior);
        this.group.add(interior);
        interior.traverse((object) => {
          if (object.userData.cameraCollision) this.collisionMeshes.push(object);
        });
      }
      interior.visible = true;
    }
  }

  private createCell(id: WorldCellId) {
    const manifest = this.streamer.getManifest(id);
    if (!manifest) throw new Error(`Missing streamed cell manifest: ${id}`);
    const group = new THREE.Group();
    group.name = id;
    const acquired: string[] = [];
    const cellCollisionBoxes: CollisionBox[] = [];
    const cellCollisionMeshes: THREE.Object3D[] = [];
    const terrainMaterial = this.registry.acquire("terrain-material", () => {
      const texture = new THREE.TextureLoader().load(
        "/textures/lucid-earth-ground.jpg",
      );
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.repeat.set(8, 8);
      texture.anisotropy = 8;
      return shared(
        new THREE.MeshStandardMaterial({
          map: texture,
          bumpMap: getSurfaceDetail(),
          bumpScale: 0.11,
          vertexColors: true,
          roughness: 0.99,
          metalness: 0,
        }),
      );
    }) as THREE.Material;
    acquired.push("terrain-material");
    const segments = 10;
    const geometry = new THREE.PlaneGeometry(
      WORLD_CELL_SIZE,
      WORLD_CELL_SIZE,
      segments,
      segments,
    );
    geometry.rotateX(-Math.PI / 2);
    const centerX = (manifest.bounds.minX + manifest.bounds.maxX) / 2;
    const centerZ = (manifest.bounds.minZ + manifest.bounds.maxZ) / 2;
    const positions = geometry.attributes.position;
    const colors: number[] = [];
    // Vertex color is multiplied by the ground albedo. Keep it pale enough for
    // road edges, silhouettes and vegetation to remain readable in coastal fog.
    const low = new THREE.Color(0x91a08f);
    const high = new THREE.Color(0xb4afa2);
    const fen = new THREE.Color(0x738b82);
    for (let index = 0; index < positions.count; index += 1) {
      const x = centerX + positions.getX(index);
      const z = centerZ + positions.getZ(index);
      const height = gloamTerrainHeight(x, z);
      positions.setY(index, height);
      const color =
        z > 440
          ? fen.clone().lerp(low, Math.max(0, Math.min(1, (500 - z) / 70)))
          : low.clone().lerp(high, THREE.MathUtils.clamp((height + 4) / 28, 0, 1));
      const variation = 0.88 + hash2D(x * 0.1, z * 0.1, 18) * 0.12;
      colors.push(color.r * variation, color.g * variation, color.b * variation);
    }
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    const terrain = new THREE.Mesh(geometry, terrainMaterial);
    terrain.position.set(centerX, 0, centerZ);
    terrain.receiveShadow = true;
    terrain.userData.cellUniqueGeometry = true;
    group.add(terrain);

    const treeGeometry = this.registry.acquire("tree-trunk-geometry", () =>
      shared(new THREE.CylinderGeometry(0.42, 0.72, 5.5, 7)),
    ) as THREE.BufferGeometry;
    const treeMaterial = this.registry.acquire("tree-trunk-material", () =>
      shared(standard(0x3d3027, 0.96)),
    ) as THREE.Material;
    const crownGeometry = this.registry.acquire("tree-crown-geometry", () =>
      shared(new THREE.ConeGeometry(3.2, 8.5, 9)),
    ) as THREE.BufferGeometry;
    const crownMaterial = this.registry.acquire("tree-crown-material", () =>
      shared(standard(0x263f35, 0.94)),
    ) as THREE.Material;
    acquired.push(
      "tree-trunk-geometry",
      "tree-trunk-material",
      "tree-crown-geometry",
      "tree-crown-material",
    );
    const random = seededRandom(
      Math.abs(Math.floor(centerX * 19 + centerZ * 31 + 75001)),
    );
    const treeBudget = manifest.landmarks.length ? 7 : 19;
    const trunks = new THREE.InstancedMesh(treeGeometry, treeMaterial, treeBudget);
    const crowns = new THREE.InstancedMesh(crownGeometry, crownMaterial, treeBudget);
    const transform = new THREE.Object3D();
    let treeCount = 0;
    for (let index = 0; index < treeBudget * 2 && treeCount < treeBudget; index += 1) {
      const x = manifest.bounds.minX + random() * WORLD_CELL_SIZE;
      const z = manifest.bounds.minZ + random() * WORLD_CELL_SIZE;
      if (z > 485) continue;
      const nearSite = SETTLEMENTS.some(
        (site) => Math.hypot(x - site.position.x, z - site.position.z) < site.radius * 1.1,
      );
      const nearRoad = ROADS.some((road) =>
        road.points.some((point) => Math.hypot(x - point.x, z - point.z) < 22),
      );
      if (nearSite || nearRoad) continue;
      const height = gloamTerrainHeight(x, z);
      const scale = 0.72 + random() * 0.78;
      transform.position.set(x, height + 2.75 * scale, z);
      transform.scale.set(scale, scale, scale);
      transform.rotation.y = random() * Math.PI * 2;
      transform.updateMatrix();
      trunks.setMatrixAt(treeCount, transform.matrix);
      transform.position.y = height + 7.2 * scale;
      transform.updateMatrix();
      crowns.setMatrixAt(treeCount, transform.matrix);
      treeCount += 1;
    }
    trunks.count = treeCount;
    crowns.count = treeCount;
    trunks.castShadow = true;
    crowns.castShadow = true;
    trunks.userData.sharedAsset = true;
    crowns.userData.sharedAsset = true;
    group.add(trunks, crowns);

    for (const landmarkId of manifest.landmarks) {
      const site = SETTLEMENTS.find((entry) => entry.id === landmarkId);
      const dungeon = DUNGEONS.find((entry) => entry.id === landmarkId);
      const discovery = DISCOVERIES.find((entry) => entry.id === landmarkId);
      let landmark: THREE.Group | undefined;
      let position: Vec3State | undefined;
      if (site) {
        landmark = site.kind === "city" ? createCity(site.id) : createPort(site.id);
        position = site.position;
      } else if (dungeon) {
        if (!this.authoredLandmarks.has("dungeon")) {
          landmark = createDungeonEntrance(dungeon.id);
        }
        position = dungeon.position;
      } else if (discovery) {
        landmark = createDiscovery(discovery.id);
        position = discovery.position;
      }
      if (!landmark || !position) continue;
      landmark.position.set(position.x, gloamTerrainHeight(position.x, position.z), position.z);
      if (
        site?.id === "vesperhold" &&
        this.authoredLandmarks.has("cathedral")
      ) {
        const cathedral = landmark.getObjectByName("vesper-cathedral");
        if (cathedral) cathedral.visible = false;
      }
      if (
        site?.id === "blackthorn" &&
        this.authoredLandmarks.has("keep")
      ) {
        const keep = landmark.getObjectByName("procedural-blackthorn-keep");
        if (keep) keep.visible = false;
      }
      if (site?.kind === "port" && this.authoredLandmarks.has("port")) {
        const kit = landmark.getObjectByName("procedural-port-landmarks");
        if (kit) kit.visible = false;
      }
      group.add(landmark);
      landmark.traverse((object) => {
        if (object.userData.cameraCollision) {
          this.collisionMeshes.push(object);
          cellCollisionMeshes.push(object);
        }
      });
      cellCollisionBoxes.push(
        ...collisionBoxesForObject(landmark, "gloam-coast"),
      );
    }
    this.collisionBoxes.push(...cellCollisionBoxes);
    this.overworld.add(group);
    const runtime = {
      group,
      acquired,
      collisionBoxes: cellCollisionBoxes,
      collisionMeshes: cellCollisionMeshes,
    };
    this.cells.set(id, runtime);
    return runtime;
  }

  private disposeCell(id: WorldCellId) {
    const runtime = this.cells.get(id);
    if (!runtime) return;
    runtime.group.removeFromParent();
    runtime.group.traverse((object) => {
      if (!(object instanceof THREE.Mesh || object instanceof THREE.Points)) return;
      if (object.geometry && !object.geometry.userData.sharedAsset) {
        object.geometry.dispose();
      }
      const surfaces = Array.isArray(object.material)
        ? object.material
        : [object.material];
      for (const surface of surfaces) {
        if (!surface.userData.sharedAsset) surface.dispose();
      }
    });
    for (const key of runtime.acquired) this.registry.release(key);
    for (const box of runtime.collisionBoxes) {
      const index = this.collisionBoxes.indexOf(box);
      if (index >= 0) this.collisionBoxes.splice(index, 1);
    }
    for (const mesh of runtime.collisionMeshes) {
      const index = this.collisionMeshes.indexOf(mesh);
      if (index >= 0) this.collisionMeshes.splice(index, 1);
    }
    this.cells.delete(id);
  }

  resolveMovement(
    region: RegionId,
    position: Vec3State,
    desired: Vec3State,
  ) {
    let nextX = position.x + desired.x;
    let nextZ = position.z + desired.z;
    let hitWall = false;
    if (region === "gloam-coast") {
      const clampedX = THREE.MathUtils.clamp(nextX, WORLD_BOUNDS.minX + 2, WORLD_BOUNDS.maxX - 2);
      const clampedZ = THREE.MathUtils.clamp(nextZ, WORLD_BOUNDS.minZ + 2, WORLD_BOUNDS.maxZ - 2);
      hitWall ||= clampedX !== nextX || clampedZ !== nextZ;
      nextX = clampedX;
      nextZ = clampedZ;
      for (const box of this.collisionBoxes) {
        if (box.region !== region) continue;
        const inside =
          Math.abs(nextX - box.centerX) < box.halfX + 0.45 &&
          Math.abs(nextZ - box.centerZ) < box.halfZ + 0.45;
        if (!inside) continue;
        hitWall = true;
        nextX = position.x;
        nextZ = position.z;
        break;
      }
    } else {
      const clampedX = THREE.MathUtils.clamp(nextX, -23.5, 23.5);
      const clampedZ = THREE.MathUtils.clamp(nextZ, -114, 12);
      hitWall ||= clampedX !== nextX || clampedZ !== nextZ;
      nextX = clampedX;
      nextZ = clampedZ;
    }
    const floor = this.heightAt(region, nextX, nextZ);
    const nextY = position.y + desired.y;
    const grounded = nextY <= floor + 0.08;
    return {
      movement: {
        x: nextX - position.x,
        y: (grounded ? floor : nextY) - position.y,
        z: nextZ - position.z,
      },
      grounded,
      hitWall,
    };
  }

  setReflections(enabled: boolean) {
    this.waterMaterial.roughness = enabled ? 0.16 : 0.54;
    this.waterMaterial.clearcoat = enabled ? 0.82 : 0.18;
    this.waterMaterial.needsUpdate = true;
  }

  installAuthoredLandmark(
    kind: "cathedral" | "keep" | "port" | "dungeon",
    root: THREE.Group,
  ) {
    this.authoredLandmarks.add(kind);
    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const surfaces = Array.isArray(object.material)
        ? object.material
        : [object.material];
      for (const surface of surfaces) {
        const standardSurface = surface as THREE.MeshStandardMaterial;
        if (!standardSurface.isMeshStandardMaterial) continue;
        const label = standardSurface.name.toLowerCase();
        if (/(slate|roof)/.test(label)) {
          standardSurface.map = loadTexture(
            "/textures/gloam/wet-slate.jpg",
            5,
            5,
          );
          standardSurface.bumpMap = standardSurface.map;
          standardSurface.bumpScale = 0.1;
        } else if (/(stone|limestone|basalt|crypt)/.test(label)) {
          standardSurface.map = loadTexture(
            "/textures/gloam/limestone-ashlar.jpg",
            6,
            6,
          );
          standardSurface.bumpMap = standardSurface.map;
          standardSurface.bumpScale = 0.085;
        }
        standardSurface.needsUpdate = true;
      }
    });
    const place = (
      source: THREE.Group,
      x: number,
      z: number,
      rotation = 0,
    ) => {
      source.position.set(x, gloamTerrainHeight(x, z), z);
      source.rotation.y = rotation;
      source.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.castShadow = true;
        object.receiveShadow = true;
        object.userData.cameraCollision = true;
        this.collisionMeshes.push(object);
      });
      this.overworld.add(source);
      this.collisionBoxes.push(
        ...collisionBoxesForObject(source, "gloam-coast"),
      );
    };
    if (kind === "cathedral") {
      const procedural = this.overworld.getObjectByName("vesper-cathedral");
      if (procedural) {
        procedural.visible = false;
        this.removeCollisionBoxesForRoot(procedural);
      }
      root.name = "authored-vesperhold-cathedral";
      place(root, 0, 232, Math.PI);
      return;
    }
    if (kind === "keep") {
      const oldKeep = this.overworld.getObjectByName(
        "procedural-blackthorn-keep",
      );
      if (oldKeep) {
        oldKeep.visible = false;
        this.removeCollisionBoxesForRoot(oldKeep);
      }
      root.name = "authored-blackthorn-keep";
      place(root, 650, -488, Math.PI);
      return;
    }
    if (kind === "port") {
      for (const port of SETTLEMENTS.filter(
        (entry) => entry.kind === "port",
      )) {
        const procedural = this.overworld
          .getObjectByName(`port-${port.id}`)
          ?.getObjectByName("procedural-port-landmarks");
        if (procedural) {
          procedural.visible = false;
          this.removeCollisionBoxesForRoot(procedural);
        }
      }
      const greyhaven = root.clone(true);
      greyhaven.name = "authored-greyhaven-landmarks";
      place(greyhaven, -760, 458, 0);
      root.name = "authored-orlas-landmarks";
      place(root, 760, 458, Math.PI);
      return;
    }
    for (const dungeon of DUNGEONS) {
      const procedural = this.overworld.getObjectByName(
        `entrance-${dungeon.id}`,
      );
      if (procedural) {
        procedural.visible = false;
        this.removeCollisionBoxesForRoot(procedural);
      }
    }
    for (const [index, dungeon] of DUNGEONS.entries()) {
      const arch = index === DUNGEONS.length - 1 ? root : root.clone(true);
      arch.name = `authored-${dungeon.id}-arch`;
      place(arch, dungeon.position.x, dungeon.position.z, Math.PI);
    }
  }

  dispose() {
    this.streamer.dispose();
    const textures = new Set<THREE.Texture>();
    this.group.traverse((object) => {
      if (!(object instanceof THREE.Mesh || object instanceof THREE.Points)) return;
      if (!object.userData.sharedAsset) {
        if (object.geometry && !object.geometry.userData.sharedAsset) object.geometry.dispose();
        const surfaces = Array.isArray(object.material) ? object.material : [object.material];
        for (const surface of surfaces) {
          const textured = surface as THREE.MeshStandardMaterial;
          if (textured.map) textures.add(textured.map);
          if (textured.bumpMap) textures.add(textured.bumpMap);
          if (textured.normalMap) textures.add(textured.normalMap);
          if (textured.roughnessMap) textures.add(textured.roughnessMap);
          if (!surface.userData.sharedAsset) surface.dispose();
        }
      }
    });
    this.registry.dispose();
    for (const texture of textureCache.values()) textures.add(texture);
    if (surfaceDetail) textures.add(surfaceDetail);
    for (const texture of textures) texture.dispose();
    textureCache.clear();
    surfaceDetail = null;
    this.cells.clear();
    this.interiors.clear();
    this.collisionMeshes.length = 0;
  }
}

export function buildGloamWorld(): GloamWorldRuntime {
  return new WorldRuntime();
}
