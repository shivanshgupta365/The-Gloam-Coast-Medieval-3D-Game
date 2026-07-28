"use client";

import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/**
 * Original procedural character models for Dreamer: Fractured Realms.
 *
 * The builders deliberately use renderer-agnostic Three.js geometry and PBR
 * materials so the same assets work with WebGPU and the WebGL 2 fallback.
 * Simulation state remains outside these objects; named pivots and the small
 * animation helpers are presentation-only.
 */

export interface PlayerCharacterRig {
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftElbow: THREE.Group;
  rightElbow: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  backpack: THREE.Group;
  visor: THREE.Mesh;
  chestCore: THREE.Mesh;
}

export interface WraithRig {
  core: THREE.Mesh;
  crown: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  veil: THREE.Mesh;
  boss: boolean;
}

export interface WildlifeRig {
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  tail: THREE.Group;
}

export interface PlayerAnimationState {
  /** Walk-cycle amount from 0 (idle) to 1 (running). */
  locomotion?: number;
  /** Normalized attack animation from 0 to 1. */
  attack?: number;
}

interface MaterialSet {
  fabric: THREE.MeshStandardMaterial;
  armor: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  leather: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  visor: THREE.MeshPhysicalMaterial;
  energy: THREE.MeshStandardMaterial;
}

interface GeometryPart {
  geometry: THREE.BufferGeometry;
  position?: THREE.Vector3Tuple;
  rotation?: THREE.Vector3Tuple;
  scale?: THREE.Vector3Tuple;
}

const PLAYER_GEOMETRY = {
  torso: new THREE.CapsuleGeometry(0.43, 0.48, 7, 14),
  pelvis: new THREE.BoxGeometry(0.68, 0.32, 0.43, 2, 1, 1),
  chestPlate: new THREE.BoxGeometry(0.7, 0.58, 0.1, 2, 2, 1),
  abdominalPlate: new THREE.BoxGeometry(0.5, 0.19, 0.08),
  shoulder: new THREE.SphereGeometry(0.22, 14, 9),
  limb: new THREE.CapsuleGeometry(0.09, 0.38, 5, 10),
  forearm: new THREE.CapsuleGeometry(0.105, 0.34, 5, 10),
  glove: new THREE.BoxGeometry(0.18, 0.23, 0.16, 1, 2, 1),
  thigh: new THREE.CapsuleGeometry(0.13, 0.35, 5, 10),
  shin: new THREE.CapsuleGeometry(0.11, 0.34, 5, 10),
  knee: new THREE.SphereGeometry(0.145, 12, 8),
  boot: new THREE.BoxGeometry(0.25, 0.25, 0.42, 2, 2, 2),
  helmet: new THREE.SphereGeometry(0.31, 24, 16),
  neck: new THREE.CylinderGeometry(0.13, 0.15, 0.18, 12),
  jaw: new THREE.BoxGeometry(0.49, 0.16, 0.3, 2, 1, 2),
  visor: new THREE.BoxGeometry(0.49, 0.2, 0.045, 4, 2, 1),
  ear: new THREE.CylinderGeometry(0.09, 0.09, 0.055, 12),
  pack: new THREE.BoxGeometry(0.56, 0.67, 0.25, 2, 3, 1),
  packPanel: new THREE.BoxGeometry(0.42, 0.37, 0.06, 2, 2, 1),
  canister: new THREE.CylinderGeometry(0.07, 0.085, 0.52, 10),
  bedroll: new THREE.CylinderGeometry(0.105, 0.105, 0.52, 12),
  core: new THREE.OctahedronGeometry(0.105, 1),
  swordBlade: new THREE.BoxGeometry(0.075, 0.83, 0.025),
  swordGuard: new THREE.BoxGeometry(0.33, 0.055, 0.075),
  swordGrip: new THREE.CylinderGeometry(0.04, 0.045, 0.23, 10),
} as const;

const WILDLIFE_GEOMETRY = {
  body: new THREE.CapsuleGeometry(0.13, 0.38, 5, 10),
  head: new THREE.SphereGeometry(0.14, 12, 8),
  beak: new THREE.ConeGeometry(0.055, 0.26, 8),
  eye: new THREE.SphereGeometry(0.025, 8, 6),
} as const;

function makeStandard(
  color: THREE.ColorRepresentation,
  options: Partial<THREE.MeshStandardMaterialParameters> = {},
) {
  return new THREE.MeshStandardMaterial({
    color,
    metalness: 0.08,
    roughness: 0.7,
    ...options,
  });
}

function makeMesh(
  name: string,
  geometry: THREE.BufferGeometry,
  material: THREE.Material | THREE.Material[],
) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function transformGeometry(part: GeometryPart) {
  const source = part.geometry.clone();
  const geometry = source.index ? source.toNonIndexed() : source;
  if (geometry !== source) source.dispose();
  const quaternion = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(...(part.rotation ?? [0, 0, 0])),
  );
  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(...(part.position ?? [0, 0, 0])),
    quaternion,
    new THREE.Vector3(...(part.scale ?? [1, 1, 1])),
  );
  geometry.applyMatrix4(matrix);
  return geometry;
}

function mergeParts(parts: GeometryPart[]) {
  const geometries = parts.map(transformGeometry);
  const merged = mergeGeometries(geometries, false);
  geometries.forEach((geometry) => geometry.dispose());
  if (!merged) {
    throw new Error("Unable to assemble procedural character geometry.");
  }
  merged.computeBoundingSphere();
  return merged;
}

function createPlayerMaterials(): MaterialSet {
  return {
    fabric: makeStandard(0x172231, {
      roughness: 0.88,
      metalness: 0.02,
    }),
    armor: makeStandard(0x3c5264, {
      roughness: 0.38,
      metalness: 0.52,
    }),
    metal: makeStandard(0x9aaab1, {
      roughness: 0.23,
      metalness: 0.9,
    }),
    leather: makeStandard(0x4a3428, {
      roughness: 0.78,
      metalness: 0.02,
    }),
    rubber: makeStandard(0x0b1017, {
      roughness: 0.54,
      metalness: 0.14,
    }),
    visor: new THREE.MeshPhysicalMaterial({
      color: 0x83cce6,
      emissive: 0x092c42,
      emissiveIntensity: 1.6,
      metalness: 0.12,
      roughness: 0.08,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      iridescence: 0.28,
      iridescenceIOR: 1.35,
    }),
    energy: makeStandard(0xc9fbff, {
      emissive: 0x24c9ff,
      emissiveIntensity: 6,
      metalness: 0.16,
      roughness: 0.12,
    }),
  };
}

function buildArm(
  side: "left" | "right",
  materials: MaterialSet,
  armed: boolean,
) {
  const sign = side === "left" ? -1 : 1;
  const shoulder = new THREE.Group();
  shoulder.name = `${side}-arm-pivot`;
  shoulder.position.set(sign * 0.53, 2.08, 0);
  shoulder.rotation.z = -sign * 0.08;

  const pauldron = makeMesh(
    `${side}-pauldron`,
    PLAYER_GEOMETRY.shoulder,
    materials.armor,
  );
  pauldron.scale.set(1.2, 0.78, 1.05);
  pauldron.position.set(sign * 0.015, -0.035, 0);

  const upper = makeMesh(
    `${side}-upper-arm`,
    PLAYER_GEOMETRY.limb,
    materials.fabric,
  );
  upper.position.y = -0.29;
  upper.scale.set(1.08, 1, 1.08);

  const elbow = new THREE.Group();
  elbow.name = `${side}-elbow-pivot`;
  elbow.position.y = -0.59;
  elbow.rotation.x = -0.08;

  const elbowGuard = makeMesh(
    `${side}-elbow-guard`,
    PLAYER_GEOMETRY.knee,
    materials.armor,
  );
  elbowGuard.scale.set(0.78, 0.72, 0.86);
  elbowGuard.position.z = -0.045;

  const forearm = makeMesh(
    `${side}-forearm`,
    PLAYER_GEOMETRY.forearm,
    materials.fabric,
  );
  forearm.position.y = -0.275;

  const bracer = makeMesh(
    `${side}-bracer`,
    PLAYER_GEOMETRY.forearm,
    materials.armor,
  );
  bracer.position.set(0, -0.3, -0.01);
  bracer.scale.set(1.08, 0.58, 1.08);

  const glove = makeMesh(
    `${side}-glove`,
    PLAYER_GEOMETRY.glove,
    materials.rubber,
  );
  glove.position.set(0, -0.59, -0.025);
  glove.rotation.x = -0.08;

  elbow.add(elbowGuard, forearm, bracer, glove);

  if (armed) {
    const weapon = new THREE.Group();
    weapon.name = "riftblade";
    weapon.position.set(0.03, -0.66, -0.09);
    weapon.rotation.x = -0.08;
    const grip = makeMesh(
      "riftblade-grip",
      PLAYER_GEOMETRY.swordGrip,
      materials.leather,
    );
    const guard = makeMesh(
      "riftblade-guard",
      PLAYER_GEOMETRY.swordGuard,
      materials.metal,
    );
    guard.position.y = -0.14;
    const blade = makeMesh(
      "riftblade-blade",
      PLAYER_GEOMETRY.swordBlade,
      materials.energy,
    );
    blade.position.y = -0.47;
    weapon.add(grip, guard, blade);
    elbow.add(weapon);
  }

  shoulder.add(pauldron, upper, elbow);
  return { shoulder, elbow };
}

function buildLeg(side: "left" | "right", materials: MaterialSet) {
  const sign = side === "left" ? -1 : 1;
  const hip = new THREE.Group();
  hip.name = `${side}-leg-pivot`;
  hip.position.set(sign * 0.2, 1.39, 0);

  const thigh = makeMesh(
    `${side}-thigh`,
    PLAYER_GEOMETRY.thigh,
    materials.fabric,
  );
  thigh.position.y = -0.34;

  const thighPlate = makeMesh(
    `${side}-thigh-plate`,
    PLAYER_GEOMETRY.shin,
    materials.armor,
  );
  thighPlate.position.set(0, -0.29, -0.055);
  thighPlate.scale.set(1.08, 0.6, 0.72);

  const knee = new THREE.Group();
  knee.name = `${side}-knee-pivot`;
  knee.position.y = -0.68;

  const kneeGuard = makeMesh(
    `${side}-knee-guard`,
    PLAYER_GEOMETRY.knee,
    materials.armor,
  );
  kneeGuard.scale.set(0.9, 0.72, 0.8);
  kneeGuard.position.z = -0.075;

  const shin = makeMesh(
    `${side}-shin`,
    PLAYER_GEOMETRY.shin,
    materials.fabric,
  );
  shin.position.y = -0.31;

  const greave = makeMesh(
    `${side}-greave`,
    PLAYER_GEOMETRY.shin,
    materials.armor,
  );
  greave.position.set(0, -0.32, -0.055);
  greave.scale.set(1.08, 0.72, 0.72);

  const boot = makeMesh(
    `${side}-boot`,
    PLAYER_GEOMETRY.boot,
    materials.rubber,
  );
  boot.position.set(0, -0.67, -0.075);
  boot.rotation.x = -0.05;

  knee.add(kneeGuard, shin, greave, boot);
  hip.add(thigh, thighPlate, knee);
  return { hip, knee };
}

function buildBackpack(materials: MaterialSet) {
  const backpack = new THREE.Group();
  backpack.name = "explorer-backpack";
  backpack.position.set(0, 1.87, 0.43);

  const shell = makeMesh("backpack-shell", PLAYER_GEOMETRY.pack, materials.leather);
  shell.scale.set(0.92, 1, 0.9);
  const panel = makeMesh(
    "backpack-armor-panel",
    PLAYER_GEOMETRY.packPanel,
    materials.armor,
  );
  panel.position.z = 0.15;
  const leftCanister = makeMesh(
    "backpack-left-canister",
    PLAYER_GEOMETRY.canister,
    materials.metal,
  );
  leftCanister.position.set(-0.29, -0.02, 0.04);
  const rightCanister = leftCanister.clone();
  rightCanister.name = "backpack-right-canister";
  rightCanister.position.x = 0.29;
  const bedroll = makeMesh(
    "backpack-bedroll",
    PLAYER_GEOMETRY.bedroll,
    materials.fabric,
  );
  bedroll.rotation.z = Math.PI / 2;
  bedroll.position.set(0, 0.4, 0.03);
  backpack.add(shell, panel, leftCanister, rightCanister, bedroll);
  return backpack;
}

/**
 * Builds the playable Dreamwalker explorer. The model faces local -Z, matching
 * the existing third-person runtime convention.
 */
export function buildPlayer(): THREE.Group {
  const materials = createPlayerMaterials();
  const root = new THREE.Group();
  root.name = "dreamwalker-explorer";

  const torso = new THREE.Group();
  torso.name = "torso-pivot";
  torso.position.y = 1.82;

  const undersuit = makeMesh(
    "explorer-undersuit",
    PLAYER_GEOMETRY.torso,
    materials.fabric,
  );
  undersuit.scale.set(0.88, 0.66, 0.64);

  const chestPlate = makeMesh(
    "explorer-chest-plate",
    PLAYER_GEOMETRY.chestPlate,
    materials.armor,
  );
  chestPlate.position.set(0, 0.13, -0.3);
  chestPlate.rotation.x = -0.04;
  const abdomen = makeMesh(
    "explorer-abdominal-plate",
    PLAYER_GEOMETRY.abdominalPlate,
    materials.armor,
  );
  abdomen.position.set(0, -0.23, -0.27);
  const chestCore = makeMesh(
    "player-core",
    PLAYER_GEOMETRY.core,
    materials.energy,
  );
  chestCore.position.set(0, 0.15, -0.375);
  torso.add(undersuit, chestPlate, abdomen, chestCore);

  const pelvis = makeMesh(
    "explorer-pelvis",
    PLAYER_GEOMETRY.pelvis,
    materials.fabric,
  );
  pelvis.position.y = 1.38;
  const belt = makeMesh(
    "explorer-belt",
    PLAYER_GEOMETRY.abdominalPlate,
    materials.leather,
  );
  belt.position.set(0, 1.5, -0.02);
  belt.scale.set(1.3, 0.48, 5);

  const neck = makeMesh("explorer-neck-seal", PLAYER_GEOMETRY.neck, materials.rubber);
  neck.position.y = 2.3;

  const head = new THREE.Group();
  head.name = "head-pivot";
  head.position.y = 2.54;
  const helmet = makeMesh(
    "explorer-helmet",
    PLAYER_GEOMETRY.helmet,
    materials.armor,
  );
  helmet.scale.set(0.94, 1.08, 0.94);
  const jaw = makeMesh("explorer-jaw", PLAYER_GEOMETRY.jaw, materials.rubber);
  jaw.position.set(0, -0.15, -0.03);
  const visor = makeMesh("explorer-visor", PLAYER_GEOMETRY.visor, materials.visor);
  visor.position.set(0, 0.035, -0.297);
  visor.rotation.x = -0.08;
  const leftEar = makeMesh(
    "explorer-left-comms",
    PLAYER_GEOMETRY.ear,
    materials.metal,
  );
  leftEar.position.x = -0.305;
  leftEar.rotation.z = Math.PI / 2;
  const rightEar = leftEar.clone();
  rightEar.name = "explorer-right-comms";
  rightEar.position.x = 0.305;
  const visorStripe = makeMesh(
    "explorer-visor-stripe",
    PLAYER_GEOMETRY.swordBlade,
    materials.energy,
  );
  visorStripe.scale.set(1.7, 0.018, 1);
  visorStripe.position.set(0, -0.035, -0.326);
  head.add(helmet, jaw, visor, leftEar, rightEar, visorStripe);

  const leftArmParts = buildArm("left", materials, false);
  const rightArmParts = buildArm("right", materials, true);
  const leftLegParts = buildLeg("left", materials);
  const rightLegParts = buildLeg("right", materials);
  const backpack = buildBackpack(materials);

  root.add(
    torso,
    pelvis,
    belt,
    neck,
    head,
    leftArmParts.shoulder,
    rightArmParts.shoulder,
    leftLegParts.hip,
    rightLegParts.hip,
    backpack,
  );

  const rig: PlayerCharacterRig = {
    torso,
    head,
    leftArm: leftArmParts.shoulder,
    rightArm: rightArmParts.shoulder,
    leftElbow: leftArmParts.elbow,
    rightElbow: rightArmParts.elbow,
    leftLeg: leftLegParts.hip,
    rightLeg: rightLegParts.hip,
    leftKnee: leftLegParts.knee,
    rightKnee: rightLegParts.knee,
    backpack,
    visor,
    chestCore,
  };
  root.userData.playerRig = rig;
  return root;
}

function createWraithMaterials(boss: boolean) {
  const ember = boss ? 0xff782f : 0xe72d5b;
  return {
    veil: makeStandard(boss ? 0x1e070c : 0x110a12, {
      color: boss ? 0x1e070c : 0x110a12,
      emissive: boss ? 0x2b0505 : 0x18030d,
      emissiveIntensity: boss ? 1.35 : 0.75,
      roughness: 0.92,
      metalness: 0.02,
      transparent: true,
      opacity: boss ? 0.94 : 0.86,
      side: THREE.DoubleSide,
      depthWrite: true,
    }),
    armor: makeStandard(boss ? 0x3c2621 : 0x27212b, {
      metalness: 0.76,
      roughness: 0.39,
    }),
    agedMetal: makeStandard(boss ? 0x695245 : 0x453942, {
      metalness: 0.88,
      roughness: 0.48,
    }),
    void: makeStandard(0x010103, {
      roughness: 1,
      metalness: 0,
    }),
    energy: makeStandard(boss ? 0xffd08a : 0xff8ca3, {
      emissive: ember,
      emissiveIntensity: boss ? 9 : 6.5,
      roughness: 0.1,
      metalness: 0.12,
    }),
  };
}

function createWraithBodyGeometry(boss: boolean) {
  const scale = boss ? 1.6 : 1;
  return mergeParts([
    {
      geometry: new THREE.ConeGeometry(0.84, 2.05, 10, 3, true),
      position: [0, -0.22, 0],
      scale: [scale, scale, scale],
    },
    {
      geometry: new THREE.ConeGeometry(0.34, 1.2, 7, 1, true),
      position: [-0.46 * scale, -0.82 * scale, 0.04],
      rotation: [0, 0, 0.13],
      scale: [0.75 * scale, 1.08 * scale, 0.72 * scale],
    },
    {
      geometry: new THREE.ConeGeometry(0.31, 1.05, 7, 1, true),
      position: [0.34 * scale, -0.88 * scale, 0.08],
      rotation: [0, 0, -0.09],
      scale: [0.7 * scale, scale, 0.72 * scale],
    },
    {
      geometry: new THREE.ConeGeometry(0.26, 0.9, 6, 1, true),
      position: [0.02, -1.08 * scale, -0.32 * scale],
      rotation: [0.08, 0, 0.04],
      scale: [0.7 * scale, scale, 0.7 * scale],
    },
  ]);
}

function createWraithArmorGeometry(boss: boolean) {
  const scale = boss ? 1.6 : 1;
  const parts: GeometryPart[] = [
    {
      geometry: new THREE.CapsuleGeometry(0.43, 0.44, 5, 10),
      position: [0, 0.42 * scale, 0],
      scale: [0.9 * scale, 0.8 * scale, 0.58 * scale],
    },
    {
      geometry: new THREE.DodecahedronGeometry(0.34, 0),
      position: [-0.55 * scale, 0.58 * scale, 0],
      rotation: [0, 0, 0.2],
      scale: [1.35 * scale, 0.62 * scale, 0.9 * scale],
    },
    {
      geometry: new THREE.DodecahedronGeometry(0.34, 0),
      position: [0.55 * scale, 0.58 * scale, 0],
      rotation: [0, 0, -0.2],
      scale: [1.35 * scale, 0.62 * scale, 0.9 * scale],
    },
    {
      geometry: new THREE.BoxGeometry(0.76, 0.48, 0.1),
      position: [0, 0.46 * scale, -0.35 * scale],
      scale: [scale, scale, scale],
    },
    {
      geometry: new THREE.TorusGeometry(0.58, 0.055, 7, 24),
      position: [0, -0.15 * scale, 0],
      rotation: [Math.PI / 2, 0, 0],
      scale: [scale, scale, scale],
    },
    {
      geometry: new THREE.CylinderGeometry(0.25, 0.32, 0.2, 8),
      position: [0, 1.03 * scale, 0],
      scale: [scale, scale, scale],
    },
  ];
  if (boss) {
    parts.push(
      {
        geometry: new THREE.ConeGeometry(0.16, 1.05, 6),
        position: [-0.63, 1.36, 0.05],
        rotation: [0.02, 0, -0.56],
        scale: [scale, scale, scale],
      },
      {
        geometry: new THREE.ConeGeometry(0.16, 1.05, 6),
        position: [0.63, 1.36, 0.05],
        rotation: [0.02, 0, 0.56],
        scale: [scale, scale, scale],
      },
    );
  }
  return mergeParts(parts);
}

function buildWraithArm(
  side: "left" | "right",
  boss: boolean,
  armorMaterial: THREE.Material,
  clawMaterial: THREE.Material,
) {
  const sign = side === "left" ? -1 : 1;
  const scale = boss ? 1.55 : 1;
  const arm = new THREE.Group();
  arm.name = `${side}-wraith-arm`;
  arm.position.set(sign * 0.54 * scale, 0.5 * scale, 0);
  arm.rotation.z = sign * (boss ? 0.23 : 0.18);

  const armArmor = makeMesh(
    `${side}-wraith-arm-armor`,
    mergeParts([
      {
        geometry: new THREE.CapsuleGeometry(0.11 * scale, 0.58 * scale, 5, 9),
        position: [0, -0.38 * scale, 0],
      },
      {
        geometry: new THREE.ConeGeometry(0.18 * scale, 0.74 * scale, 7),
        position: [0, -0.95 * scale, -0.03],
      },
    ]),
    armorMaterial,
  );
  const clawParts: GeometryPart[] = [
    {
      geometry: new THREE.DodecahedronGeometry(0.13 * scale, 0),
      position: [0, -1.33 * scale, 0],
    },
  ];
  for (let finger = 0; finger < 3; finger += 1) {
    clawParts.push({
      geometry: new THREE.ConeGeometry(0.035 * scale, 0.32 * scale, 6),
      position: [
        (finger - 1) * 0.08 * scale,
        -1.52 * scale,
        -0.03 - Math.abs(finger - 1) * 0.025,
      ],
      rotation: [0.13, 0, 0],
    });
  }
  const claws = makeMesh(
    `${side}-wraith-claws`,
    mergeParts(clawParts),
    clawMaterial,
  );
  arm.add(armArmor, claws);
  return arm;
}

/**
 * Builds either a Crownless wraith or the larger Warden boss. The emissive
 * chest object keeps the exact name "core" used by the combat runtime.
 */
export function buildEnemy(boss = false): THREE.Group {
  const materials = createWraithMaterials(boss);
  const root = new THREE.Group();
  root.name = boss ? "crownless-warden" : "crownless-wraith";

  const veil = makeMesh(
    "wraith-tattered-veil",
    createWraithBodyGeometry(boss),
    materials.veil,
  );
  const armor = makeMesh(
    "wraith-armor",
    createWraithArmorGeometry(boss),
    materials.armor,
  );

  const scale = boss ? 1.6 : 1;
  const headVoid = makeMesh(
    "wraith-face-void",
    new THREE.SphereGeometry(0.3 * scale, 16, 11),
    materials.void,
  );
  headVoid.scale.set(0.83, 1.1, 0.72);
  headVoid.position.set(0, 1.15 * scale, -0.02);

  const faceGuard = makeMesh(
    "wraith-face-guard",
    new THREE.TorusGeometry(0.32 * scale, 0.045 * scale, 6, 20, Math.PI * 1.28),
    materials.agedMetal,
  );
  faceGuard.position.set(0, 1.12 * scale, -0.23 * scale);
  faceGuard.rotation.z = Math.PI * 0.86;

  const eyeGeometry = mergeParts([
    {
      geometry: new THREE.SphereGeometry(0.045, 8, 6),
      position: [-0.105 * scale, 1.19 * scale, -0.272 * scale],
      scale: [scale, scale * 0.52, scale * 0.38],
    },
    {
      geometry: new THREE.SphereGeometry(0.045, 8, 6),
      position: [0.105 * scale, 1.19 * scale, -0.272 * scale],
      scale: [scale, scale * 0.52, scale * 0.38],
    },
  ]);
  const eyes = makeMesh("wraith-eyes", eyeGeometry, materials.energy);

  const core = makeMesh(
    "core",
    new THREE.OctahedronGeometry(boss ? 0.42 : 0.25, 1),
    materials.energy,
  );
  core.position.set(0, boss ? 0.78 : 0.48, boss ? -0.64 : -0.39);

  const crown = new THREE.Group();
  crown.name = "warden-crown";
  crown.position.y = 1.56 * scale;
  const crownPoints = boss ? 7 : 5;
  const crownParts: GeometryPart[] = [
    {
      geometry: new THREE.TorusGeometry(0.38, 0.045, 7, 24),
      rotation: [Math.PI / 2, 0, 0],
      scale: [scale, scale, scale],
    },
  ];
  for (let point = 0; point < crownPoints; point += 1) {
    const angle = (point / crownPoints) * Math.PI * 2;
    crownParts.push({
      geometry: new THREE.ConeGeometry(
        0.055,
        boss ? 0.55 : 0.34,
        6,
      ),
      position: [
        Math.cos(angle) * 0.35 * scale,
        (boss ? 0.26 : 0.16) * scale,
        Math.sin(angle) * 0.35 * scale,
      ],
      rotation: [Math.sin(angle) * 0.2, 0, -Math.cos(angle) * 0.2],
      scale: [scale, scale, scale],
    });
  }
  crown.add(
    makeMesh(
      "crown-assembly",
      mergeParts(crownParts),
      materials.agedMetal,
    ),
  );

  const leftArm = buildWraithArm(
    "left",
    boss,
    materials.armor,
    materials.agedMetal,
  );
  const rightArm = buildWraithArm(
    "right",
    boss,
    materials.armor,
    materials.agedMetal,
  );

  root.add(
    veil,
    armor,
    headVoid,
    faceGuard,
    eyes,
    core,
    crown,
    leftArm,
    rightArm,
  );

  const rig: WraithRig = {
    core,
    crown,
    leftArm,
    rightArm,
    veil,
    boss,
  };
  root.userData.wraithRig = rig;
  return root;
}

function makeWingGeometry(side: "left" | "right") {
  const sign = side === "left" ? -1 : 1;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [
        0,
        0,
        0,
        sign * 0.78,
        0,
        0.07,
        sign * 0.46,
        0.02,
        0.45,
        sign * 0.2,
        0,
        0.32,
      ],
      3,
    ),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Builds a small articulated dusk-tern for Verdant Pulse. It preserves the
 * light, floating scale of the prior wildlife while reading as a real bird.
 */
export function buildWildlife(
  color: THREE.ColorRepresentation = 0xe7e1cb,
): THREE.Group {
  const root = new THREE.Group();
  root.name = "verdant-dusk-tern";
  const feather = makeStandard(color, {
    roughness: 0.9,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  const darkFeather = makeStandard(0x25312e, {
    roughness: 0.92,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  const beakMaterial = makeStandard(0xb97738, {
    roughness: 0.62,
    metalness: 0.03,
  });
  const eyeMaterial = makeStandard(0xdffaff, {
    emissive: 0x79dbe7,
    emissiveIntensity: 2.2,
    roughness: 0.18,
  });

  const body = makeMesh(
    "tern-feathered-body",
    mergeParts([
      {
        geometry: WILDLIFE_GEOMETRY.body,
        rotation: [Math.PI / 2, 0, 0],
        scale: [1, 1.18, 0.92],
      },
      {
        geometry: WILDLIFE_GEOMETRY.head,
        position: [0, 0.05, -0.47],
      },
    ]),
    feather,
  );
  const beak = makeMesh("tern-beak", WILDLIFE_GEOMETRY.beak, beakMaterial);
  beak.rotation.x = -Math.PI / 2;
  beak.position.set(0, 0.03, -0.67);

  const eyes = makeMesh(
    "tern-eyes",
    mergeParts([
      {
        geometry: WILDLIFE_GEOMETRY.eye,
        position: [-0.105, 0.09, -0.56],
      },
      {
        geometry: WILDLIFE_GEOMETRY.eye,
        position: [0.105, 0.09, -0.56],
      },
    ]),
    eyeMaterial,
  );

  const leftWing = new THREE.Group();
  leftWing.name = "left-wing-pivot";
  leftWing.position.set(-0.08, 0.02, -0.03);
  const leftWingMesh = makeMesh("tern-left-wing", makeWingGeometry("left"), feather);
  leftWing.add(leftWingMesh);

  const rightWing = new THREE.Group();
  rightWing.name = "right-wing-pivot";
  rightWing.position.set(0.08, 0.02, -0.03);
  const rightWingMesh = makeMesh(
    "tern-right-wing",
    makeWingGeometry("right"),
    feather,
  );
  rightWing.add(rightWingMesh);

  const tail = new THREE.Group();
  tail.name = "tail-pivot";
  tail.position.set(0, 0, 0.38);
  tail.add(
    makeMesh(
      "tern-tail-feathers",
      mergeParts([
        {
          geometry: new THREE.ConeGeometry(0.075, 0.55, 3),
          position: [-0.09, 0, 0.2],
          rotation: [Math.PI / 2, 0, -0.13],
        },
        {
          geometry: new THREE.ConeGeometry(0.075, 0.55, 3),
          position: [0.09, 0, 0.2],
          rotation: [Math.PI / 2, 0, 0.13],
        },
      ]),
      darkFeather,
    ),
  );

  root.add(body, beak, eyes, leftWing, rightWing, tail);
  const rig: WildlifeRig = { leftWing, rightWing, tail };
  root.userData.wildlifeRig = rig;
  return root;
}

export function getPlayerRig(root: THREE.Object3D) {
  return root.userData.playerRig as PlayerCharacterRig | undefined;
}

export function getWraithRig(root: THREE.Object3D) {
  return root.userData.wraithRig as WraithRig | undefined;
}

export function getWildlifeRig(root: THREE.Object3D) {
  return root.userData.wildlifeRig as WildlifeRig | undefined;
}

export function animatePlayer(
  root: THREE.Object3D,
  elapsed: number,
  state: PlayerAnimationState = {},
) {
  const rig = getPlayerRig(root);
  if (!rig) return;
  const locomotion = THREE.MathUtils.clamp(state.locomotion ?? 0, 0, 1);
  const attack = THREE.MathUtils.clamp(state.attack ?? 0, 0, 1);
  const stride = Math.sin(elapsed * (5.2 + locomotion * 4.8));
  const settle = 1 - locomotion;

  rig.leftLeg.rotation.x = stride * 0.52 * locomotion;
  rig.rightLeg.rotation.x = -stride * 0.52 * locomotion;
  rig.leftKnee.rotation.x = Math.max(0, -stride) * 0.38 * locomotion;
  rig.rightKnee.rotation.x = Math.max(0, stride) * 0.38 * locomotion;
  rig.leftArm.rotation.x = -stride * 0.38 * locomotion;
  rig.rightArm.rotation.x =
    stride * 0.3 * locomotion - Math.sin(attack * Math.PI) * 1.35;
  rig.rightArm.rotation.z = -0.08 - Math.sin(attack * Math.PI) * 0.42;
  rig.rightElbow.rotation.x = -0.08 - Math.sin(attack * Math.PI) * 0.75;
  rig.torso.rotation.y = Math.sin(elapsed * 2.1) * 0.012 * settle;
  rig.torso.position.y = 1.82 + Math.sin(elapsed * 2.2) * 0.018 * settle;
  rig.head.rotation.y = Math.sin(elapsed * 0.72) * 0.04 * settle;
  rig.backpack.rotation.x = -stride * 0.025 * locomotion;
  rig.chestCore.scale.setScalar(0.94 + Math.sin(elapsed * 3.2) * 0.06);
}

export function animateEnemy(root: THREE.Object3D, elapsed: number) {
  const rig = getWraithRig(root);
  if (!rig) return;
  const speed = rig.boss ? 1.35 : 1.8;
  const reach = rig.boss ? 0.18 : 0.12;
  rig.leftArm.rotation.x = Math.sin(elapsed * speed) * reach;
  rig.rightArm.rotation.x = -Math.sin(elapsed * speed) * reach;
  rig.crown.rotation.y = elapsed * (rig.boss ? 0.22 : 0.35);
  rig.veil.scale.x = 1 + Math.sin(elapsed * 2.3) * 0.025;
}

export function animateWildlife(root: THREE.Object3D, elapsed: number) {
  const rig = getWildlifeRig(root);
  if (!rig) return;
  const flap = Math.sin(elapsed * 7.5);
  rig.leftWing.rotation.z = flap * 0.72;
  rig.rightWing.rotation.z = -flap * 0.72;
  rig.tail.rotation.y = Math.sin(elapsed * 1.8) * 0.12;
}
