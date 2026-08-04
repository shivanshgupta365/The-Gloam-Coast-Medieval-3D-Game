"use client";

import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { AssetRegistry } from "./asset-registry";
import {
  shadowCasterCellRadiusForPreset,
  shadowUpdateIntervalForPreset,
} from "./quality";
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
  LAKES,
  OVERWORLD_ENVIRONMENT,
  ROADS,
  SETTLEMENTS,
  WORLD_BOUNDS,
  WORLD_CELL_SIZE,
  cellKey,
  worldToCell,
} from "./world-data";
import {
  selectActiveCells,
  streamingSignature,
  streamingRadiusForPreset,
  WorldStreamer,
} from "./world-streamer";

type AuthoredLandmarkKind =
  | "cathedral"
  | "keep"
  | "port"
  | "dungeon"
  | "village"
  | "guild"
  | "market"
  | "lake";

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
  centerX: number;
  centerZ: number;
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
  ): WorldCellId[] | null;
  heightAt(region: RegionId, x: number, z: number): number;
  resolveMovement(
    region: RegionId,
    position: Vec3State,
    desired: Vec3State,
  ): { movement: Vec3State; grounded: boolean; hitWall: boolean };
  environment(region: RegionId): EnvironmentSettings;
  setReflections(enabled: boolean): void;
  setShadowQuality(size: number): void;
  prewarmLandmarkCells(): void;
  warmDestination(
    position: Vec3State,
    quality: GraphicsSettings,
  ): readonly WorldCellId[];
  collisionMeshesNear(
    region: RegionId,
    position: Vec3State,
    radius?: number,
  ): readonly THREE.Object3D[];
  installAuthoredLandmark(
    kind: AuthoredLandmarkKind,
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
const worldOwnedMaterials = new Map<string, THREE.Material>();
let worldRuntimeOwners = 0;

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

export function ensureGeometryUv(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute("position");
  const existingUv = geometry.getAttribute("uv");
  if (!position || position.itemSize < 3 || position.count === 0) return false;
  if (existingUv?.count === position.count) return false;

  let normal = geometry.getAttribute("normal");
  if (!normal || normal.count !== position.count) {
    geometry.computeVertexNormals();
    normal = geometry.getAttribute("normal");
  }
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox;
  if (!bounds || !normal) return false;

  const spanX = Math.max(bounds.max.x - bounds.min.x, Number.EPSILON);
  const spanY = Math.max(bounds.max.y - bounds.min.y, Number.EPSILON);
  const spanZ = Math.max(bounds.max.z - bounds.min.z, Number.EPSILON);
  const uv = new Float32Array(position.count * 2);
  for (let index = 0; index < position.count; index += 1) {
    const x = position.getX(index);
    const y = position.getY(index);
    const z = position.getZ(index);
    const nx = Math.abs(normal.getX(index));
    const ny = Math.abs(normal.getY(index));
    const nz = Math.abs(normal.getZ(index));
    if (nx >= ny && nx >= nz) {
      uv[index * 2] = (z - bounds.min.z) / spanZ;
      uv[index * 2 + 1] = (y - bounds.min.y) / spanY;
    } else if (ny >= nx && ny >= nz) {
      uv[index * 2] = (x - bounds.min.x) / spanX;
      uv[index * 2 + 1] = (z - bounds.min.z) / spanZ;
    } else {
      uv[index * 2] = (x - bounds.min.x) / spanX;
      uv[index * 2 + 1] = (y - bounds.min.y) / spanY;
    }
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return true;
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

function cachedStandard(
  key: string,
  color: THREE.ColorRepresentation,
  roughness = 0.8,
  metalness = 0.04,
  texture?: {
    path: string;
    repeatX: number;
    repeatY: number;
    bumpScale?: number;
  },
) {
  const cached = worldOwnedMaterials.get(key);
  if (cached) return cached;
  let surface = standard(color, roughness, metalness);
  if (texture) {
    surface = applySurfaceTexture(
      surface,
      texture.path,
      texture.repeatX,
      texture.repeatY,
      texture.bumpScale,
    ) as THREE.MeshStandardMaterial;
  }
  shared(surface);
  worldOwnedMaterials.set(key, surface);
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

export const WORLD_HLOD_SEGMENTS = { x: 40, z: 30 } as const;

function createWorldTerrainHlod() {
  const width = WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX;
  const depth = WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ;
  const centerX = (WORLD_BOUNDS.minX + WORLD_BOUNDS.maxX) / 2;
  const centerZ = (WORLD_BOUNDS.minZ + WORLD_BOUNDS.maxZ) / 2;
  const geometry = new THREE.PlaneGeometry(
    width,
    depth,
    WORLD_HLOD_SEGMENTS.x,
    WORLD_HLOD_SEGMENTS.z,
  );
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position;
  const colors: number[] = [];
  const moor = new THREE.Color(0x7d826f);
  const fen = new THREE.Color(0x657c76);
  const highland = new THREE.Color(0x93917d);
  for (let index = 0; index < positions.count; index += 1) {
    const x = centerX + positions.getX(index);
    const z = centerZ + positions.getZ(index);
    const height = gloamTerrainHeight(x, z);
    positions.setY(index, height - 0.72);
    const color = z > 430
      ? moor.clone().lerp(fen, THREE.MathUtils.smoothstep(z, 430, 570))
      : moor.clone().lerp(highland, THREE.MathUtils.clamp((height + 5) / 35, 0, 1));
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const terrain = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      color: 0xb9b7a8,
      vertexColors: true,
      roughness: 1,
      metalness: 0,
    }),
  );
  terrain.name = "continuous-world-terrain-hlod";
  terrain.position.set(centerX, 0, centerZ);
  terrain.receiveShadow = false;
  terrain.renderOrder = -2;
  terrain.frustumCulled = false;
  return terrain;
}

export const WORLD_LANDMARK_HLOD_DRAW_CALLS = 4;

function createWorldLandmarkHlod() {
  const group = new THREE.Group();
  group.name = "continuous-world-landmark-hlod";
  group.renderOrder = -1;

  const settlementCount = SETTLEMENTS.length;
  const towerCount = settlementCount * 3;
  const towerGeometry = new THREE.BoxGeometry(7, 20, 7);
  const roofGeometry = new THREE.ConeGeometry(6.2, 8, 4);
  const towerMaterial = new THREE.MeshStandardMaterial({
    color: 0x625f5a,
    roughness: 1,
    metalness: 0,
  });
  const roofMaterial = new THREE.MeshStandardMaterial({
    color: 0x343b40,
    roughness: 0.96,
    metalness: 0.02,
  });
  const towers = new THREE.InstancedMesh(
    towerGeometry,
    towerMaterial,
    towerCount,
  );
  const roofs = new THREE.InstancedMesh(
    roofGeometry,
    roofMaterial,
    towerCount,
  );
  const transform = new THREE.Object3D();
  const towerMatrices: THREE.Matrix4[] = [];
  const roofMatrices: THREE.Matrix4[] = [];
  const instanceOwners: Array<{ x: number; z: number; radius: number }> = [];
  let towerIndex = 0;
  for (const [settlementIndex, settlement] of SETTLEMENTS.entries()) {
    const baseY = gloamTerrainHeight(
      settlement.position.x,
      settlement.position.z,
    );
    const spread = settlement.kind === "city" ? 24 : 17;
    const scale = settlement.kind === "city" ? 1 : 0.76;
    for (let index = 0; index < 3; index += 1) {
      const angle =
        (index / 3) * Math.PI * 2 + settlementIndex * 0.73;
      const x = settlement.position.x + Math.cos(angle) * spread;
      const z = settlement.position.z + Math.sin(angle) * spread;
      transform.position.set(x, baseY + 10 * scale, z);
      transform.rotation.set(0, angle * 0.5, 0);
      transform.scale.set(scale, scale, scale);
      transform.updateMatrix();
      towers.setMatrixAt(towerIndex, transform.matrix);
      towerMatrices.push(transform.matrix.clone());
      transform.position.y = baseY + 24 * scale;
      transform.rotation.y += Math.PI / 4;
      transform.updateMatrix();
      roofs.setMatrixAt(towerIndex, transform.matrix);
      roofMatrices.push(transform.matrix.clone());
      instanceOwners.push({
        x: settlement.position.x,
        z: settlement.position.z,
        radius: settlement.radius,
      });
      towerIndex += 1;
    }
  }
  towers.instanceMatrix.needsUpdate = true;
  roofs.instanceMatrix.needsUpdate = true;
  towers.castShadow = false;
  roofs.castShadow = false;
  towers.receiveShadow = false;
  roofs.receiveShadow = false;
  towers.frustumCulled = false;
  roofs.frustumCulled = false;

  const dungeonCount = DUNGEONS.length * 2;
  const dungeonPillars = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(2.1, 2.8, 11, 6),
    new THREE.MeshStandardMaterial({
      color: 0x514f4a,
      roughness: 1,
      metalness: 0,
    }),
    dungeonCount,
  );
  const dungeonCaps = new THREE.InstancedMesh(
    new THREE.BoxGeometry(8.5, 1.8, 3.2),
    towerMaterial,
    DUNGEONS.length,
  );
  let pillarIndex = 0;
  for (const dungeon of DUNGEONS) {
    const baseY = gloamTerrainHeight(dungeon.position.x, dungeon.position.z);
    for (const side of [-1, 1]) {
      transform.position.set(
        dungeon.position.x + side * 4.2,
        baseY + 5.5,
        dungeon.position.z,
      );
      transform.rotation.set(0, 0, 0);
      transform.scale.set(1, 1, 1);
      transform.updateMatrix();
      dungeonPillars.setMatrixAt(pillarIndex, transform.matrix);
      pillarIndex += 1;
    }
    transform.position.set(
      dungeon.position.x,
      baseY + 11,
      dungeon.position.z,
    );
    transform.updateMatrix();
    dungeonCaps.setMatrixAt(DUNGEONS.indexOf(dungeon), transform.matrix);
  }
  dungeonPillars.instanceMatrix.needsUpdate = true;
  dungeonCaps.instanceMatrix.needsUpdate = true;
  dungeonPillars.castShadow = false;
  dungeonCaps.castShadow = false;
  dungeonPillars.frustumCulled = false;
  dungeonCaps.frustumCulled = false;
  const hiddenMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  group.userData.updateNearPlayer = (player: Vec3State) => {
    for (let index = 0; index < instanceOwners.length; index += 1) {
      const owner = instanceOwners[index];
      const near =
        Math.hypot(player.x - owner.x, player.z - owner.z) < owner.radius * 1.9;
      towers.setMatrixAt(index, near ? hiddenMatrix : towerMatrices[index]);
      roofs.setMatrixAt(index, near ? hiddenMatrix : roofMatrices[index]);
    }
    towers.instanceMatrix.needsUpdate = true;
    roofs.instanceMatrix.needsUpdate = true;
  };
  group.add(towers, roofs, dungeonPillars, dungeonCaps);
  return group;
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
  const wallSurface = cachedStandard(
    `house-wall:${wallColor}`,
    wallColor,
    0.92,
    0.02,
    {
      path: "/textures/gloam/limestone-ashlar.jpg",
      repeatX: 2,
      repeatY: 2,
      bumpScale: 0.075,
    },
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
  const roofSurface = cachedStandard(
    `house-roof:${roofColor}`,
    roofColor,
    0.84,
    0.02,
    {
      path: "/textures/gloam/wet-slate.jpg",
      repeatX: 3,
      repeatY: 3,
      bumpScale: 0.09,
    },
  );
  const roof = new THREE.Mesh(
    roofGeometry(width + 0.5, Math.min(2.8, height * 0.45), depth + 0.7),
    roofSurface,
  );
  roof.position.y = height;
  roof.castShadow = true;
  const foundation = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.32, 0.42, depth + 0.32),
    cachedStandard("house-foundation", 0x343536, 0.98, 0.01),
  );
  foundation.position.y = 0.21;
  foundation.receiveShadow = true;
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 1.85, 0.09),
    cachedStandard("house-door", 0x34271f, 0.86, 0.02),
  );
  door.position.set(0, 0.925, -depth / 2 - 0.05);
  const windowMaterial = worldOwnedMaterials.get("house-window") ??
    shared(
      new THREE.MeshStandardMaterial({
        color: 0xe9bb67,
        emissive: 0xb46920,
        emissiveIntensity: 1.7,
        roughness: 0.46,
      }),
    );
  worldOwnedMaterials.set("house-window", windowMaterial);
  const windowGeometry = new THREE.PlaneGeometry(0.58, 0.75);
  const windows = new THREE.InstancedMesh(windowGeometry, windowMaterial, 2);
  const windowTransform = new THREE.Object3D();
  for (const side of [-1, 1]) {
    windowTransform.position.set(
      side * width * 0.25,
      height * 0.58,
      -depth / 2 - 0.055,
    );
    windowTransform.rotation.set(0, Math.PI, 0);
    windowTransform.scale.set(1, 1, 1);
    windowTransform.updateMatrix();
    windows.setMatrixAt(side === -1 ? 0 : 1, windowTransform.matrix);
  }
  windows.instanceMatrix.needsUpdate = true;

  const timberMaterial = cachedStandard(
    "house-timber",
    0x2d211a,
    0.9,
    0.01,
  );
  const beamGeometry = new THREE.BoxGeometry(0.16, 1, 0.13);
  const facadeBeams = new THREE.InstancedMesh(
    beamGeometry,
    timberMaterial,
    7,
  );
  const beamTransform = new THREE.Object3D();
  const facadeZ = -depth / 2 - 0.105;
  const beamSpecs = [
    { x: -width * 0.38, y: height * 0.55, sx: 1, sy: height * 0.86, rz: 0 },
    { x: width * 0.38, y: height * 0.55, sx: 1, sy: height * 0.86, rz: 0 },
    { x: 0, y: height * 0.55, sx: 1, sy: height * 0.86, rz: 0 },
    { x: 0, y: height * 0.32, sx: 1, sy: width * 0.9, rz: Math.PI / 2 },
    { x: 0, y: height * 0.75, sx: 1, sy: width * 0.9, rz: Math.PI / 2 },
    { x: -width * 0.19, y: height * 0.56, sx: 1, sy: height * 0.44, rz: -0.55 },
    { x: width * 0.19, y: height * 0.56, sx: 1, sy: height * 0.44, rz: 0.55 },
  ];
  for (const [index, spec] of beamSpecs.entries()) {
    beamTransform.position.set(spec.x, spec.y, facadeZ);
    beamTransform.rotation.set(0, 0, spec.rz);
    beamTransform.scale.set(spec.sx, spec.sy, 1);
    beamTransform.updateMatrix();
    facadeBeams.setMatrixAt(index, beamTransform.matrix);
  }
  facadeBeams.instanceMatrix.needsUpdate = true;
  facadeBeams.castShadow = true;

  const chimney = new THREE.Mesh(
    new THREE.BoxGeometry(0.72, Math.max(1.4, height * 0.24), 0.72),
    cachedStandard("house-chimney", 0x4d4842, 0.96, 0.01),
  );
  chimney.position.set(
    width * 0.27,
    height + Math.min(2.8, height * 0.45) * 0.72,
    depth * 0.18,
  );
  chimney.castShadow = true;
  group.add(
    foundation,
    wall,
    roof,
    door,
    windows,
    facadeBeams,
    chimney,
  );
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
    standard(0xf1eee8, 0.93, 0.02),
    "/textures/gloam/limestone-ashlar.jpg",
    5,
    5,
    0.08,
  );
  const darkRoof = applySurfaceTexture(
    standard(0xaeb4ba, 0.74, 0.12),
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

function createLanternRing(radius: number) {
  const group = new THREE.Group();
  group.name = "lantern-ring";
  const count = 12;
  const posts = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.07, 0.11, 3.1, 7),
    cachedStandard("lantern-post", 0x262a2c, 0.42, 0.72),
    count,
  );
  const lanternMaterial = worldOwnedMaterials.get("lantern-glow") ??
    shared(
      new THREE.MeshStandardMaterial({
        color: 0xffd38a,
        emissive: 0xff8a2e,
        emissiveIntensity: 5,
        roughness: 0.2,
      }),
    );
  worldOwnedMaterials.set("lantern-glow", lanternMaterial);
  const lanterns = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.22, 0),
    lanternMaterial,
    count,
  );
  const transform = new THREE.Object3D();
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2;
    const x = Math.cos(angle) * (radius - 18);
    const z = Math.sin(angle) * (radius - 18);
    transform.position.set(x, 1.55, z);
    transform.scale.set(1, 1, 1);
    transform.rotation.set(0, 0, 0);
    transform.updateMatrix();
    posts.setMatrixAt(index, transform.matrix);
    transform.position.y = 3.22;
    transform.updateMatrix();
    lanterns.setMatrixAt(index, transform.matrix);
    const light = new THREE.PointLight(0xff9a45, 2.2, 22, 2);
    light.position.set(x, 3.22, z);
    light.userData.lantern = true;
    group.add(light);
  }
  posts.instanceMatrix.needsUpdate = true;
  lanterns.instanceMatrix.needsUpdate = true;
  posts.castShadow = true;
  group.add(posts, lanterns);
  return group;
}

function createCityStreets(radius: number) {
  const geometries: THREE.BufferGeometry[] = [];
  const addBox = (
    width: number,
    depth: number,
    x: number,
    z: number,
  ) => {
    const geometry = new THREE.BoxGeometry(width, 0.14, depth);
    geometry.translate(x, 0.07, z);
    geometries.push(geometry);
  };
  addBox(13, radius * 1.86, 0, 0);
  addBox(radius * 1.72, 11, 0, radius * 0.24);
  addBox(radius * 1.58, 7, 0, -radius * 0.43);
  addBox(7, radius * 1.55, -radius * 0.43, 0);
  addBox(7, radius * 1.55, radius * 0.43, 0);
  const plaza = new THREE.CylinderGeometry(
    radius * 0.22,
    radius * 0.22,
    0.16,
    32,
  );
  plaza.translate(0, 0.08, radius * 0.24);
  geometries.push(plaza);
  const merged = mergeGeometries(geometries, false);
  for (const geometry of geometries) geometry.dispose();
  if (!merged) return new THREE.Group();
  const streets = new THREE.Mesh(
    merged,
    cachedStandard(
      "city-streets",
      0xf0e7da,
      0.98,
      0,
      {
        path: "/textures/gloam/king-road.jpg",
        repeatX: 2,
        repeatY: 10,
        bumpScale: 0.1,
      },
    ),
  );
  streets.name = "cobbled-city-streets";
  streets.receiveShadow = true;
  const group = new THREE.Group();
  group.add(streets);
  return group;
}

function createStreetFurniture(seed: number, radius: number) {
  const group = new THREE.Group();
  group.name = "street-furniture";
  const random = seededRandom(seed);
  const crateCount = 18;
  const crates = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.9, 0.9, 0.9),
    cachedStandard("street-crates", 0x4b3525, 0.88, 0.01),
    crateCount,
  );
  const transform = new THREE.Object3D();
  for (let index = 0; index < crateCount; index += 1) {
    const side = index % 2 ? -1 : 1;
    const along = -radius * 0.62 + (index / (crateCount - 1)) * radius * 1.24;
    transform.position.set(
      side * (8.4 + random() * 3.2),
      0.45,
      along + (random() - 0.5) * 5,
    );
    const scale = 0.72 + random() * 0.48;
    transform.scale.set(scale, scale, scale);
    transform.rotation.set(0, random() * Math.PI * 0.5, 0);
    transform.updateMatrix();
    crates.setMatrixAt(index, transform.matrix);
  }
  crates.castShadow = true;
  crates.receiveShadow = true;
  crates.instanceMatrix.needsUpdate = true;

  const barrelCount = 12;
  const barrels = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.42, 0.48, 1.05, 10),
    cachedStandard("street-barrels", 0x3b2a20, 0.82, 0.02),
    barrelCount,
  );
  for (let index = 0; index < barrelCount; index += 1) {
    const side = index % 2 ? -1 : 1;
    transform.position.set(
      side * (radius * 0.43 + 5),
      0.53,
      -radius * 0.5 + (index / (barrelCount - 1)) * radius,
    );
    transform.scale.setScalar(0.82 + random() * 0.3);
    transform.rotation.set(0, random() * Math.PI, 0);
    transform.updateMatrix();
    barrels.setMatrixAt(index, transform.matrix);
  }
  barrels.castShadow = true;
  barrels.instanceMatrix.needsUpdate = true;
  group.add(crates, barrels);
  return group;
}

function createGatehouse(
  radius: number,
  stone: THREE.Material,
  roof: THREE.Material,
) {
  const group = new THREE.Group();
  group.name = "south-gatehouse";
  for (const side of [-1, 1]) {
    const tower = createTower(5.2, 17, stone, roof);
    tower.position.set(side * 12, 0, radius - 1);
    group.add(tower);
  }
  const lintel = new THREE.Mesh(
    new THREE.BoxGeometry(16, 3.5, 4.8),
    stone,
  );
  lintel.position.set(0, 14.5, radius - 1);
  lintel.castShadow = true;
  const bannerMaterial = cachedStandard(
    "gate-banner",
    0x5a1820,
    0.92,
    0.01,
  );
  const banners = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(2.1, 5.2, 1, 3),
    bannerMaterial,
    2,
  );
  const transform = new THREE.Object3D();
  for (const side of [-1, 1]) {
    transform.position.set(side * 6, 11.4, radius - 3.43);
    transform.rotation.set(0, 0, 0);
    transform.scale.set(1, 1, 1);
    transform.updateMatrix();
    banners.setMatrixAt(side === -1 ? 0 : 1, transform.matrix);
  }
  banners.instanceMatrix.needsUpdate = true;
  group.add(lintel, banners);
  addLantern(group, -7.3, 7.5, radius - 3.5, 3.2);
  addLantern(group, 7.3, 7.5, radius - 3.5, 3.2);
  return group;
}

function batchStaticSettlement(root: THREE.Group) {
  root.updateWorldMatrix(true, true);
  const rootInverse = root.matrixWorld.clone().invert();
  const batches = new Map<
    string,
    {
      material: THREE.Material;
      geometries: THREE.BufferGeometry[];
    }
  >();
  const sources: THREE.Mesh[] = [];
  const collisionProxyMaterial = cachedStandard(
    "collision-proxy",
    0x000000,
    1,
    0,
  );
  collisionProxyMaterial.visible = false;

  root.traverse((object) => {
    if (
      !(object instanceof THREE.Mesh) ||
      object instanceof THREE.InstancedMesh ||
      object.userData.noBatch ||
      object.material instanceof Array ||
      object.material.transparent
    ) {
      return;
    }
    if (object.userData.cameraCollision) {
      const bounds = new THREE.Box3().setFromObject(object);
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3()).applyMatrix4(
        rootInverse,
      );
      const proxy = markCollision(
        new THREE.Mesh(
          new THREE.BoxGeometry(size.x, size.y, size.z),
          collisionProxyMaterial,
        ),
      );
      proxy.name = "settlement-collision-proxy";
      proxy.userData.noBatch = true;
      proxy.position.copy(center);
      root.add(proxy);
      object.userData.cameraCollision = false;
    }
    const material = object.material as THREE.Material;
    const entry = batches.get(material.uuid) ?? {
      material,
      geometries: [],
    };
    const localMatrix = rootInverse.clone().multiply(object.matrixWorld);
    entry.geometries.push(object.geometry.clone().applyMatrix4(localMatrix));
    batches.set(material.uuid, entry);
    sources.push(object);
  });

  for (const source of sources) source.removeFromParent();
  const disposed = new Set<THREE.BufferGeometry>();
  for (const source of sources) {
    if (disposed.has(source.geometry)) continue;
    source.geometry.dispose();
    disposed.add(source.geometry);
  }
  let batchIndex = 0;
  for (const entry of batches.values()) {
    const geometry = mergeGeometries(entry.geometries, false);
    for (const source of entry.geometries) source.dispose();
    if (!geometry) continue;
    const mesh = new THREE.Mesh(geometry, entry.material);
    mesh.name = `settlement-batch-${batchIndex}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    batchIndex += 1;
  }
}

function createCity(id: string) {
  const group = new THREE.Group();
  group.name = `city-${id}`;
  const blackthorn = id === "blackthorn";
  const dunmere = id === "dunmere";
  const stone = applySurfaceTexture(
    standard(
      blackthorn ? 0xc9ced0 : dunmere ? 0xded8cf : 0xebe8e1,
      0.94,
      0.03,
    ),
    "/textures/gloam/limestone-ashlar.jpg",
    5,
    5,
    0.085,
  );
  const roof = applySurfaceTexture(
    standard(blackthorn ? 0x8e989f : 0xaaa4ad, 0.82, 0.08),
    "/textures/gloam/wet-slate.jpg",
    4,
    4,
    0.1,
  );
  const radius = blackthorn ? 115 : id === "vesperhold" ? 120 : 96;
  const wallHeight = blackthorn ? 13 : 10;
  group.add(createCityStreets(radius));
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
  group.add(createGatehouse(radius, stone, roof));

  const random = seededRandom(id === "vesperhold" ? 111 : id === "dunmere" ? 222 : 333);
  const houseCount = id === "vesperhold" ? 28 : 22;
  const candidates: Array<{ x: number; z: number; rotation: number }> = [];
  const columns = [-0.68, -0.43, -0.21, 0.21, 0.43, 0.68];
  const rows = [-0.66, -0.42, -0.18, 0.08, 0.36, 0.65];
  for (const row of rows) {
    for (const column of columns) {
      const x = column * radius;
      const z = row * radius;
      const cathedralClearance =
        id === "vesperhold" &&
        Math.abs(x) < radius * 0.3 &&
        z > -radius * 0.42 &&
        z < radius * 0.16;
      const keepClearance =
        blackthorn &&
        Math.abs(x) < radius * 0.31 &&
        z > -radius * 0.42 &&
        z < radius * 0.12;
      const marketClearance =
        dunmere &&
        Math.abs(x) < radius * 0.27 &&
        z > radius * 0.05 &&
        z < radius * 0.42;
      if (cathedralClearance || keepClearance || marketClearance) continue;
      candidates.push({
        x,
        z,
        rotation: column < 0 ? -Math.PI / 2 : Math.PI / 2,
      });
    }
  }
  candidates.sort(() => random() - 0.5);
  for (let index = 0; index < houseCount; index += 1) {
    const plot = candidates[index];
    if (!plot) break;
    const width = 6 + random() * 5;
    const height = 5 + random() * (blackthorn ? 6 : 4);
    const house = createHouse(
      width,
      height,
      7 + random() * 5,
      dunmere ? 0xded6ca : blackthorn ? 0xc6cacc : 0xe8e2d8,
      blackthorn ? 0x8b969d : 0xa8a0aa,
    );
    house.position.set(
      plot.x + (random() - 0.5) * 3.5,
      0,
      plot.z + (random() - 0.5) * 3.5,
    );
    house.rotation.y = plot.rotation + (random() - 0.5) * 0.08;
    group.add(house);
  }
  group.add(
    createStreetFurniture(
      id === "vesperhold" ? 711 : id === "dunmere" ? 722 : 733,
      radius,
    ),
  );
  batchStaticSettlement(group);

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
  group.add(createLanternRing(radius));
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
      id === "greyhaven" ? 0xd9d2c8 : 0xcbd9de,
      id === "greyhaven" ? 0xa09aa2 : 0x91a2ab,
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
  batchStaticSettlement(group);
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

function createVillage(id: string) {
  const group = new THREE.Group();
  group.name = `village-${id}`;
  const seed = id === "bellcross" ? 610 : id === "fenwatch" ? 620 : id === "rowanstead" ? 630 : 640;
  const random = seededRandom(seed);
  const palette =
    id === "fenwatch"
      ? [0x7b786d, 0x454941]
      : id === "rowanstead"
        ? [0x9a8d74, 0x39483c]
        : id === "saltmere"
          ? [0xa49b87, 0x47545b]
          : [0xa99b82, 0x55453b];
  const houseCount = id === "bellcross" ? 11 : 9;
  for (let index = 0; index < houseCount; index += 1) {
    const angle = (index / houseCount) * Math.PI * 2 + random() * 0.25;
    const radius = 27 + (index % 3) * 10 + random() * 5;
    const house = createHouse(
      6 + random() * 3,
      5 + random() * 2.5,
      7 + random() * 3,
      palette[0],
      palette[1],
    );
    house.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    house.rotation.y = -angle + Math.PI / 2;
    group.add(house);
  }
  if (id === "bellcross") {
    for (const side of [-1, 1]) {
      const field = new THREE.Mesh(
        new THREE.PlaneGeometry(46, 22),
        standard(side < 0 ? 0x8b7546 : 0x73683f, 1),
      );
      field.rotation.x = -Math.PI / 2;
      field.position.set(side * 48, 0.08, 18);
      field.receiveShadow = true;
      group.add(field);
    }
  }
  if (id === "fenwatch") {
    for (const side of [-1, 1]) {
      const boardwalk = markCollision(
        new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.5, 58), standard(0x44372a, 0.96)),
      );
      boardwalk.position.set(side * 13, 0.45, 1);
      group.add(boardwalk);
    }
  }
  const square = new THREE.Mesh(
    new THREE.CylinderGeometry(15, 15.5, 0.3, 16),
    standard(0x817665, 0.98),
  );
  square.position.y = 0.15;
  square.receiveShadow = true;
  group.add(square, createLanternRing(42));
  batchStaticSettlement(group);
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
  private readonly persistentCollisionBoxes: CollisionBox[] = [];
  private readonly persistentCollisionMeshes: THREE.Object3D[] = [];
  private readonly nearbyCollisionBoxes: CollisionBox[] = [];
  private readonly nearbyCollisionMeshes: THREE.Object3D[] = [];
  private collisionBoxCellX = Number.NaN;
  private collisionBoxCellZ = Number.NaN;
  private collisionMeshSignature = "";
  private readonly persistentShadowRoots = new Set<THREE.Object3D>();
  private readonly authoredLandmarks = new Set<AuthoredLandmarkKind>();
  private readonly water: THREE.Mesh;
  private readonly waterMaterial: THREE.MeshPhysicalMaterial;
  private readonly rain: THREE.Points;
  private readonly sun = new THREE.DirectionalLight(0xcfd8dc, 3.8);
  private shadowElapsed = 0;
  private currentRegion: RegionId = "gloam-coast";
  private currentQualityPreset: GraphicsSettings["preset"] = "auto";
  private lastStreamingSignature = "";
  private activeCellIds: WorldCellId[] = [];
  private pendingCellPreloads: WorldCellId[] = [];
  private lastShadowSignature = "";
  private disposed = false;

  private removeCollisionBoxesForRoot(root: THREE.Object3D) {
    for (let index = this.collisionBoxes.length - 1; index >= 0; index -= 1) {
      const owner = this.collisionBoxes[index].owner;
      if (owner && (owner === root || root.getObjectById(owner.id))) {
        this.collisionBoxes.splice(index, 1);
      }
    }
    for (
      let index = this.persistentCollisionBoxes.length - 1;
      index >= 0;
      index -= 1
    ) {
      const owner = this.persistentCollisionBoxes[index].owner;
      if (owner && (owner === root || root.getObjectById(owner.id))) {
        this.persistentCollisionBoxes.splice(index, 1);
      }
    }
    for (const runtime of this.cells.values()) {
      for (let index = runtime.collisionBoxes.length - 1; index >= 0; index -= 1) {
        const owner = runtime.collisionBoxes[index].owner;
        if (owner && (owner === root || root.getObjectById(owner.id))) {
          runtime.collisionBoxes.splice(index, 1);
        }
      }
    }
  }

  constructor() {
    worldRuntimeOwners += 1;
    this.group.name = "gloam-coast-runtime";
    this.overworld.name = "streamed-overworld";
    const sky = createGradientSky();
    this.overworld.add(sky);
    const hemisphere = new THREE.HemisphereLight(0xd3dedd, 0x3a372e, 3.05);
    this.sun.position.set(-240, 330, 110);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.left = -120;
    this.sun.shadow.camera.right = 120;
    this.sun.shadow.camera.top = 120;
    this.sun.shadow.camera.bottom = -120;
    this.sun.shadow.camera.far = 700;
    this.overworld.add(
      hemisphere,
      this.sun,
      this.sun.target,
      createWorldTerrainHlod(),
      createWorldLandmarkHlod(),
      createRoads(),
    );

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
    for (const lake of LAKES) {
      const lakeWater = new THREE.Mesh(
        new THREE.CircleGeometry(lake.radius, 48),
        this.waterMaterial,
      );
      lakeWater.name = `water-${lake.id}`;
      lakeWater.rotation.x = -Math.PI / 2;
      lakeWater.position.set(lake.position.x, lake.position.y + 0.22, lake.position.z);
      lakeWater.receiveShadow = true;
      this.overworld.add(lakeWater);
    }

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

  prewarmLandmarkCells() {
    const ids = new Set<WorldCellId>();
    for (const landmark of [...SETTLEMENTS, ...DUNGEONS, ...LAKES]) {
      const [id] = selectActiveCells("gloam-coast", landmark.position, 0);
      if (id) ids.add(id);
    }
    const landmarkIds = [...ids];
    this.streamer.preload(landmarkIds);
  }

  warmDestination(position: Vec3State, quality: GraphicsSettings) {
    const radius = streamingRadiusForPreset(quality.preset);
    const activeIds = selectActiveCells("gloam-coast", position, radius);
    const retainedIds = selectActiveCells(
      "gloam-coast",
      position,
      radius + 1,
    );
    this.streamer.preload(retainedIds);

    // Materialize only the destination's center cell synchronously. Its HLOD
    // remains underneath while the remaining active and retained rings are
    // activated one per frame, avoiding a large travel-time allocation spike.
    const [centerId] = selectActiveCells("gloam-coast", position, 0);
    if (centerId && !this.cells.has(centerId)) {
      const runtime = this.createCell(centerId);
      runtime.group.visible = true;
    }
    this.queueCellPreloads([
      ...activeIds.filter((id) => id !== centerId),
      ...retainedIds.filter((id) => !activeIds.includes(id)),
    ]);
    return activeIds;
  }

  collisionMeshesNear(
    region: RegionId,
    position: Vec3State,
    radius = 1,
  ) {
    const signature = streamingSignature(region, position, radius);
    if (signature === this.collisionMeshSignature) {
      return this.nearbyCollisionMeshes;
    }
    this.collisionMeshSignature = signature;
    this.nearbyCollisionMeshes.length = 0;
    if (region === "gloam-coast") {
      for (const id of selectActiveCells(region, position, radius)) {
        const runtime = this.cells.get(id);
        if (!runtime) continue;
        this.nearbyCollisionMeshes.push(...runtime.collisionMeshes);
      }
      this.nearbyCollisionMeshes.push(...this.persistentCollisionMeshes);
      return this.nearbyCollisionMeshes;
    }
    for (const mesh of this.persistentCollisionMeshes) {
      if (mesh.userData.collisionRegion === region) {
        this.nearbyCollisionMeshes.push(mesh);
      }
    }
    return this.nearbyCollisionMeshes;
  }

  private queueCellPreloads(ids: readonly WorldCellId[]) {
    const queued = new Set(this.pendingCellPreloads);
    for (const id of ids) {
      if (this.cells.has(id) || queued.has(id)) continue;
      this.pendingCellPreloads.push(id);
      queued.add(id);
    }
  }

  private rememberShadowEligibility(root: THREE.Object3D) {
    root.traverse((object) => {
      if (object.castShadow) object.userData.shadowEligible = true;
    });
  }

  private setShadowCasters(root: THREE.Object3D, enabled: boolean) {
    root.traverse((object) => {
      if (object.userData.shadowEligible) object.castShadow = enabled;
    });
  }

  private refreshShadowCasters(
    player: Vec3State,
    quality: GraphicsSettings,
  ) {
    if (quality.shadowSize <= 0) return;
    const cellRadius = shadowCasterCellRadiusForPreset(quality.preset);
    const shadowDistance = WORLD_CELL_SIZE * cellRadius;
    const shadowDistanceSquared = shadowDistance * shadowDistance;
    for (const runtime of this.cells.values()) {
      this.refreshCellShadowCasters(runtime, player, shadowDistanceSquared);
    }
    for (const root of this.persistentShadowRoots) {
      const dx = root.position.x - player.x;
      const dz = root.position.z - player.z;
      this.setShadowCasters(
        root,
        dx * dx + dz * dz <= shadowDistanceSquared,
      );
    }
    this.lastShadowSignature = `${streamingSignature(
      "gloam-coast",
      player,
      0,
    )}:${quality.preset}:${quality.shadowSize}`;
  }

  private refreshCellShadowCasters(
    runtime: CellRuntime,
    player: Vec3State,
    shadowDistanceSquared: number,
  ) {
    const dx = runtime.centerX - player.x;
    const dz = runtime.centerZ - player.z;
    this.setShadowCasters(
      runtime.group,
      dx * dx + dz * dz <= shadowDistanceSquared,
    );
  }

  private collisionBoxesNear(position: Vec3State) {
    const cell = worldToCell(position.x, position.z);
    if (
      cell.x === this.collisionBoxCellX &&
      cell.z === this.collisionBoxCellZ
    ) {
      return this.nearbyCollisionBoxes;
    }
    this.collisionBoxCellX = cell.x;
    this.collisionBoxCellZ = cell.z;
    this.nearbyCollisionBoxes.length = 0;
    for (let dz = -1; dz <= 1; dz += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const runtime = this.cells.get(
          cellKey("gloam-coast", cell.x + dx, cell.z + dz),
        );
        if (runtime) {
          this.nearbyCollisionBoxes.push(...runtime.collisionBoxes);
        }
      }
    }
    this.nearbyCollisionBoxes.push(...this.persistentCollisionBoxes);
    return this.nearbyCollisionBoxes;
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
    const qualityChanged = quality.preset !== this.currentQualityPreset;
    if (qualityChanged) {
      this.currentQualityPreset = quality.preset;
      this.applyLanternBudget(this.group);
    }
    if (region !== this.currentRegion) {
      this.setRegion(region);
      this.lastStreamingSignature = "";
      this.pendingCellPreloads.length = 0;
    }
    const radius = streamingRadiusForPreset(quality.preset);
    const nextStreamingSignature = streamingSignature(region, player, radius);
    let activeCellsChanged: WorldCellId[] | null = null;
    if (nextStreamingSignature !== this.lastStreamingSignature) {
      const decision = this.streamer.update(region, player, radius);
      if (region === "gloam-coast") {
        for (const id of decision.unload) {
          const runtime = this.cells.get(id);
          if (runtime) runtime.group.visible = false;
        }
        const missingActiveCells: WorldCellId[] = [];
        for (const id of decision.active) {
          const runtime = this.cells.get(id);
          if (runtime) runtime.group.visible = true;
          else missingActiveCells.push(id);
        }
        const retainedIds = selectActiveCells(region, player, radius + 1);
        const retained = new Set(retainedIds);
        this.streamer.preload(retainedIds);
        this.pendingCellPreloads = this.pendingCellPreloads.filter((id) =>
          retained.has(id),
        );
        const activeMissing = new Set(missingActiveCells);
        this.pendingCellPreloads = [
          ...missingActiveCells,
          ...this.pendingCellPreloads.filter((id) => !activeMissing.has(id)),
        ];
        this.queueCellPreloads(
          retainedIds.filter((id) => !decision.active.includes(id)),
        );
        for (const id of this.cells.keys()) {
          if (!retained.has(id)) this.disposeCell(id);
        }
      }
      this.activeCellIds = decision.active;
      activeCellsChanged = this.activeCellIds;
      this.lastStreamingSignature = nextStreamingSignature;
      const landmarkHlod = this.overworld.getObjectByName(
        "continuous-world-landmark-hlod",
      );
      landmarkHlod?.userData.updateNearPlayer?.(player);
    }

    if (region === "gloam-coast") {
      const preloadId = this.pendingCellPreloads.shift();
      if (preloadId && !this.cells.has(preloadId)) {
        const runtime = this.createCell(preloadId);
        runtime.group.visible = this.activeCellIds.includes(preloadId);
        if (quality.shadowSize > 0) {
          const shadowRadius =
            WORLD_CELL_SIZE * shadowCasterCellRadiusForPreset(quality.preset);
          this.refreshCellShadowCasters(
            runtime,
            player,
            shadowRadius * shadowRadius,
          );
        }
      }
    }

    const shadowSignature = `${streamingSignature(
      "gloam-coast",
      player,
      0,
    )}:${quality.preset}:${quality.shadowSize}`;
    if (
      region === "gloam-coast" &&
      quality.shadowSize > 0 &&
      (qualityChanged || shadowSignature !== this.lastShadowSignature)
    ) {
      this.refreshShadowCasters(player, quality);
    }

    this.rain.visible = raining && quality.features.particles;
    this.rain.position.set(player.x, 0, player.z);
    const rainPositions = this.rain.geometry.attributes.position;
    const visibleRainCount = Math.min(
      rainPositions.count,
      quality.particleBudget,
    );
    this.rain.geometry.setDrawRange(0, visibleRainCount);
    if (this.rain.visible) {
      for (let index = 0; index < visibleRainCount; index += 1) {
        let y = rainPositions.getY(index) - delta * 24;
        if (y < 0) y += 55;
        rainPositions.setY(index, y);
      }
      rainPositions.needsUpdate = true;
    }
    this.waterMaterial.normalScale?.set(
      0.15 + Math.sin(elapsed * 0.28) * 0.04,
      0.16 + Math.cos(elapsed * 0.31) * 0.04,
    );
    const sunAngle = dayTime * Math.PI * 2 - Math.PI / 2;
    this.sun.position.set(
      player.x + Math.cos(sunAngle) * 350,
      Math.max(35, Math.sin(sunAngle) * 340),
      player.z + Math.sin(sunAngle * 0.7) * 260,
    );
    this.sun.target.position.set(player.x, 0, player.z);
    this.sun.intensity = 1.45 + Math.max(0, Math.sin(sunAngle)) * 3.4;
    if (quality.shadowSize > 0) {
      this.shadowElapsed += delta;
      const shadowInterval = shadowUpdateIntervalForPreset(quality.preset);
      if (this.shadowElapsed >= shadowInterval) {
        this.sun.shadow.needsUpdate = true;
        this.shadowElapsed = 0;
      }
    }
    return activeCellsChanged;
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
          if (object.userData.cameraCollision) {
            object.userData.collisionRegion = region;
            this.collisionMeshes.push(object);
            this.persistentCollisionMeshes.push(object);
          }
        });
        this.rememberShadowEligibility(interior);
        this.applyLanternBudget(interior);
        this.collisionMeshSignature = "";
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
    const low = new THREE.Color(0xf0f3ed);
    const high = new THREE.Color(0xfff8ec);
    const fen = new THREE.Color(0xcbdcd6);
    for (let index = 0; index < positions.count; index += 1) {
      const x = centerX + positions.getX(index);
      const z = centerZ + positions.getZ(index);
      const height = gloamTerrainHeight(x, z);
      positions.setY(index, height);
      const color =
        z > 440
          ? fen.clone().lerp(low, Math.max(0, Math.min(1, (500 - z) / 70)))
          : low.clone().lerp(high, THREE.MathUtils.clamp((height + 4) / 28, 0, 1));
      const variation = 0.94 + hash2D(x * 0.1, z * 0.1, 18) * 0.12;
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
        landmark =
          site.kind === "city"
            ? createCity(site.id)
            : site.kind === "port"
              ? createPort(site.id)
              : createVillage(site.id);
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
    this.rememberShadowEligibility(group);
    this.applyLanternBudget(group);
    const runtime = {
      group,
      acquired,
      collisionBoxes: cellCollisionBoxes,
      collisionMeshes: cellCollisionMeshes,
      centerX,
      centerZ,
    };
    this.cells.set(id, runtime);
    this.collisionBoxCellX = Number.NaN;
    this.collisionBoxCellZ = Number.NaN;
    this.collisionMeshSignature = "";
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
    this.collisionBoxCellX = Number.NaN;
    this.collisionBoxCellZ = Number.NaN;
    this.collisionMeshSignature = "";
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
      for (const box of this.collisionBoxesNear({
        x: nextX,
        y: position.y,
        z: nextZ,
      })) {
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

  setShadowQuality(size: number) {
    const enabled = size > 0;
    this.sun.castShadow = enabled;
    this.sun.shadow.autoUpdate = false;
    if (!enabled) {
      this.shadowElapsed = 0;
      return;
    }
    this.sun.shadow.needsUpdate = true;
    if (this.sun.shadow.mapSize.width === size) return;
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.sun.shadow.mapSize.set(size, size);
    this.sun.shadow.needsUpdate = true;
  }

  private applyLanternBudget(root: THREE.Object3D) {
    let lanternIndex = 0;
    const stride =
      this.currentQualityPreset === "ultra"
        ? 1
        : this.currentQualityPreset === "high"
          ? 2
          : this.currentQualityPreset === "auto"
            ? 4
            : Number.POSITIVE_INFINITY;
    root.traverse((object) => {
      if (!(object instanceof THREE.PointLight) || !object.userData.lantern) {
        return;
      }
      object.visible =
        Number.isFinite(stride) && lanternIndex % stride === 0;
      lanternIndex += 1;
    });
  }

  installAuthoredLandmark(
    kind: AuthoredLandmarkKind,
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
          ensureGeometryUv(object.geometry);
          standardSurface.map = loadTexture(
            "/textures/gloam/wet-slate.jpg",
            5,
            5,
          );
          standardSurface.bumpMap = standardSurface.map;
          standardSurface.bumpScale = 0.1;
        } else if (/(stone|limestone|basalt|crypt|plaster|foundation|paving|well)/.test(label)) {
          ensureGeometryUv(object.geometry);
          standardSurface.map = loadTexture(
            "/textures/gloam/limestone-ashlar.jpg",
            6,
            6,
          );
          standardSurface.bumpMap = standardSurface.map;
          standardSurface.bumpScale = 0.085;
        } else if (/(oak|timber|wood|frame|door|bench|counter)/.test(label)) {
          ensureGeometryUv(object.geometry);
          standardSurface.map = loadTexture(
            "/textures/lucid-earth-bark.jpg",
            4,
            4,
          );
          standardSurface.bumpMap = standardSurface.map;
          standardSurface.bumpScale = 0.075;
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
        object.userData.collisionRegion = "gloam-coast";
        this.collisionMeshes.push(object);
        this.persistentCollisionMeshes.push(object);
      });
      this.overworld.add(source);
      const boxes = collisionBoxesForObject(source, "gloam-coast");
      this.collisionBoxes.push(...boxes);
      this.persistentCollisionBoxes.push(...boxes);
      this.rememberShadowEligibility(source);
      this.persistentShadowRoots.add(source);
      this.collisionBoxCellX = Number.NaN;
      this.collisionBoxCellZ = Number.NaN;
      this.collisionMeshSignature = "";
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
    if (kind === "village") {
      const villages = SETTLEMENTS.filter((entry) => entry.kind === "village");
      for (const [index, village] of villages.entries()) {
        const kit = index === villages.length - 1 ? root : root.clone(true);
        kit.name = `authored-${village.id}-village-kit`;
        place(kit, village.position.x, village.position.z, index % 2 ? Math.PI : 0);
      }
      return;
    }
    if (kind === "guild") {
      const placements = [
        { name: "vesperhold", x: 34, z: 206, rotation: Math.PI },
        { name: "greyhaven", x: -792, z: 430, rotation: 0.35 },
      ];
      for (const [index, entry] of placements.entries()) {
        const hall = index === placements.length - 1 ? root : root.clone(true);
        hall.name = `authored-${entry.name}-guild-hall`;
        place(hall, entry.x, entry.z, entry.rotation);
      }
      return;
    }
    if (kind === "market") {
      const placements = [
        { name: "vesperhold", x: 0, z: 285, rotation: 0 },
        { name: "dunmere", x: -300, z: -135, rotation: 0.25 },
        { name: "saltmere", x: -470, z: 337, rotation: 0.1 },
      ];
      for (const [index, entry] of placements.entries()) {
        const market = index === placements.length - 1 ? root : root.clone(true);
        market.name = `authored-${entry.name}-market`;
        place(market, entry.x, entry.z, entry.rotation);
      }
      return;
    }
    if (kind === "lake") {
      for (const [index, lake] of LAKES.entries()) {
        const landmarks = index === LAKES.length - 1 ? root : root.clone(true);
        landmarks.name = `authored-${lake.id}-landmarks`;
        place(landmarks, lake.position.x, lake.position.z, index * 0.7);
      }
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
    if (this.disposed) return;
    this.disposed = true;
    worldRuntimeOwners = Math.max(0, worldRuntimeOwners - 1);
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
    const sharedTextures = new Set(textureCache.values());
    if (surfaceDetail) sharedTextures.add(surfaceDetail);
    for (const texture of textures) {
      if (!sharedTextures.has(texture)) texture.dispose();
    }
    if (worldRuntimeOwners === 0) {
      for (const material of worldOwnedMaterials.values()) material.dispose();
      worldOwnedMaterials.clear();
      for (const texture of sharedTextures) texture.dispose();
      textureCache.clear();
      surfaceDetail = null;
    }
    this.cells.clear();
    this.pendingCellPreloads.length = 0;
    this.interiors.clear();
    this.collisionMeshes.length = 0;
    this.collisionBoxes.length = 0;
    this.persistentCollisionMeshes.length = 0;
    this.persistentCollisionBoxes.length = 0;
    this.nearbyCollisionMeshes.length = 0;
    this.nearbyCollisionBoxes.length = 0;
    this.persistentShadowRoots.clear();
  }
}

export function buildGloamWorld(): GloamWorldRuntime {
  return new WorldRuntime();
}
