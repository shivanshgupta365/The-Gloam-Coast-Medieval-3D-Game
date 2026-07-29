import assert from "node:assert/strict";
import test from "node:test";
import { AssetRegistry } from "../game/asset-registry";
import {
  CharacterMotor,
  forwardFromYaw,
  yawFromHeading,
} from "../game/character-motor";
import {
  buildAnimal,
  buildEnemyModel,
  buildKnightCharacter,
  buildNpc,
} from "../game/gloam-models";
import { gloamTerrainHeight } from "../game/gloam-world";
import { InputController } from "../game/input";
import {
  AdaptiveQualityController,
  createQualitySettings,
} from "../game/quality";
import {
  SAVE_VERSION,
  migrateLegacyPreferences,
  parseSave,
} from "../game/save";
import {
  completeQuestObjective,
  createInitialState,
  GameSimulation,
  transitionTravelMode,
} from "../game/simulation";
import type { SavedGameV2 } from "../game/types";
import {
  DUNGEONS,
  GLOAM_COAST_WORLD,
  MAIN_QUEST,
  NAMED_NPCS,
  SETTLEMENTS,
  getSettlementCount,
  isWorldGraphConnected,
} from "../game/world-data";
import { selectActiveCells, WorldStreamer } from "../game/world-streamer";

test("campaign begins at Vesperhold with the first investigation active", () => {
  const simulation = new GameSimulation();
  simulation.begin();
  assert.equal(simulation.state.phase, "playing");
  assert.equal(simulation.state.region, "gloam-coast");
  assert.match(simulation.state.currentLocation, /Vesperhold/);
  assert.equal(simulation.state.quest.activeQuestId, "ash-on-the-bells");
  assert.match(simulation.state.objective, /Mother Ysabet/);
});

test("local -Z character forward aligns with all eight movement headings", () => {
  const headings = [
    [0, -1],
    [0, 1],
    [1, 0],
    [-1, 0],
    [1, -1],
    [-1, -1],
    [1, 1],
    [-1, 1],
  ] as const;
  for (const [x, z] of headings) {
    const yaw = yawFromHeading(x, z);
    const forward = forwardFromYaw(yaw);
    const length = Math.hypot(x, z);
    const dot = forward.x * (x / length) + forward.z * (z / length);
    assert.ok(dot >= 0.999999, `heading ${x},${z} had dot ${dot}`);
  }
  assert.equal(yawFromHeading(0, 0, 1.25), 1.25);
});

test("world graph contains exactly three cities, two ports and three reachable dungeons", () => {
  assert.equal(getSettlementCount("city"), 3);
  assert.equal(getSettlementCount("port"), 2);
  assert.equal(DUNGEONS.length, 3);
  assert.equal(SETTLEMENTS.length, 5);
  assert.equal(new Set([...SETTLEMENTS, ...DUNGEONS].map((entry) => entry.id)).size, 8);
  assert.equal(isWorldGraphConnected(), true);
  assert.equal(GLOAM_COAST_WORLD.roads.length, 4);
  assert.equal(GLOAM_COAST_WORLD.discoveries.length, 5);
});

test("world population includes 24 named residents and all required animal species", () => {
  assert.equal(NAMED_NPCS.length, 24);
  const species = new Set(GLOAM_COAST_WORLD.animals.map((entry) => entry.species));
  assert.deepEqual(
    [...species].sort(),
    ["chicken", "deer", "dog", "gull", "horse", "rat", "wolf"],
  );
});

test("quest objective and reward completion are idempotent", () => {
  const initial = createInitialState().quest;
  const first = completeQuestObjective(initial, "speak-ysabet");
  const repeated = completeQuestObjective(first.quest, "speak-ysabet");
  assert.equal(first.reward, 0);
  assert.equal(repeated.reward, 0);
  assert.deepEqual(repeated.quest.completedObjectives, ["speak-ysabet"]);

  let quest = repeated.quest;
  quest = completeQuestObjective(quest, "enter-ossuary").quest;
  const completion = completeQuestObjective(quest, "claim-varra-seal");
  const secondCompletion = completeQuestObjective(
    completion.quest,
    "claim-varra-seal",
  );
  assert.equal(completion.reward, MAIN_QUEST[0].reward);
  assert.equal(secondCompletion.reward, 0);
  assert.equal(completion.quest.stageIndex, 1);
  assert.equal(
    completion.quest.completedQuests.filter(
      (entry) => entry === "ash-on-the-bells",
    ).length,
    1,
  );
});

test("all active dungeons remain enterable after an exit or checkpoint recovery", () => {
  for (const dungeon of DUNGEONS) {
    const stageIndex = MAIN_QUEST.findIndex((quest) =>
      quest.objectives.some((objective) => objective.region === dungeon.region),
    );
    assert.ok(stageIndex >= 0, `missing quest stage for ${dungeon.id}`);
    const stage = MAIN_QUEST[stageIndex];
    const interiorIndex = stage.objectives.findIndex(
      (objective) => objective.region === dungeon.region,
    );
    const simulation = new GameSimulation();
    simulation.begin();
    simulation.state.quest = {
      activeQuestId: stage.id,
      stageIndex,
      completedObjectives: stage.objectives
        .slice(0, interiorIndex)
        .map((objective) => objective.id),
      completedQuests: MAIN_QUEST.slice(0, stageIndex).map((quest) => quest.id),
      rewardedKeys: [],
    };
    simulation.state.region = "gloam-coast";
    simulation.state.player = { ...dungeon.position };

    simulation.interact();
    assert.equal(simulation.state.region, dungeon.region);

    simulation.leaveInterior();
    simulation.state.player = { ...dungeon.position };
    simulation.interact();
    assert.equal(simulation.state.region, dungeon.region);
  }
});

test("streaming selects the active cell plus two neighboring rings without duplicates", () => {
  const cells = selectActiveCells(
    "gloam-coast",
    { x: 0, y: 0, z: 0 },
    2,
  );
  assert.equal(cells.length, 25);
  assert.equal(new Set(cells).size, 25);
  const streamer = new WorldStreamer();
  const first = streamer.update("gloam-coast", { x: 0, y: 0, z: 0 }, 2);
  const second = streamer.update("gloam-coast", { x: 97, y: 0, z: 0 }, 2);
  assert.equal(first.active.length, 25);
  assert.ok(second.preload.length > 0);
  assert.ok(second.unload.length > 0);
  assert.ok(second.active.some((id) => first.active.includes(id)));
  const westEdge = selectActiveCells(
    "gloam-coast",
    { x: -1200, y: 0, z: -900 },
    2,
  );
  const eastEdge = selectActiveCells(
    "gloam-coast",
    { x: 1200, y: 0, z: 900 },
    2,
  );
  assert.ok(westEdge.every((id) => !id.includes(":-")));
  assert.ok(
    eastEdge.every((id) => {
      const [, x, z] = id.split(":").map(Number);
      return x <= 24 && z <= 18;
    }),
  );
});

test("travel mode transitions enforce proximity, water and dungeon constraints", () => {
  const base = {
    region: "gloam-coast" as const,
    nearHorse: false,
    nearBoat: false,
    coastalWater: false,
  };
  assert.equal(transitionTravelMode("foot", "horse", base), "foot");
  assert.equal(
    transitionTravelMode("foot", "horse", { ...base, nearHorse: true }),
    "horse",
  );
  assert.equal(
    transitionTravelMode("foot", "boat", {
      ...base,
      nearBoat: true,
      coastalWater: false,
    }),
    "foot",
  );
  assert.equal(
    transitionTravelMode("foot", "boat", {
      ...base,
      nearBoat: true,
      coastalWater: true,
    }),
    "boat",
  );
  assert.equal(
    transitionTravelMode("horse", "horse", {
      ...base,
      nearHorse: true,
    }),
    "foot",
  );
  assert.equal(
    transitionTravelMode("horse", "horse", {
      ...base,
      nearHorse: true,
      region: "drowned-abbey",
    }),
    "foot",
  );
});

test("SavedGameV2 validates round trips and rejects malformed or unknown state", () => {
  const state = createInitialState();
  const save: SavedGameV2 = {
    version: SAVE_VERSION,
    savedAt: Date.now(),
    region: state.region,
    player: state.player,
    playerYaw: state.playerYaw,
    checkpoint: state.checkpoint,
    quest: state.quest,
    discoveries: state.discoveries,
    vehicles: state.vehicles,
    health: state.health,
    score: state.score,
    elapsed: state.elapsed,
    preferences: {
      preset: "high",
      masterVolume: 0.8,
      mouseSensitivity: 1,
    },
  };
  assert.deepEqual(parseSave(JSON.stringify(save)), save);
  assert.equal(parseSave("{no"), null);
  assert.equal(parseSave({ ...save, region: "neon" }), null);
  assert.equal(parseSave({ ...save, health: Number.NaN }), null);
  assert.equal(parseSave({ ...save, discoveries: new Array(1000).fill("x") }), null);
  assert.equal(parseSave({ ...save, vehicles: undefined }), null);
  assert.equal(
    parseSave({
      ...save,
      vehicles: save.vehicles.map((vehicle) => ({ ...vehicle, mounted: true })),
    }),
    null,
  );
  assert.equal(
    parseSave({
      ...save,
      quest: {
        ...save.quest,
        completedObjectives: MAIN_QUEST[0].objectives.map(
          (objective) => objective.id,
        ),
      },
    }),
    null,
  );
  assert.equal(migrateLegacyPreferences('{"preset":"ultra"}').preset, "ultra");
  assert.equal(migrateLegacyPreferences('{"preset":"broken"}').preset, "auto");

  const mountedSave = structuredClone(save);
  mountedSave.vehicles[0].mounted = true;
  const restored = new GameSimulation();
  restored.restore(mountedSave);
  assert.equal(restored.state.travelMode, "foot");
  assert.equal(
    restored.state.vehicles.filter((vehicle) => vehicle.mounted).length,
    0,
  );
  assert.ok(
    restored.state.vehicles.every(
      (vehicle) =>
        vehicle.velocity.x === 0 &&
        vehicle.velocity.y === 0 &&
        vehicle.velocity.z === 0,
    ),
  );
});

test("held boost cannot bypass an empty stamina reserve", () => {
  const simulation = new GameSimulation();
  simulation.begin();
  const horse = simulation.state.vehicles.find(
    (vehicle) => vehicle.mode === "horse",
  );
  assert.ok(horse);
  horse.mounted = true;
  simulation.state.travelMode = "horse";
  simulation.state.player = { ...horse.position };
  simulation.state.stamina = 0;
  for (let frame = 0; frame < 60; frame += 1) {
    simulation.moveVehicle(0, 1, true, 1 / 60);
  }
  assert.ok(Math.hypot(horse.velocity.x, horse.velocity.z) <= 9.01);
  assert.equal(simulation.state.stamina, 0);
});

test("NPC schedules resume after a contextual bark expires", () => {
  const simulation = new GameSimulation();
  simulation.begin();
  const ysabet = simulation.state.actors.find(
    (actor) => actor.id === "mother-ysabet",
  );
  assert.ok(ysabet);
  simulation.state.player = { ...ysabet.position };
  simulation.interact();
  assert.equal(ysabet.navigationState, "speaking");
  for (let frame = 0; frame < 120; frame += 1) {
    simulation.update(0.05);
  }
  assert.equal(simulation.state.dialogue, "");
  assert.notEqual(ysabet.navigationState, "speaking");
});

test("character motor supports buffered jump, gravity and collision-resolved movement", () => {
  const motor = new CharacterMotor(
    { x: 0, y: 1.05, z: 0 },
    (position, desired) => {
      const nextY = position.y + desired.y;
      const grounded = nextY <= 1.05;
      return {
        movement: {
          x: Math.min(1, position.x + desired.x) - position.x,
          y: (grounded ? 1.05 : nextY) - position.y,
          z: desired.z,
        },
        grounded,
        hitWall: position.x + desired.x > 1,
      };
    },
  );
  const jumped = motor.step(
    { headingX: 1, headingZ: 0, sprint: false, jump: true, dodge: false },
    1 / 60,
  );
  assert.ok(jumped.velocity.y > 0);
  let result = jumped;
  for (let frame = 0; frame < 120; frame += 1) {
    result = motor.step(
      { headingX: 1, headingZ: 0, sprint: true, jump: false, dodge: false },
      1 / 60,
    );
  }
  assert.ok(result.position.x <= 1);
  assert.ok(result.position.y >= 1.05);
});

test("Gloam terrain is deterministic, finite and within world height limits", () => {
  const samples = [
    [0, 335],
    [-760, 455],
    [-300, -165],
    [650, -470],
    [1040, -120],
  ] as const;
  const first = samples.map(([x, z]) => gloamTerrainHeight(x, z));
  const second = samples.map(([x, z]) => gloamTerrainHeight(x, z));
  assert.deepEqual(first, second);
  assert.ok(first.every((height) => Number.isFinite(height)));
  assert.ok(first.every((height) => height > -10 && height < 50));
});

test("original character builders retain medieval gameplay silhouettes", () => {
  const knight = buildKnightCharacter();
  const prior = buildEnemyModel("hollow-prior");
  const guard = buildNpc("guard");
  const horse = buildAnimal("horse");
  assert.equal(knight.userData.visibleForward, "-Z");
  assert.ok(knight.getObjectByName("longsword"));
  assert.match(prior.name, /hollow-prior/);
  assert.ok(guard.getObjectByName("npc-resident"));
  assert.match(horse.name, /horse/);
});

test("asset registry reference counts shared resources before disposal", () => {
  let disposed = 0;
  const registry = new AssetRegistry<{ dispose(): void }>();
  const first = registry.acquire("stone", () => ({
    dispose: () => {
      disposed += 1;
    },
  }));
  const second = registry.acquire("stone", () => {
    throw new Error("factory should not run twice");
  });
  assert.equal(first, second);
  assert.equal(registry.references("stone"), 2);
  registry.release("stone");
  assert.equal(disposed, 0);
  registry.release("stone");
  assert.equal(disposed, 1);
});

test("adaptive quality and input reset remain deterministic", () => {
  const controller = new AdaptiveQualityController();
  let settings = createQualitySettings("auto");
  for (let frame = 0; frame < 60; frame += 1) {
    settings = controller.update(settings, 24, 3 + frame / 60);
  }
  assert.ok(settings.renderScale < 1.25);
  const input = new InputController();
  input.press("attack");
  input.press("forward");
  input.reset();
  assert.equal(input.consume("attack"), false);
  assert.equal(input.isHeld("forward"), false);
});
