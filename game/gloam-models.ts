"use client";

import * as THREE from "three/webgpu";
import type { ActorRole, AnimalSpecies, EnemyRole } from "./types";

interface KnightRig {
  modelRoot: THREE.Group;
  upperBody: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftElbow: THREE.Group;
  rightElbow: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  cape: THREE.Mesh;
  capeBase: Float32Array;
  capeSigil: THREE.Mesh;
  scabbard: THREE.Group;
  sword: THREE.Group;
}

const knightRigs = new WeakMap<THREE.Object3D, KnightRig>();

type RotationTuple = readonly [x: number, y: number, z: number];

interface KnightAttackPose {
  upperBody: RotationTuple;
  leftArm: RotationTuple;
  rightArm: RotationTuple;
  leftElbow: RotationTuple;
  rightElbow: RotationTuple;
  leftLeg: RotationTuple;
  rightLeg: RotationTuple;
  leftKnee: RotationTuple;
  rightKnee: RotationTuple;
  sword: RotationTuple;
}

const IDLE_ATTACK_POSE: KnightAttackPose = {
  upperBody: [0, 0, 0],
  leftArm: [0, 0, 0],
  rightArm: [0, 0, 0],
  leftElbow: [0, 0, 0],
  rightElbow: [0, 0, 0],
  leftLeg: [0, 0, 0],
  rightLeg: [0, 0, 0],
  leftKnee: [0, 0, 0],
  rightKnee: [0, 0, 0],
  sword: [0.12, 0, 0],
};

const ANTICIPATION_ATTACK_POSE: KnightAttackPose = {
  upperBody: [-0.04, -0.2, 0.02],
  leftArm: [0.28, 0.06, -0.2],
  rightArm: [-0.32, -0.08, 0.72],
  leftElbow: [-0.12, 0, -0.24],
  rightElbow: [-0.18, 0.1, 1.0],
  leftLeg: [0.2, 0, -0.04],
  rightLeg: [-0.16, 0, 0.04],
  leftKnee: [-0.14, 0, 0],
  rightKnee: [-0.2, 0, 0],
  sword: [-0.12, 0, 0.28],
};

const CUT_ATTACK_POSE: KnightAttackPose = {
  upperBody: [-0.09, 0.18, -0.05],
  leftArm: [0.42, 0.04, -0.26],
  rightArm: [0.72, 0.08, 0.12],
  leftElbow: [-0.22, 0, -0.24],
  rightElbow: [0.4, -0.12, -0.46],
  leftLeg: [0.18, 0, -0.04],
  rightLeg: [-0.15, 0, 0.04],
  leftKnee: [-0.16, 0, 0],
  rightKnee: [-0.22, 0, 0],
  sword: [0, 0, -0.2],
};

const IMPACT_ATTACK_POSE: KnightAttackPose = {
  upperBody: [-0.12, 0.25, -0.08],
  leftArm: [0.46, 0.04, -0.28],
  rightArm: [0.86, 0.12, -0.03],
  leftElbow: [-0.24, 0, -0.26],
  rightElbow: [0.5, -0.14, -0.55],
  leftLeg: [0.16, 0, -0.05],
  rightLeg: [-0.14, 0, 0.05],
  leftKnee: [-0.18, 0, 0],
  rightKnee: [-0.24, 0, 0],
  sword: [-0.2, 0, 0.1],
};

const FOLLOW_THROUGH_ATTACK_POSE: KnightAttackPose = {
  upperBody: [-0.08, 0.34, -0.11],
  leftArm: [0.34, 0.02, -0.2],
  rightArm: [0.56, 0.18, -0.34],
  leftElbow: [-0.16, 0, -0.18],
  rightElbow: [0.3, -0.18, -0.42],
  leftLeg: [0.13, 0, -0.04],
  rightLeg: [-0.11, 0, 0.04],
  leftKnee: [-0.14, 0, 0],
  rightKnee: [-0.2, 0, 0],
  sword: [-0.1, 0, 0.1],
};

function smooth01(value: number) {
  const t = THREE.MathUtils.clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

function interpolateRotation(
  from: RotationTuple,
  to: RotationTuple,
  t: number,
): RotationTuple {
  const alpha = smooth01(t);
  return [
    THREE.MathUtils.lerp(from[0], to[0], alpha),
    THREE.MathUtils.lerp(from[1], to[1], alpha),
    THREE.MathUtils.lerp(from[2], to[2], alpha),
  ];
}

function interpolateAttackPose(
  from: KnightAttackPose,
  to: KnightAttackPose,
  t: number,
): KnightAttackPose {
  return {
    upperBody: interpolateRotation(from.upperBody, to.upperBody, t),
    leftArm: interpolateRotation(from.leftArm, to.leftArm, t),
    rightArm: interpolateRotation(from.rightArm, to.rightArm, t),
    leftElbow: interpolateRotation(from.leftElbow, to.leftElbow, t),
    rightElbow: interpolateRotation(from.rightElbow, to.rightElbow, t),
    leftLeg: interpolateRotation(from.leftLeg, to.leftLeg, t),
    rightLeg: interpolateRotation(from.rightLeg, to.rightLeg, t),
    leftKnee: interpolateRotation(from.leftKnee, to.leftKnee, t),
    rightKnee: interpolateRotation(from.rightKnee, to.rightKnee, t),
    sword: interpolateRotation(from.sword, to.sword, t),
  };
}

function sampleAttackPose(progress: number) {
  if (progress <= 0.24) {
    return interpolateAttackPose(
      IDLE_ATTACK_POSE,
      ANTICIPATION_ATTACK_POSE,
      progress / 0.24,
    );
  }
  if (progress <= 0.44) {
    return interpolateAttackPose(
      ANTICIPATION_ATTACK_POSE,
      CUT_ATTACK_POSE,
      (progress - 0.24) / 0.2,
    );
  }
  if (progress <= 0.54) {
    return interpolateAttackPose(
      CUT_ATTACK_POSE,
      IMPACT_ATTACK_POSE,
      (progress - 0.44) / 0.1,
    );
  }
  if (progress <= 0.74) {
    return interpolateAttackPose(
      IMPACT_ATTACK_POSE,
      FOLLOW_THROUGH_ATTACK_POSE,
      (progress - 0.54) / 0.2,
    );
  }
  return interpolateAttackPose(
    FOLLOW_THROUGH_ATTACK_POSE,
    IDLE_ATTACK_POSE,
    (progress - 0.74) / 0.26,
  );
}

function applyRotation(target: THREE.Object3D, rotation: RotationTuple) {
  target.rotation.set(rotation[0], rotation[1], rotation[2]);
}

function material(
  color: THREE.ColorRepresentation,
  roughness = 0.72,
  metalness = 0.08,
) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function mesh(
  geometry: THREE.BufferGeometry,
  surface: THREE.Material,
  castShadow = true,
) {
  const value = new THREE.Mesh(geometry, surface);
  value.castShadow = castShadow;
  value.receiveShadow = true;
  return value;
}

function markSharedResources<T extends THREE.Object3D>(root: T): T {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh || object instanceof THREE.Points)) return;
    object.geometry.userData.sharedAsset = true;
    const surfaces = Array.isArray(object.material)
      ? object.material
      : [object.material];
    for (const surface of surfaces) surface.userData.sharedAsset = true;
  });
  return root;
}

function limb(
  radius: number,
  length: number,
  surface: THREE.Material,
) {
  const value = mesh(
    new THREE.CapsuleGeometry(radius, length, 5, 10),
    surface,
  );
  value.position.y = -length * 0.48;
  return value;
}

export function buildKnightCharacter() {
  const root = new THREE.Group();
  root.name = "gloam-knight";
  root.userData.visibleForward = "-Z";
  const modelRoot = new THREE.Group();
  modelRoot.name = "knight-model-root";
  const upperBody = new THREE.Group();
  upperBody.name = "knight-upper-body";
  const steel = material(0x6f7778, 0.32, 0.78);
  const darkSteel = material(0x303638, 0.45, 0.68);
  const cloth = material(0x271d22, 0.95, 0.02);
  const leather = material(0x39281f, 0.86, 0.02);
  const oxblood = material(0x40161a, 0.92, 0.01);
  const edge = material(0xc5c8c5, 0.18, 0.9);

  const torso = mesh(new THREE.CapsuleGeometry(0.39, 0.62, 7, 14), cloth);
  torso.position.y = 1.73;
  torso.scale.z = 0.72;
  const breastplate = mesh(new THREE.BoxGeometry(0.78, 0.72, 0.18, 3, 3, 1), darkSteel);
  breastplate.position.set(0, 1.83, -0.27);
  breastplate.rotation.x = -0.06;
  const gorget = mesh(new THREE.CylinderGeometry(0.27, 0.36, 0.2, 10), steel);
  gorget.position.y = 2.23;
  const belt = mesh(new THREE.BoxGeometry(0.75, 0.13, 0.5), leather);
  belt.position.y = 1.32;
  const chainSkirt = mesh(
    new THREE.CylinderGeometry(0.39, 0.48, 0.48, 12, 1, true),
    material(0x454c4e, 0.58, 0.56),
  );
  chainSkirt.position.y = 1.13;
  const frontTabard = mesh(
    new THREE.PlaneGeometry(0.48, 0.72, 2, 3),
    oxblood,
    false,
  );
  frontTabard.name = "front-tabard";
  frontTabard.position.set(0, 1.68, -0.385);
  frontTabard.rotation.y = Math.PI;

  const helmet = mesh(new THREE.SphereGeometry(0.34, 20, 14), darkSteel);
  helmet.position.y = 2.54;
  helmet.scale.y = 1.08;
  const visor = mesh(new THREE.BoxGeometry(0.56, 0.22, 0.08), steel);
  visor.position.set(0, 2.52, -0.3);
  const nasal = mesh(new THREE.BoxGeometry(0.07, 0.38, 0.08), steel);
  nasal.position.set(0, 2.39, -0.345);
  const visorOpenings = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.045, 0.06, 0.02),
    material(0x090a0b, 1, 0),
    5,
  );
  const openingTransform = new THREE.Object3D();
  for (let slot = -2; slot <= 2; slot += 1) {
    openingTransform.position.set(slot * 0.09, 2.55, -0.346);
    openingTransform.updateMatrix();
    visorOpenings.setMatrixAt(slot + 2, openingTransform.matrix);
  }
  visorOpenings.instanceMatrix.needsUpdate = true;
  const crest = mesh(new THREE.BoxGeometry(0.06, 0.22, 0.42), oxblood);
  crest.position.set(0, 2.88, 0.02);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.54, 2.02, 0);
  const rightArm = new THREE.Group();
  rightArm.position.set(0.54, 2.02, 0);
  const leftElbow = new THREE.Group();
  leftElbow.name = "left-elbow";
  const rightElbow = new THREE.Group();
  rightElbow.name = "right-elbow";
  for (const [side, arm, elbow] of [
    [-1, leftArm, leftElbow],
    [1, rightArm, rightElbow],
  ] as const) {
    const pauldron = mesh(new THREE.SphereGeometry(0.23, 12, 8), steel);
    pauldron.scale.set(1.22, 0.74, 1.04);
    pauldron.position.x = side * 0.025;
    const upper = limb(0.11, 0.48, cloth);
    const bracer = limb(0.13, 0.32, darkSteel);
    bracer.position.y = -0.16;
    const glove = mesh(new THREE.SphereGeometry(0.13, 10, 8), leather);
    glove.position.y = -0.48;
    elbow.position.y = -0.48;
    elbow.add(bracer, glove);
    arm.add(pauldron, upper, elbow);
  }

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.22, 1.24, 0);
  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.22, 1.24, 0);
  const leftKnee = new THREE.Group();
  leftKnee.name = "left-knee";
  const rightKnee = new THREE.Group();
  rightKnee.name = "right-knee";
  for (const [leg, knee] of [
    [leftLeg, leftKnee],
    [rightLeg, rightKnee],
  ] as const) {
    const thigh = limb(0.15, 0.48, cloth);
    const greave = limb(0.14, 0.42, darkSteel);
    greave.position.y = -0.2;
    const boot = mesh(new THREE.BoxGeometry(0.28, 0.25, 0.46), leather);
    boot.position.set(0, -0.55, -0.1);
    knee.position.y = -0.48;
    knee.add(greave, boot);
    leg.add(thigh, knee);
  }

  const capeGeometry = new THREE.PlaneGeometry(0.95, 1.55, 6, 8);
  const cape = mesh(capeGeometry, oxblood);
  cape.position.set(0, 1.64, 0.34);
  cape.rotation.x = 0.08;
  const capeBase = new Float32Array(
    capeGeometry.attributes.position.array as ArrayLike<number>,
  );
  const capeSigil = mesh(
    new THREE.PlaneGeometry(0.32, 0.32),
    new THREE.MeshBasicMaterial({
      color: 0xd8ba72,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
    false,
  );
  capeSigil.name = "cape-sigil";
  capeSigil.position.set(0, 1.91, 0.43);
  capeSigil.rotation.z = Math.PI / 4;

  const scabbard = new THREE.Group();
  scabbard.name = "scabbard";
  const sheath = mesh(
    new THREE.BoxGeometry(0.11, 1.18, 0.1),
    leather,
  );
  sheath.position.y = -0.5;
  const scabbardCap = mesh(
    new THREE.BoxGeometry(0.15, 0.09, 0.14),
    edge,
  );
  scabbardCap.position.y = -1.08;
  scabbard.add(sheath, scabbardCap);
  scabbard.position.set(-0.43, 1.23, 0.18);
  scabbard.rotation.z = -0.18;

  const sword = new THREE.Group();
  sword.name = "longsword";
  sword.position.set(0.1, -0.58, -0.04);
  sword.rotation.x = 0.12;
  const blade = mesh(new THREE.BoxGeometry(0.075, 1.25, 0.035), edge);
  blade.position.y = -0.72;
  const point = mesh(new THREE.ConeGeometry(0.045, 0.22, 4), edge);
  point.name = "sword-tip";
  point.rotation.y = Math.PI / 4;
  point.position.y = -1.45;
  const guard = mesh(new THREE.BoxGeometry(0.48, 0.06, 0.09), steel);
  guard.position.y = -0.06;
  const grip = mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.28, 8), leather);
  grip.position.y = 0.12;
  sword.add(blade, point, guard, grip);
  rightElbow.add(sword);

  upperBody.add(
    torso,
    breastplate,
    gorget,
    helmet,
    visor,
    nasal,
    visorOpenings,
    crest,
    leftArm,
    rightArm,
    cape,
    capeSigil,
  );
  modelRoot.add(
    upperBody,
    belt,
    chainSkirt,
    frontTabard,
    leftLeg,
    rightLeg,
    scabbard,
  );
  root.add(modelRoot);
  knightRigs.set(root, {
    modelRoot,
    upperBody,
    leftArm,
    rightArm,
    leftElbow,
    rightElbow,
    leftLeg,
    rightLeg,
    leftKnee,
    rightKnee,
    cape,
    capeBase,
    capeSigil,
    scabbard,
    sword,
  });
  return root;
}

export function animateKnight(
  character: THREE.Group,
  elapsed: number,
  locomotion: number,
  attack: number,
) {
  const rig = knightRigs.get(character);
  if (!rig) return;
  const move = THREE.MathUtils.clamp(locomotion, 0, 1);
  const attackActive = attack > 0.0001;
  const progress = attackActive
    ? 1 - THREE.MathUtils.clamp(attack, 0, 1)
    : 0;
  const pose = attackActive
    ? sampleAttackPose(progress)
    : IDLE_ATTACK_POSE;
  const locomotionWeight = attackActive ? 0 : move;
  const cycle = elapsed * (6.2 + move * 4.5);
  const stride = Math.sin(cycle) * locomotionWeight;
  const footPlant = Math.abs(Math.sin(cycle * 2)) * locomotionWeight;

  rig.modelRoot.position.set(0, footPlant * 0.025, 0);
  rig.modelRoot.rotation.set(move * 0.025, 0, stride * 0.018);
  rig.upperBody.position.set(0, 0, 0);
  applyRotation(rig.upperBody, pose.upperBody);
  applyRotation(rig.leftLeg, [
    pose.leftLeg[0] + stride * 0.62,
    pose.leftLeg[1],
    pose.leftLeg[2],
  ]);
  applyRotation(rig.rightLeg, [
    pose.rightLeg[0] - stride * 0.62,
    pose.rightLeg[1],
    pose.rightLeg[2],
  ]);
  applyRotation(rig.leftKnee, [
    pose.leftKnee[0] - Math.max(0, -stride) * 0.48,
    pose.leftKnee[1],
    pose.leftKnee[2],
  ]);
  applyRotation(rig.rightKnee, [
    pose.rightKnee[0] - Math.max(0, stride) * 0.48,
    pose.rightKnee[1],
    pose.rightKnee[2],
  ]);
  applyRotation(rig.leftArm, [
    pose.leftArm[0] - stride * 0.38,
    pose.leftArm[1],
    pose.leftArm[2],
  ]);
  applyRotation(rig.rightArm, [
    pose.rightArm[0] + stride * 0.24,
    pose.rightArm[1],
    pose.rightArm[2],
  ]);
  applyRotation(rig.leftElbow, pose.leftElbow);
  applyRotation(rig.rightElbow, pose.rightElbow);
  applyRotation(rig.sword, pose.sword);
  rig.sword.visible = true;
  rig.cape.position.set(0, 1.64, 0.34);
  rig.cape.rotation.set(0.08, 0, 0);
  rig.capeSigil.position.set(0, 1.91, 0.43);
  rig.capeSigil.rotation.set(0, 0, Math.PI / 4);
  rig.scabbard.position.set(-0.43, 1.23, 0.18);
  rig.scabbard.rotation.set(0, 0, -0.18);
  animateCape(rig, elapsed, 0.018 + move * 0.055);
}

function animateCape(
  rig: KnightRig,
  elapsed: number,
  amplitude: number,
) {
  const cape = rig.cape.geometry.attributes.position;
  const uv = rig.cape.geometry.attributes.uv;
  for (let index = 0; index < cape.count; index += 1) {
    const originalZ = rig.capeBase[index * 3 + 2] ?? 0;
    const hemWeight = uv
      ? Math.pow(THREE.MathUtils.clamp(1 - uv.getY(index), 0, 1), 1.35)
      : 1;
    cape.setZ(
      index,
      originalZ +
        Math.sin(elapsed * 2.4 + cape.getY(index) * 2.7) *
          amplitude *
          hemWeight,
    );
  }
  cape.needsUpdate = true;
}

export function animateMountedKnight(
  rider: THREE.Group,
  elapsed: number,
  speed01: number,
): void {
  const rig = knightRigs.get(rider);
  if (!rig) return;
  const speed = THREE.MathUtils.clamp(speed01, 0, 1);
  const cycle = elapsed * (3.4 + speed * 5.2);
  const gait = Math.sin(cycle);
  const reinTension = 0.04 + speed * 0.08;

  // The standing rig's hips are 1.24 m above its origin. This visual-only
  // offset seats them on the horse's 1.5 m saddle while leaving vehicle
  // position and yaw under engine control.
  rig.modelRoot.position.set(0, -1.17 + Math.abs(gait) * speed * 0.018, 0);
  rig.modelRoot.rotation.set(0, 0, gait * speed * 0.012);
  rig.upperBody.position.set(0, Math.abs(gait) * speed * 0.012, 0);
  rig.upperBody.rotation.set(
    -0.08 + Math.abs(gait) * speed * 0.018,
    0,
    -gait * speed * 0.018,
  );

  rig.leftLeg.rotation.set(0.72, -0.08, -0.22);
  rig.rightLeg.rotation.set(0.72, 0.08, 0.22);
  rig.leftKnee.rotation.set(-1.16, 0, 0.08);
  rig.rightKnee.rotation.set(-1.16, 0, -0.08);

  rig.leftArm.rotation.set(
    0.68 + gait * reinTension,
    -0.08,
    0.2,
  );
  rig.rightArm.rotation.set(
    0.68 - gait * reinTension,
    0.08,
    -0.2,
  );
  rig.leftElbow.rotation.set(-0.38, 0, 0.16);
  rig.rightElbow.rotation.set(-0.38, 0, -0.16);

  // Mounted combat is intentionally unavailable: the sword is represented
  // by the scabbard so both hands can maintain a stable rein grip.
  rig.sword.visible = false;
  rig.cape.position.set(0, 1.64, 0.47);
  rig.cape.rotation.set(-0.34, 0, 0);
  rig.capeSigil.position.set(0, 1.91, 0.55);
  rig.capeSigil.rotation.set(-0.34, 0, Math.PI / 4);
  rig.scabbard.position.set(-0.58, 1.3, 0.26);
  rig.scabbard.rotation.set(-0.18, 0, -0.62);
  animateCape(rig, elapsed, 0.025 + speed * 0.08);
}

const ROLE_COLORS: Record<ActorRole, number> = {
  clergy: 0x413743,
  guard: 0x43505a,
  merchant: 0x66503a,
  healer: 0x69706a,
  fisher: 0x3e5360,
  dockworker: 0x5c4634,
  farmer: 0x625b3b,
  "cult-suspect": 0x2c2530,
};

function createNpcTemplate(role: ActorRole) {
  const root = new THREE.Group();
  root.name = `npc-${role}`;
  root.userData.visibleForward = "-Z";
  const cloth = material(ROLE_COLORS[role], 0.94, 0.01);
  const skin = material(0xa77f63, 0.92, 0);
  const dark = material(0x1b1b1c, 0.85, 0.02);
  const body = mesh(new THREE.CapsuleGeometry(0.3, 0.8, 5, 10), cloth);
  body.position.y = 1.35;
  const head = mesh(new THREE.SphereGeometry(0.25, 12, 9), skin);
  head.position.y = 2.08;
  const hood = mesh(new THREE.ConeGeometry(0.34, 0.48, 10), cloth);
  hood.position.y = 2.24;
  hood.rotation.x = Math.PI;
  const leftLeg = limb(0.1, 0.58, dark);
  leftLeg.name = "npc-leg-left";
  leftLeg.position.set(-0.14, 0.86, 0);
  const rightLeg = limb(0.1, 0.58, dark);
  rightLeg.name = "npc-leg-right";
  rightLeg.position.set(0.14, 0.86, 0);
  root.add(body, head, leftLeg, rightLeg);
  if (role === "clergy" || role === "cult-suspect") root.add(hood);
  if (role === "guard") {
    const spear = mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.8, 7), material(0x6d5941, 0.8));
    spear.position.set(0.42, 1.35, 0);
    root.add(spear);
  }
  if (role === "merchant" || role === "healer") {
    const satchel = mesh(new THREE.BoxGeometry(0.38, 0.42, 0.16), material(0x3b291f, 0.9));
    satchel.position.set(0.34, 1.14, 0.23);
    root.add(satchel);
  }
  return markSharedResources(root);
}

const npcTemplates = new Map<ActorRole, THREE.Group>();

export function buildNpc(role: ActorRole, name = "resident") {
  let template = npcTemplates.get(role);
  if (!template) {
    template = createNpcTemplate(role);
    npcTemplates.set(role, template);
  }
  const root = template.clone(true);
  root.name = `npc-${name}`;
  return root;
}

export function animateNpc(root: THREE.Group, elapsed: number, walking: boolean) {
  const leftLeg = root.getObjectByName("npc-leg-left");
  const rightLeg = root.getObjectByName("npc-leg-right");
  if (!leftLeg || !rightLeg) return;
  const stride = walking ? Math.sin(elapsed * 6.4 + root.id * 0.17) * 0.48 : 0;
  leftLeg.rotation.x += (stride - leftLeg.rotation.x) * 0.28;
  rightLeg.rotation.x += (-stride - rightLeg.rotation.x) * 0.28;
}

export function buildEnemyModel(role: EnemyRole) {
  const root = new THREE.Group();
  root.name = `enemy-${role}`;
  root.userData.visibleForward = "-Z";
  const prior = role === "hollow-prior";
  const armored = role === "armored-warden" || prior;
  const body = mesh(
    new THREE.CapsuleGeometry(prior ? 0.48 : 0.36, prior ? 1.15 : 0.8, 7, 12),
    material(armored ? 0x262b2e : 0x2d2025, armored ? 0.4 : 0.93, armored ? 0.55 : 0.02),
  );
  body.position.y = prior ? 1.65 : 1.35;
  const head = mesh(
    new THREE.SphereGeometry(prior ? 0.36 : 0.27, 12, 9),
    material(prior ? 0xb7a284 : 0x6c5b54, 0.78),
  );
  head.position.y = prior ? 2.72 : 2.08;
  const mask = mesh(
    new THREE.ConeGeometry(prior ? 0.29 : 0.2, prior ? 0.78 : 0.48, 6),
    material(prior ? 0xd2c6a8 : 0x82796d, 0.5, 0.18),
  );
  mask.rotation.x = -Math.PI / 2;
  mask.position.set(0, prior ? 2.66 : 2.02, -0.34);
  const leftArm = limb(prior ? 0.13 : 0.1, prior ? 0.78 : 0.55, material(0x252125));
  leftArm.position.set(prior ? -0.6 : -0.46, prior ? 2.05 : 1.72, 0);
  const rightArm = leftArm.clone();
  rightArm.position.x *= -1;
  root.add(body, head, mask, leftArm, rightArm);
  if (role === "cultist-skirmisher") {
    const knife = mesh(
      new THREE.ConeGeometry(0.08, 0.75, 4),
      material(0x8d9698, 0.3, 0.78),
    );
    knife.position.set(0.48, 1.2, -0.18);
    knife.rotation.z = Math.PI;
    knife.rotation.x = -0.35;
    root.add(knife);
  } else if (role === "plague-pursuer") {
    const back = mesh(
      new THREE.SphereGeometry(0.42, 10, 7),
      material(0x211a1d, 0.98, 0),
    );
    back.position.set(0, 1.72, 0.25);
    back.scale.set(1.15, 0.78, 0.72);
    root.add(back);
  } else if (role === "armored-warden") {
    const shield = mesh(
      new THREE.CylinderGeometry(0.52, 0.52, 0.12, 12),
      material(0x343a3d, 0.42, 0.62),
    );
    shield.position.set(-0.5, 1.52, -0.26);
    shield.rotation.x = Math.PI / 2;
    const mace = mesh(
      new THREE.CylinderGeometry(0.055, 0.07, 1.75, 8),
      material(0x2a2420, 0.76, 0.12),
    );
    mace.position.set(0.5, 1.18, -0.08);
    root.add(shield, mace);
  }
  if (prior) {
    const crown = new THREE.Group();
    crown.position.y = 3.04;
    const thornGeometry = new THREE.ConeGeometry(0.035, 1, 5);
    const thornMaterial = material(0x1c1818, 0.45, 0.65);
    const thorns = new THREE.InstancedMesh(
      thornGeometry,
      thornMaterial,
      7,
    );
    const transform = new THREE.Object3D();
    for (let index = 0; index < 7; index += 1) {
      const angle = (index / 7) * Math.PI * 2;
      transform.position.set(
        Math.cos(angle) * 0.28,
        0,
        Math.sin(angle) * 0.28,
      );
      transform.scale.set(1, 0.42 + (index % 2) * 0.18, 1);
      transform.rotation.set(0, -angle, 0);
      transform.updateMatrix();
      thorns.setMatrixAt(index, transform.matrix);
    }
    thorns.instanceMatrix.needsUpdate = true;
    thorns.castShadow = true;
    crown.add(thorns);
    const staff = mesh(
      new THREE.CylinderGeometry(0.055, 0.075, 2.85, 8),
      material(0x352820, 0.82, 0.08),
    );
    staff.position.set(0.68, 1.34, -0.04);
    const censer = mesh(
      new THREE.OctahedronGeometry(0.22, 0),
      material(0x665c51, 0.34, 0.58),
    );
    censer.position.set(0.68, 2.73, -0.04);
    root.add(crown, staff, censer);
  }
  return root;
}

function createAnimalTemplate(species: AnimalSpecies) {
  const root = new THREE.Group();
  root.name = `animal-${species}`;
  root.userData.visibleForward = "-Z";
  const scaleProfile: Record<
    AnimalSpecies,
    { heightMeters: number; lengthMeters: number; visualScale: number }
  > = {
    horse: { heightMeters: 1.62, lengthMeters: 2.45, visualScale: 1 },
    deer: { heightMeters: 1.02, lengthMeters: 1.72, visualScale: 1 },
    wolf: { heightMeters: 0.78, lengthMeters: 1.42, visualScale: 0.8 },
    dog: { heightMeters: 0.58, lengthMeters: 1.02, visualScale: 0.62 },
    chicken: { heightMeters: 0.48, lengthMeters: 0.55, visualScale: 0.86 },
    gull: { heightMeters: 0.43, lengthMeters: 0.58, visualScale: 0.78 },
    rat: { heightMeters: 0.2, lengthMeters: 0.42, visualScale: 0.42 },
  };
  root.userData.scaleMeters = scaleProfile[species];
  root.scale.setScalar(scaleProfile[species].visualScale);
  const palette: Record<AnimalSpecies, number> = {
    horse: 0x513b2f,
    deer: 0x755038,
    wolf: 0x4d5151,
    dog: 0x6d5139,
    chicken: 0xb5a37e,
    gull: 0xc7c8c2,
    rat: 0x4a403d,
  };
  const surface = material(palette[species], 0.92);
  const bird = species === "gull" || species === "chicken";
  const small = species === "rat" || bird;
  const body = mesh(
    new THREE.CapsuleGeometry(
      small ? 0.12 : species === "horse" ? 0.46 : 0.24,
      small ? 0.24 : species === "horse" ? 1.35 : 0.58,
      5,
      10,
    ),
    surface,
  );
  body.name = "animal-body";
  body.rotation.x = Math.PI / 2;
  body.position.y = small ? 0.35 : species === "horse" ? 1.38 : 0.78;
  const head = mesh(
    new THREE.SphereGeometry(
      small ? 0.12 : species === "horse" ? 0.28 : 0.21,
      10,
      7,
    ),
    surface,
  );
  head.name = "animal-head";
  head.position.set(
    0,
    small ? 0.43 : species === "horse" ? 1.86 : 1.0,
    small ? -0.28 : species === "horse" ? -1.03 : -0.52,
  );
  root.add(body, head);
  if (!bird) {
    let legIndex = 0;
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const leg = new THREE.Group();
      leg.name = `animal-leg-${legIndex}`;
      const legLength = small ? 0.16 : species === "horse" ? 0.92 : 0.43;
      const legRadius = small ? 0.025 : species === "horse" ? 0.07 : 0.055;
      const upperLeg = limb(legRadius, legLength * 0.48, surface);
      upperLeg.name = `animal-upper-leg-${legIndex}`;
      const lowerJoint = new THREE.Group();
      lowerJoint.name = `animal-lower-joint-${legIndex}`;
      lowerJoint.position.y = -legLength * 0.5;
      const lowerLeg = limb(legRadius * 0.86, legLength * 0.52, surface);
      lowerLeg.name = `animal-lower-leg-${legIndex}`;
      lowerJoint.add(lowerLeg);
      leg.add(upperLeg, lowerJoint);
      leg.position.set(
        x * (small ? 0.08 : species === "horse" ? 0.27 : 0.2),
        small ? 0.28 : species === "horse" ? 1.02 : 0.6,
        z * (small ? 0.09 : species === "horse" ? 0.46 : 0.3),
      );
      root.add(leg);
      legIndex += 1;
    }
  } else {
    const wing = mesh(new THREE.ConeGeometry(0.12, 0.46, 4), surface);
    wing.rotation.z = Math.PI / 2;
    wing.position.x = -0.2;
    const other = wing.clone();
    other.rotation.z *= -1;
    other.position.x = 0.2;
    root.add(wing, other);
  }
  if (species === "deer") {
    for (const side of [-1, 1]) {
      const antler = mesh(new THREE.CylinderGeometry(0.018, 0.026, 0.48, 6), material(0x4b3728, 0.9));
      antler.position.set(side * 0.11, 1.31, -0.53);
      antler.rotation.z = side * -0.32;
      root.add(antler);
    }
  }
  return markSharedResources(root);
}

const animalTemplates = new Map<AnimalSpecies, THREE.Group>();

export function buildAnimal(species: AnimalSpecies) {
  let template = animalTemplates.get(species);
  if (!template) {
    template = createAnimalTemplate(species);
    animalTemplates.set(species, template);
  }
  return template.clone(true);
}

export function animateHorse(root: THREE.Group, elapsed: number, speed01: number) {
  const speed = THREE.MathUtils.clamp(speed01, 0, 1);
  const phase = elapsed * (3.2 + speed * 7.5);
  const amplitude = speed < 0.04 ? 0 : 0.18 + speed * 0.48;
  for (let index = 0; index < 4; index += 1) {
    const leg = root.getObjectByName(`animal-leg-${index}`);
    if (!leg) continue;
    const diagonalPhase = index === 0 || index === 3 ? 0 : Math.PI;
    const target = Math.sin(phase + diagonalPhase) * amplitude;
    leg.rotation.x += (target - leg.rotation.x) * 0.34;
    const lowerJoint = root.getObjectByName(`animal-lower-joint-${index}`);
    if (lowerJoint) {
      const planted = Math.max(0, -Math.sin(phase + diagonalPhase));
      const lowerTarget = planted * amplitude * 0.72;
      lowerJoint.rotation.x +=
        (lowerTarget - lowerJoint.rotation.x) * 0.38;
    }
  }
  const head = root.getObjectByName("animal-head");
  if (head) {
    head.rotation.x = Math.sin(phase * 0.5) * speed * 0.045;
  }
  const tail = root.getObjectByName("horse-tail");
  if (tail) tail.rotation.z = Math.sin(elapsed * 2.2) * (0.04 + speed * 0.09);
}

export function buildHorse() {
  const horse = buildAnimal("horse");
  horse.name = "Ember";
  const horseSurface = material(0x4a3429, 0.94, 0.01);
  const neck = mesh(
    new THREE.CapsuleGeometry(0.19, 0.54, 5, 10),
    horseSurface,
  );
  neck.position.set(0, 1.42, -0.52);
  neck.rotation.x = -0.62;
  const mane = mesh(
    new THREE.PlaneGeometry(0.62, 0.72, 2, 3),
    new THREE.MeshStandardMaterial({
      color: 0x181514,
      roughness: 0.98,
      side: THREE.DoubleSide,
    }),
  );
  mane.position.set(0, 1.55, -0.34);
  mane.rotation.x = -0.58;
  mane.rotation.y = Math.PI / 2;
  const tail = mesh(
    new THREE.CapsuleGeometry(0.055, 0.65, 4, 7),
    material(0x1d1816, 0.98, 0),
  );
  tail.name = "horse-tail";
  tail.position.set(0, 1.03, 0.7);
  tail.rotation.x = 0.76;
  const ears = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.07, 0.27, 6),
    horseSurface,
    2,
  );
  const earTransform = new THREE.Object3D();
  for (const side of [-1, 1]) {
    earTransform.position.set(side * 0.1, 1.86, -0.76);
    earTransform.rotation.set(-0.18, 0, side * -0.09);
    earTransform.scale.set(1, 1, 1);
    earTransform.updateMatrix();
    ears.setMatrixAt(side === -1 ? 0 : 1, earTransform.matrix);
  }
  ears.instanceMatrix.needsUpdate = true;
  ears.castShadow = true;
  const saddle = mesh(new THREE.BoxGeometry(0.48, 0.18, 0.62), material(0x281b16, 0.8));
  saddle.position.set(0, 1.5, 0.02);
  horse.add(neck, mane, tail, ears, saddle);
  return horse;
}

export function buildSailboat() {
  const root = new THREE.Group();
  root.name = "coastal-sailboat";
  root.userData.visibleForward = "-Z";
  const wood = material(0x49382b, 0.76, 0.02);
  const trim = material(0x1f282b, 0.52, 0.2);
  const sailMaterial = new THREE.MeshStandardMaterial({
    color: 0xb8ad96,
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  const hull = mesh(new THREE.CapsuleGeometry(0.85, 4.2, 7, 16), wood);
  hull.rotation.x = Math.PI / 2;
  hull.scale.y = 0.52;
  const deck = mesh(new THREE.BoxGeometry(1.45, 0.15, 3.5), trim);
  deck.position.y = 0.3;
  const mast = mesh(new THREE.CylinderGeometry(0.055, 0.08, 4.8, 8), wood);
  mast.position.set(0, 2.55, 0.25);
  const sailGeometry = new THREE.BufferGeometry();
  sailGeometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute([0, 0, 0, 0, 3.9, 0, 2.05, 0.3, 0], 3),
  );
  sailGeometry.setIndex([0, 1, 2]);
  sailGeometry.computeVertexNormals();
  const sail = mesh(sailGeometry, sailMaterial, false);
  sail.position.set(0.05, 0.55, 0.25);
  const boom = mesh(
    new THREE.CylinderGeometry(0.04, 0.055, 2.65, 7),
    wood,
  );
  boom.position.set(0.05, 1.05, -0.4);
  boom.rotation.x = Math.PI / 2;
  const railPosts = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.025, 0.035, 0.62, 6),
    trim,
    8,
  );
  const railTransform = new THREE.Object3D();
  for (let index = 0; index < 8; index += 1) {
    const side = index % 2 === 0 ? -1 : 1;
    const row = Math.floor(index / 2);
    railTransform.position.set(
      side * 0.68,
      0.63,
      -1.25 + row * 0.82,
    );
    railTransform.rotation.set(0, 0, 0);
    railTransform.scale.set(1, 1, 1);
    railTransform.updateMatrix();
    railPosts.setMatrixAt(index, railTransform.matrix);
  }
  railPosts.instanceMatrix.needsUpdate = true;
  railPosts.castShadow = true;
  const rudder = mesh(
    new THREE.BoxGeometry(0.12, 0.78, 0.52),
    wood,
  );
  rudder.position.set(0, -0.22, 2.08);
  root.add(hull, deck, mast, sail, boom, railPosts, rudder);
  return root;
}
