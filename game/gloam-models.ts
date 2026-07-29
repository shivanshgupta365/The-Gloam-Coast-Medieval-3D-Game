"use client";

import * as THREE from "three/webgpu";
import type { ActorRole, AnimalSpecies, EnemyRole } from "./types";

interface KnightRig {
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  cape: THREE.Mesh;
  sword: THREE.Group;
}

const knightRigs = new WeakMap<THREE.Object3D, KnightRig>();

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

  const helmet = mesh(new THREE.SphereGeometry(0.34, 20, 14), darkSteel);
  helmet.position.y = 2.54;
  helmet.scale.y = 1.08;
  const visor = mesh(new THREE.BoxGeometry(0.56, 0.22, 0.08), steel);
  visor.position.set(0, 2.52, -0.3);
  for (let slot = -2; slot <= 2; slot += 1) {
    const opening = mesh(new THREE.BoxGeometry(0.045, 0.06, 0.02), material(0x090a0b, 1, 0));
    opening.position.set(slot * 0.09, 2.55, -0.346);
    root.add(opening);
  }
  const crest = mesh(new THREE.BoxGeometry(0.06, 0.22, 0.42), oxblood);
  crest.position.set(0, 2.88, 0.02);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.54, 2.02, 0);
  const rightArm = new THREE.Group();
  rightArm.position.set(0.54, 2.02, 0);
  for (const [side, arm] of [[-1, leftArm], [1, rightArm]] as const) {
    const pauldron = mesh(new THREE.SphereGeometry(0.23, 12, 8), steel);
    pauldron.scale.set(1.22, 0.74, 1.04);
    pauldron.position.x = side * 0.025;
    const upper = limb(0.11, 0.48, cloth);
    const bracer = limb(0.13, 0.32, darkSteel);
    bracer.position.y = -0.68;
    const glove = mesh(new THREE.SphereGeometry(0.13, 10, 8), leather);
    glove.position.y = -0.96;
    arm.add(pauldron, upper, bracer, glove);
  }

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.22, 1.24, 0);
  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.22, 1.24, 0);
  for (const leg of [leftLeg, rightLeg]) {
    const thigh = limb(0.15, 0.48, cloth);
    const greave = limb(0.14, 0.42, darkSteel);
    greave.position.y = -0.68;
    const boot = mesh(new THREE.BoxGeometry(0.28, 0.25, 0.46), leather);
    boot.position.set(0, -1.03, -0.1);
    leg.add(thigh, greave, boot);
  }

  const capeGeometry = new THREE.PlaneGeometry(0.95, 1.55, 6, 8);
  const cape = mesh(capeGeometry, oxblood);
  cape.position.set(0, 1.64, 0.34);
  cape.rotation.x = 0.08;

  const sword = new THREE.Group();
  sword.name = "longsword";
  sword.position.set(0.1, -1.06, -0.04);
  sword.rotation.x = 0.12;
  const blade = mesh(new THREE.BoxGeometry(0.075, 1.25, 0.035), edge);
  blade.position.y = -0.72;
  const point = mesh(new THREE.ConeGeometry(0.045, 0.22, 4), edge);
  point.rotation.y = Math.PI / 4;
  point.position.y = -1.45;
  const guard = mesh(new THREE.BoxGeometry(0.48, 0.06, 0.09), steel);
  guard.position.y = -0.06;
  const grip = mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.28, 8), leather);
  grip.position.y = 0.12;
  sword.add(blade, point, guard, grip);
  rightArm.add(sword);

  root.add(
    torso,
    breastplate,
    gorget,
    belt,
    helmet,
    visor,
    crest,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    cape,
  );
  knightRigs.set(root, { leftArm, rightArm, leftLeg, rightLeg, cape, sword });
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
  const stride = Math.sin(elapsed * (6.2 + locomotion * 4.5)) * locomotion;
  rig.leftLeg.rotation.x = stride * 0.62;
  rig.rightLeg.rotation.x = -stride * 0.62;
  rig.leftArm.rotation.x = -stride * 0.38;
  rig.rightArm.rotation.x =
    stride * 0.24 - Math.sin(attack * Math.PI) * 1.65;
  rig.rightArm.rotation.z = -Math.sin(attack * Math.PI) * 0.38;
  rig.sword.rotation.z = Math.sin(attack * Math.PI) * 0.28;
  const cape = rig.cape.geometry.attributes.position;
  for (let index = 0; index < cape.count; index += 1) {
    const originalZ = index % 2 ? 0 : 0.01;
    cape.setZ(
      index,
      originalZ +
        Math.sin(elapsed * 2.4 + cape.getY(index) * 2.7) *
          (0.025 + locomotion * 0.04),
    );
  }
  cape.needsUpdate = true;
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

export function buildNpc(role: ActorRole, name = "resident") {
  const root = new THREE.Group();
  root.name = `npc-${name}`;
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
  leftLeg.position.set(-0.14, 0.86, 0);
  const rightLeg = limb(0.1, 0.58, dark);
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
  return root;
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
  if (prior) {
    const crown = new THREE.Group();
    crown.position.y = 3.04;
    for (let index = 0; index < 7; index += 1) {
      const thorn = mesh(new THREE.ConeGeometry(0.035, 0.42 + (index % 2) * 0.18, 5), material(0x1c1818, 0.45, 0.65));
      const angle = (index / 7) * Math.PI * 2;
      thorn.position.set(Math.cos(angle) * 0.28, 0, Math.sin(angle) * 0.28);
      crown.add(thorn);
    }
    root.add(crown);
  }
  return root;
}

export function buildAnimal(species: AnimalSpecies) {
  const root = new THREE.Group();
  root.name = `animal-${species}`;
  root.userData.visibleForward = "-Z";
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
    new THREE.CapsuleGeometry(small ? 0.12 : species === "horse" ? 0.34 : 0.24, small ? 0.24 : species === "horse" ? 0.9 : 0.58, 5, 10),
    surface,
  );
  body.rotation.x = Math.PI / 2;
  body.position.y = small ? 0.35 : species === "horse" ? 1.18 : 0.78;
  const head = mesh(new THREE.SphereGeometry(small ? 0.12 : 0.21, 10, 7), surface);
  head.position.set(0, small ? 0.43 : species === "horse" ? 1.58 : 1.0, small ? -0.28 : species === "horse" ? -0.72 : -0.52);
  root.add(body, head);
  if (!bird) {
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const leg = limb(small ? 0.025 : 0.055, small ? 0.16 : species === "horse" ? 0.74 : 0.43, surface);
      leg.position.set(x * (small ? 0.08 : 0.2), small ? 0.28 : species === "horse" ? 0.86 : 0.6, z * (small ? 0.09 : 0.3));
      root.add(leg);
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
  return root;
}

export function buildHorse() {
  const horse = buildAnimal("horse");
  horse.name = "Ember";
  const saddle = mesh(new THREE.BoxGeometry(0.48, 0.18, 0.62), material(0x281b16, 0.8));
  saddle.position.set(0, 1.5, 0.02);
  horse.add(saddle);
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
  root.add(hull, deck, mast, sail);
  return root;
}
