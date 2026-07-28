import assert from "node:assert/strict";
import test from "node:test";
import {
  GameSimulation,
  NEON_GATES,
  VERDANT_TARGETS,
} from "../game/simulation";
import {
  AdaptiveQualityController,
  createQualitySettings,
} from "../game/quality";
import {
  buildEnemy,
  buildPlayer,
  buildWildlife,
  getPlayerRig,
  getWildlifeRig,
  getWraithRig,
} from "../game/character-models";
import { realismTerrainHeight } from "../game/realism-world";
import { InputController } from "../game/input";

test("campaign starts in the hub with three incomplete realms", () => {
  const simulation = new GameSimulation();
  simulation.begin();
  assert.equal(simulation.state.phase, "playing");
  assert.equal(simulation.state.realm, "hub");
  assert.deepEqual(simulation.state.completedRealms, []);
  assert.match(simulation.state.objective, /three fractured realms/i);
});

test("verdant completes after all three beacons", () => {
  const simulation = new GameSimulation();
  simulation.begin();
  simulation.enterRealm("verdant");

  for (const target of VERDANT_TARGETS) {
    simulation.state.player.x = target.x;
    simulation.state.player.z = target.z;
    simulation.interact();
  }

  assert.equal(simulation.state.realmProgress, 1);
  assert.ok(simulation.state.completedRealms.includes("verdant"));
  assert.equal(simulation.state.activatedTargets.length, 3);
});

test("ashen spawns the Warden after the initial wraiths fall", () => {
  const simulation = new GameSimulation();
  simulation.begin();
  simulation.enterRealm("ashen");

  for (const enemy of simulation.state.enemies) {
    simulation.state.player.x = enemy.position.x;
    simulation.state.player.z = enemy.position.z;
    for (let hit = 0; hit < 3; hit += 1) {
      simulation.attack(false);
      simulation.update(0.5);
    }
  }

  assert.ok(simulation.state.enemies.some((enemy) => enemy.isBoss));
  assert.match(simulation.state.objective, /Crownless Warden/);
});

test("neon drive scores gates and restores the realm", () => {
  const simulation = new GameSimulation();
  simulation.begin();
  simulation.enterRealm("neon");
  simulation.toggleVehicle();
  assert.equal(simulation.state.inVehicle, true);

  for (const gate of NEON_GATES) {
    simulation.state.player.x = gate.x;
    simulation.state.player.z = gate.z + 0.2;
    simulation.drive(0, false, 0.01);
  }
  simulation.state.player.z = -181;
  simulation.drive(0, false, 0.01);

  assert.equal(simulation.state.realmProgress, 1);
  assert.ok(simulation.state.completedRealms.includes("neon"));
});

test("adaptive profile reduces render scale under sustained pressure", () => {
  const controller = new AdaptiveQualityController();
  let settings = createQualitySettings("auto");
  for (let frame = 0; frame < 60; frame += 1) {
    settings = controller.update(settings, 24, 3 + frame / 60);
  }
  assert.ok(settings.renderScale < 1.25);

  const ultra = createQualitySettings("ultra");
  const unchanged = controller.update(ultra, 30, 10);
  assert.equal(unchanged.renderScale, 1.5);
});

test("Lucid Earth terrain is deterministic and keeps objective approaches playable", () => {
  const samples = [
    [0, 26],
    [-22, -14],
    [20, -24],
    [4, -45],
    [34, -52],
  ] as const;
  const firstPass = samples.map(([x, z]) => realismTerrainHeight(x, z));
  const secondPass = samples.map(([x, z]) => realismTerrainHeight(x, z));

  assert.deepEqual(firstPass, secondPass);
  assert.ok(firstPass.every((height) => Number.isFinite(height)));
  assert.ok(firstPass.every((height) => height > -3 && height < 16));
});

test("procedural character rigs retain animation and combat anchors", () => {
  const player = buildPlayer();
  const wraith = buildEnemy(false);
  const warden = buildEnemy(true);
  const wildlife = buildWildlife();

  assert.ok(getPlayerRig(player));
  assert.ok(getWraithRig(wraith));
  assert.ok(getWraithRig(warden)?.boss);
  assert.ok(getWildlifeRig(wildlife));
  assert.ok(wraith.getObjectByName("core"));
  assert.ok(warden.getObjectByName("core"));
  assert.ok(player.getObjectByName("riftblade"));
});

test("input reset clears queued actions before menus resume gameplay", () => {
  const input = new InputController();
  input.press("attack");
  input.press("forward");
  input.reset();

  assert.equal(input.consume("attack"), false);
  assert.equal(input.isHeld("forward"), false);
});
