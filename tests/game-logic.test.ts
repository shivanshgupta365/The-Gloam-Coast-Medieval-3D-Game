import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three/webgpu";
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
import {
  WORLD_HLOD_SEGMENTS,
  WORLD_LANDMARK_HLOD_DRAW_CALLS,
  ensureGeometryUv,
  gloamTerrainHeight,
} from "../game/gloam-world";
import { InputController } from "../game/input";
import {
  AdaptiveQualityController,
  createQualitySettings,
  shadowCasterCellRadiusForPreset,
  shadowUpdateIntervalForPreset,
} from "../game/quality";
import {
  SAVE_KEY,
  SAVE_VERSION,
  getBrowserStorage,
  loadSavedGame,
  migrateSavedGameV2,
  migrateLegacyPreferences,
  parseSave,
  saveGame,
} from "../game/save";
import {
  completeQuestObjective,
  completeMissionObjective,
  createInitialProgression,
  createInitialState,
  GameSimulation,
  transitionTravelMode,
} from "../game/simulation";
import type { SavedGameV2, SavedGameV3 } from "../game/types";
import {
  DUNGEONS,
  GLOAM_COAST_WORLD,
  GUILDS,
  GUILD_MISSIONS,
  INVENTORY_ITEMS,
  LAKES,
  MAIN_QUEST,
  NAMED_NPCS,
  ROADS,
  SETTLEMENTS,
  VENDORS,
  getSettlementCount,
  isWorldGraphConnected,
} from "../game/world-data";
import {
  selectActiveCells,
  streamingSignature,
  streamingRadiusForPreset,
  WorldStreamer,
} from "../game/world-streamer";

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
  assert.equal(yawFromHeading(Number.NaN, 1, 0.75), 0.75);
  assert.equal(yawFromHeading(1, Number.POSITIVE_INFINITY, -0.5), -0.5);
  assert.ok(Math.abs(yawFromHeading(0, -1)) < Number.EPSILON);
  assert.ok(Math.abs(yawFromHeading(1, 0) + Math.PI / 2) < 1e-12);
  assert.ok(Math.abs(yawFromHeading(-1, 0) - Math.PI / 2) < 1e-12);
  assert.ok(Math.abs(Math.abs(yawFromHeading(0, 1)) - Math.PI) < 1e-12);
});

test("authored meshes receive finite box-projected UVs before texture assignment", () => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [
        -2, -1, 0,
        2, -1, 0,
        2, 3, 0,
        -2, -1, 0,
        2, 3, 0,
        -2, 3, 0,
      ],
      3,
    ),
  );
  geometry.computeVertexNormals();

  assert.equal(ensureGeometryUv(geometry), true);
  const uv = geometry.getAttribute("uv");
  assert.equal(uv.count, geometry.getAttribute("position").count);
  for (let index = 0; index < uv.count; index += 1) {
    assert.ok(Number.isFinite(uv.getX(index)));
    assert.ok(Number.isFinite(uv.getY(index)));
    assert.ok(uv.getX(index) >= 0 && uv.getX(index) <= 1);
    assert.ok(uv.getY(index) >= 0 && uv.getY(index) <= 1);
  }
  assert.equal(ensureGeometryUv(geometry), false);
});

test("world graph connects three cities, two ports, four villages and three dungeons", () => {
  assert.equal(getSettlementCount("city"), 3);
  assert.equal(getSettlementCount("port"), 2);
  assert.equal(getSettlementCount("village"), 4);
  assert.equal(DUNGEONS.length, 3);
  assert.equal(SETTLEMENTS.length, 9);
  assert.equal(LAKES.length, 2);
  assert.equal(MAIN_QUEST.length, 10);
  assert.equal(new Set([...SETTLEMENTS, ...DUNGEONS].map((entry) => entry.id)).size, 12);
  assert.equal(isWorldGraphConnected(), true);
  assert.equal(GLOAM_COAST_WORLD.roads.length, 4);
  assert.equal(GLOAM_COAST_WORLD.discoveries.length, 5);
});

test("world population includes village residents and all required animal species", () => {
  assert.equal(NAMED_NPCS.length, 48);
  assert.equal(WORLD_HLOD_SEGMENTS.x * WORLD_HLOD_SEGMENTS.z, 1200);
  assert.equal(WORLD_LANDMARK_HLOD_DRAW_CALLS, 4);
  const species = new Set(GLOAM_COAST_WORLD.animals.map((entry) => entry.species));
  assert.deepEqual(
    [...species].sort(),
    ["chicken", "deer", "dog", "gull", "horse", "rat", "wolf"],
  );
});

test("population templates share geometry and materials across repeated residents", () => {
  const firstNpc = buildNpc("guard", "First");
  const secondNpc = buildNpc("guard", "Second");
  const firstNpcMesh = firstNpc.getObjectByProperty("isMesh", true) as THREE.Mesh;
  const secondNpcMesh = secondNpc.getObjectByProperty("isMesh", true) as THREE.Mesh;
  assert.equal(firstNpcMesh.geometry, secondNpcMesh.geometry);
  assert.equal(firstNpcMesh.material, secondNpcMesh.material);

  const firstAnimal = buildAnimal("gull");
  const secondAnimal = buildAnimal("gull");
  const firstAnimalMesh = firstAnimal.getObjectByProperty("isMesh", true) as THREE.Mesh;
  const secondAnimalMesh = secondAnimal.getObjectByProperty("isMesh", true) as THREE.Mesh;
  assert.equal(firstAnimalMesh.geometry, secondAnimalMesh.geometry);
  assert.equal(firstAnimalMesh.material, secondAnimalMesh.material);
});

test("context prompts prioritize conversation while vehicles remain on F", () => {
  const simulation = new GameSimulation();
  simulation.begin();
  const ysabet = simulation.state.actors.find((actor) => actor.id === "mother-ysabet");
  const horse = simulation.state.vehicles.find((vehicle) => vehicle.mode === "horse");
  assert.ok(ysabet && horse);
  simulation.state.player = { ...ysabet.position };
  horse.position = { ...ysabet.position };
  simulation.update(1 / 60);
  assert.match(simulation.state.contextPrompt, /Mother Ysabet/);
  simulation.interact();
  assert.equal(simulation.state.travelMode, "foot");
  assert.match(simulation.state.dialogue, /Mother Ysabet/);
  simulation.toggleVehicle();
  assert.equal(simulation.state.travelMode, "horse");
});

test("residents patrol within a bounded home area during waking hours", () => {
  const simulation = new GameSimulation();
  simulation.begin();
  const resident = simulation.state.actors.find((actor) => actor.id === "pilgrim-ada");
  const definition = NAMED_NPCS.find((actor) => actor.id === "pilgrim-ada");
  assert.ok(resident && definition);
  simulation.state.player = { ...resident.position };
  for (let index = 0; index < 3600; index += 1) simulation.update(1 / 60);
  assert.ok(
    Math.hypot(
      resident.position.x - definition.position.x,
      resident.position.z - definition.position.z,
    ) < 18,
  );
});

test("resident schedules react to hour and severe weather without moving guards off watch", () => {
  const simulation = new GameSimulation();
  simulation.begin();
  const merchant = simulation.state.actors.find((actor) => actor.id === "mira-vell");
  const guard = simulation.state.actors.find((actor) => actor.id === "sir-cadoc");
  assert.ok(merchant && guard);
  simulation.state.player = { x: 0, y: 2, z: 260 };
  simulation.state.dayTime = 0.5;
  simulation.state.weather = "storm";
  simulation.update(1 / 60);
  assert.equal(merchant.schedule, "shelter");
  assert.notEqual(guard.schedule, "shelter");

  simulation.state.dayTime = 23 / 24;
  simulation.state.weather = "clear";
  simulation.update(1 / 60);
  assert.equal(merchant.schedule, "rest");
  assert.equal(guard.schedule, "rest");
});

test("airborne dodge does not consume stamina or grant an invalid dodge", () => {
  const simulation = new GameSimulation();
  simulation.begin();
  simulation.state.grounded = false;
  assert.equal(simulation.notifyDodge(), false);
  assert.equal(simulation.state.stamina, 100);
  simulation.state.grounded = true;
  assert.equal(simulation.notifyDodge(), true);
  assert.equal(simulation.state.stamina, 82);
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

test("both starter guild contracts progress in order and reward exactly once", () => {
  let progression = createInitialProgression();
  assert.equal(GUILDS.length, 2);
  assert.equal(GUILD_MISSIONS.length, 2);
  assert.equal(VENDORS.length, 2);
  assert.equal(INVENTORY_ITEMS.length, 4);

  const lantern = GUILD_MISSIONS.find(
    (mission) => mission.id === "lantern-bellcross-tracks",
  );
  assert.ok(lantern);
  const outOfOrder = completeMissionObjective(
    progression,
    lantern.id,
    "inspect-bellcross-tracks",
  );
  assert.equal(outOfOrder.objectiveCompleted, false);
  assert.deepEqual(outOfOrder.progression, progression);

  progression = completeMissionObjective(
    progression,
    lantern.id,
    "brief-elowen",
  ).progression;
  const lanternComplete = completeMissionObjective(
    progression,
    lantern.id,
    "inspect-bellcross-tracks",
  );
  assert.equal(lanternComplete.missionCompleted, true);
  assert.equal(lanternComplete.rewardCurrency, lantern.reward.currency);
  assert.equal(
    lanternComplete.progression.guilds["lantern-company"].reputation,
    lantern.reward.reputation,
  );
  const lanternRepeated = completeMissionObjective(
    lanternComplete.progression,
    lantern.id,
    "inspect-bellcross-tracks",
  );
  assert.equal(lanternRepeated.rewardCurrency, 0);
  assert.deepEqual(lanternRepeated.progression, lanternComplete.progression);

  progression = lanternComplete.progression;
  progression = completeMissionObjective(
    progression,
    "salt-ledger-delivery",
    "collect-salt-tally",
  ).progression;
  assert.equal(
    progression.inventory.find((item) => item.itemId === "sealed-salt-tally")
      ?.quantity,
    1,
  );
  const saltComplete = completeMissionObjective(
    progression,
    "salt-ledger-delivery",
    "deliver-salt-tally",
  );
  assert.equal(saltComplete.missionCompleted, true);
  assert.equal(
    saltComplete.progression.inventory.some(
      (item) => item.itemId === "sealed-salt-tally",
    ),
    false,
  );
  assert.equal(
    saltComplete.progression.guilds["salt-ledger"].completedMissions[0],
    "salt-ledger-delivery",
  );
});

test("simulation exposes E guild focus while F remains vehicle-only", () => {
  const simulation = new GameSimulation();
  simulation.begin();
  const elowen = simulation.state.actors.find(
    (actor) => actor.id === "registrar-elowen",
  );
  const horse = simulation.state.vehicles.find(
    (vehicle) => vehicle.mode === "horse",
  );
  assert.ok(elowen && horse);
  simulation.state.player = { ...elowen.position };
  horse.position = { ...elowen.position };
  simulation.update(1 / 60);
  assert.equal(simulation.getInteractionFocus()?.kind, "mission");
  assert.equal(simulation.getInteractionFocus()?.action, "interact");
  assert.match(simulation.state.contextPrompt, /^E/);
  simulation.interact();
  assert.deepEqual(
    simulation.state.progression.missions["lantern-bellcross-tracks"]
      .completedObjectives,
    ["brief-elowen"],
  );
  assert.equal(simulation.state.travelMode, "foot");

  simulation.toggleVehicle();
  simulation.update(1 / 60);
  assert.equal(simulation.getInteractionFocus()?.kind, "vehicle");
  assert.equal(simulation.getInteractionFocus()?.action, "vehicle");
  assert.match(simulation.state.contextPrompt, /^F/);
});

test("vendor purchases persist stock and reject unaffordable or exhausted items", () => {
  const simulation = new GameSimulation();
  simulation.begin();
  const first = simulation.purchaseFromVendor(
    "mira-vesperhold-provisions",
    "healing-draught",
  );
  assert.deepEqual(first, { purchased: true, price: 48 });
  assert.equal(simulation.state.progression.currency, 27);
  assert.equal(
    simulation.state.progression.inventory.find(
      (entry) => entry.itemId === "healing-draught",
    )?.quantity,
    3,
  );
  assert.deepEqual(
    simulation.purchaseFromVendor(
      "mira-vesperhold-provisions",
      "healing-draught",
    ),
    { purchased: false, reason: "insufficient-currency" },
  );
});

test("every campaign stage rewards exactly once across repeated objectives", () => {
  let quest = createInitialState().quest;
  let totalReward = 0;

  for (const definition of MAIN_QUEST) {
    for (const objective of definition.objectives) {
      const completion = completeQuestObjective(quest, objective.id);
      totalReward += completion.reward;
      quest = completion.quest;

      const repeated = completeQuestObjective(quest, objective.id);
      assert.equal(repeated.reward, 0);
      assert.deepEqual(repeated.quest, quest);
    }

    assert.equal(
      quest.completedQuests.filter((id) => id === definition.id).length,
      1,
    );
    assert.equal(
      quest.rewardedKeys.filter((key) => key === `quest:${definition.id}`)
        .length,
      1,
    );
  }

  assert.equal(
    totalReward,
    MAIN_QUEST.reduce((sum, definition) => sum + definition.reward, 0),
  );
  assert.equal(quest.stageIndex, MAIN_QUEST.length);
  assert.equal(quest.activeQuestId, "");
  assert.equal(
    completeQuestObjective(quest, MAIN_QUEST[0].objectives[0].id)
      .campaignCompleted,
    true,
  );
});

test("campaign completion bonus and completed-save restore remain idempotent", () => {
  let quest = createInitialState().quest;
  for (const definition of MAIN_QUEST.slice(0, -1)) {
    for (const objective of definition.objectives) {
      quest = completeQuestObjective(quest, objective.id).quest;
    }
  }

  const simulation = new GameSimulation();
  simulation.begin();
  simulation.state.quest = quest;
  simulation.enterInterior("blackthorn-plague-vault");
  simulation.state.player = { x: 0, y: 1.1, z: 0 };
  simulation.state.playerYaw = 0;
  simulation.state.score = 50;
  const boss = simulation.state.enemies.find(
    (enemy) => enemy.role === "hollow-prior",
  );
  assert.ok(boss);
  for (const enemy of simulation.state.enemies) {
    enemy.active = enemy === boss;
  }
  boss.position = { x: 0, y: 1.1, z: -2.5 };
  boss.health = 1;
  boss.stagger = 99;

  simulation.setAttackLineOfSight(() => true);
  assert.equal(simulation.requestAttack(false), true);
  for (let frame = 0; frame < 4; frame += 1) simulation.update(0.05);
  const completedScore = simulation.state.score;
  const finale = MAIN_QUEST.at(-1);
  assert.ok(finale);
  assert.equal(completedScore, 50 + 2500 + finale.reward + 3000);
  assert.equal(
    simulation.state.quest.rewardedKeys.filter(
      (key) => key === "campaign:complete",
    ).length,
    1,
  );

  for (let frame = 0; frame < 8; frame += 1) simulation.update(0.05);
  boss.active = true;
  boss.health = 1;
  assert.equal(simulation.requestAttack(false), true);
  for (let frame = 0; frame < 4; frame += 1) simulation.update(0.05);
  assert.equal(
    simulation.state.score,
    completedScore,
    "replaying the finale must not regrant boss, quest or campaign rewards",
  );

  const completedSave: SavedGameV2 = {
    version: 2,
    savedAt: 1234,
    region: simulation.state.region,
    player: { ...simulation.state.player },
    playerYaw: simulation.state.playerYaw,
    checkpoint: structuredClone(simulation.state.checkpoint),
    quest: {
      ...structuredClone(simulation.state.quest),
      rewardedKeys: simulation.state.quest.rewardedKeys.filter(
        (key) => key !== "campaign:complete",
      ),
    },
    discoveries: [...simulation.state.discoveries],
    vehicles: structuredClone(simulation.state.vehicles),
    health: simulation.state.health,
    score: completedScore,
    elapsed: simulation.state.elapsed,
    preferences: {
      preset: "high",
      masterVolume: 0.8,
      mouseSensitivity: 1,
    },
  };
  const restored = new GameSimulation();
  restored.restore(completedSave);
  assert.equal(restored.state.phase, "results");
  assert.equal(restored.state.score, completedScore);
  assert.equal(restored.state.enemies.length, 0);
  assert.equal(
    restored.state.quest.rewardedKeys.filter(
      (key) => key === "campaign:complete",
    ).length,
    1,
  );
  assert.match(restored.state.objective, /coast endures/i);
  assert.match(restored.state.prompt, /campaign complete/i);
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
  streamer.update(
    "saint-varra-ossuary",
    { x: 0, y: 0, z: 0 },
    1,
  );
  const returned = streamer.update(
    "gloam-coast",
    { x: 97, y: 0, z: 0 },
    2,
  );
  assert.equal(
    returned.preload.length,
    0,
    "cached overworld cells must be reactivated rather than recreated",
  );
  assert.deepEqual(new Set(returned.active), new Set(second.active));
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

test("streaming survives repeated overworld and interior round trips", () => {
  const streamer = new WorldStreamer();
  const origin = { x: 0, y: 0, z: 0 };
  const distant = { x: 960, y: 0, z: -672 };
  const originCells = streamer.update("gloam-coast", origin, 1).active;
  const distantCells = streamer.update("gloam-coast", distant, 1).active;

  assert.equal(originCells.length, 9);
  assert.equal(distantCells.length, 9);
  assert.equal(new Set(distantCells).size, distantCells.length);

  for (const dungeon of DUNGEONS) {
    const interior = streamer.update(
      dungeon.region,
      { x: 0, y: 0, z: 0 },
      1,
    );
    assert.equal(interior.active.length, 1);
    assert.equal(interior.unload.length, 9);

    const returned = streamer.update("gloam-coast", distant, 1);
    assert.equal(returned.preload.length, 0);
    assert.deepEqual(new Set(returned.active), new Set(distantCells));
  }

  const returnedHome = streamer.update("gloam-coast", origin, 1);
  assert.equal(returnedHome.preload.length, 0);
  assert.deepEqual(new Set(returnedHome.active), new Set(originCells));
  streamer.dispose();
  assert.deepEqual(streamer.activeCells, []);
});

test("streaming preloads a retained outer ring without expanding active cells", () => {
  const streamer = new WorldStreamer();
  const origin = { x: 0, y: 0, z: 0 };
  const visible = selectActiveCells("gloam-coast", origin, 1);
  const retained = selectActiveCells("gloam-coast", origin, 2);
  streamer.update("gloam-coast", origin, 1);
  streamer.preload(retained);

  assert.deepEqual(new Set(streamer.activeCells), new Set(visible));
  for (const id of retained) assert.ok(streamer.getManifest(id));

  const neighboringPosition = { x: 97, y: 0, z: 0 };
  const neighboring = streamer.decide(
    "gloam-coast",
    neighboringPosition,
    1,
  );
  assert.deepEqual(
    new Set(neighboring.active),
    new Set(selectActiveCells("gloam-coast", neighboringPosition, 1)),
  );
  assert.equal(
    neighboring.preload.length,
    0,
    "the next visible cell ring should already exist in the retained preload",
  );
});

test("streaming signatures change only when region, cell or radius changes", () => {
  const origin = { x: 0, y: 0, z: 0 };
  const signature = streamingSignature("gloam-coast", origin, 2);
  assert.equal(
    streamingSignature("gloam-coast", { x: 35, y: 20, z: 40 }, 2),
    signature,
    "movement inside one cell must not trigger an active-cell rebuild",
  );
  assert.notEqual(
    streamingSignature("gloam-coast", { x: 97, y: 0, z: 0 }, 2),
    signature,
  );
  assert.notEqual(streamingSignature("gloam-coast", origin, 1), signature);
  assert.equal(
    streamingSignature("drowned-abbey", { x: 900, y: 0, z: 900 }, 1),
    "drowned-abbey:1",
    "interior movement must retain one streaming signature",
  );
});

test("adaptive and performance profiles start with bounded rendering cost", () => {
  const adaptive = createQualitySettings("auto");
  const performance = createQualitySettings("performance");
  assert.equal(streamingRadiusForPreset("auto"), 1);
  assert.equal(streamingRadiusForPreset("performance"), 1);
  assert.equal(streamingRadiusForPreset("high"), 2);
  assert.equal(adaptive.shadowSize, 0);
  assert.ok(adaptive.renderScale < 1);
  assert.equal(performance.shadowSize, 0);
  assert.equal(performance.features.bloom, false);
  assert.equal(performance.features.particles, false);
  assert.ok(performance.renderScale < adaptive.renderScale);
  assert.equal(shadowUpdateIntervalForPreset("ultra"), 0.125);
  assert.equal(shadowUpdateIntervalForPreset("high"), 0.2);
  assert.equal(shadowUpdateIntervalForPreset("performance"), Infinity);
  assert.equal(shadowCasterCellRadiusForPreset("ultra"), 1.5);
  assert.equal(shadowCasterCellRadiusForPreset("high"), 0.75);
  assert.equal(shadowCasterCellRadiusForPreset("auto"), 0);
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

test("SavedGameV3 validates round trips and rejects malformed or unknown state", () => {
  const state = createInitialState();
  const save: SavedGameV3 = {
    version: SAVE_VERSION,
    savedAt: Date.now(),
    region: state.region,
    player: state.player,
    playerYaw: state.playerYaw,
    checkpoint: state.checkpoint,
    quest: state.quest,
    progression: state.progression,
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
  const legacy: SavedGameV2 = {
    version: 2,
    savedAt: save.savedAt,
    region: save.region,
    player: save.player,
    playerYaw: save.playerYaw,
    checkpoint: save.checkpoint,
    quest: save.quest,
    discoveries: save.discoveries,
    vehicles: save.vehicles,
    health: save.health,
    score: save.score,
    elapsed: save.elapsed,
    preferences: save.preferences,
  };
  const migrated = migrateSavedGameV2(legacy);
  assert.equal(migrated.version, 3);
  assert.deepEqual(migrated.progression, createInitialProgression());
  assert.deepEqual(parseSave(legacy), migrated);
  assert.equal(parseSave("{no"), null);
  assert.equal(parseSave({ ...save, region: "neon" }), null);
  assert.equal(parseSave({ ...save, health: Number.NaN }), null);
  assert.equal(
    parseSave({ ...save, player: { x: 4900, y: 4, z: 4900 } }),
    null,
  );
  assert.equal(parseSave({ ...save, discoveries: new Array(1000).fill("x") }), null);
  assert.equal(parseSave({ ...save, vehicles: undefined }), null);
  assert.equal(
    parseSave({
      ...save,
      progression: {
        ...save.progression,
        currency: -1,
      },
    }),
    null,
  );
  assert.equal(
    parseSave({
      ...save,
      progression: {
        ...save.progression,
        missions: {
          ...save.progression.missions,
          "lantern-bellcross-tracks": {
            ...save.progression.missions["lantern-bellcross-tracks"],
            completedObjectives: ["inspect-bellcross-tracks"],
          },
        },
      },
    }),
    null,
  );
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
      vehicles: save.vehicles.slice(0, 2),
    }),
    null,
  );
  assert.equal(
    parseSave({
      ...save,
      vehicles: save.vehicles.map((vehicle, index) =>
        index === 0 ? { ...vehicle, id: save.vehicles[1].id } : vehicle,
      ),
    }),
    null,
  );
  assert.equal(
    parseSave({
      ...save,
      vehicles: save.vehicles.map((vehicle, index) =>
        index === 0 ? { ...vehicle, mode: "boat" as const } : vehicle,
      ),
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

test("save storage failures are contained and successful writes stay validated", () => {
  const state = createInitialState();
  const save: SavedGameV3 = {
    version: SAVE_VERSION,
    savedAt: 1234,
    region: state.region,
    player: state.player,
    playerYaw: state.playerYaw,
    checkpoint: state.checkpoint,
    quest: state.quest,
    progression: state.progression,
    discoveries: [],
    vehicles: state.vehicles,
    health: state.health,
    score: state.score,
    elapsed: state.elapsed,
    preferences: {
      preset: "auto",
      masterVolume: 0.8,
      mouseSensitivity: 1,
    },
  };

  assert.equal(
    loadSavedGame({
      getItem() {
        throw new Error("storage unavailable");
      },
    }),
    null,
  );

  let storedKey = "";
  let storedValue = "";
  assert.equal(
    saveGame(
      {
        setItem(key, value) {
          storedKey = key;
          storedValue = value;
        },
      },
      save,
    ),
    true,
  );
  assert.equal(storedKey, SAVE_KEY);
  assert.deepEqual(parseSave(storedValue), save);

  assert.equal(
    saveGame(
      {
        setItem() {
          throw new Error("quota exceeded");
        },
      },
      save,
    ),
    false,
  );
  assert.equal(
    saveGame(
      {
        setItem() {
          assert.fail("invalid state must not reach storage");
        },
      },
      { ...save, playerYaw: Number.NaN },
    ),
    false,
  );

  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  try {
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: undefined,
    });
    assert.equal(getBrowserStorage(), null);

    const hostileWindow = {};
    Object.defineProperty(hostileWindow, "localStorage", {
      get() {
        throw new Error("storage access denied");
      },
    });
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: hostileWindow,
    });
    assert.equal(getBrowserStorage(), null);
  } finally {
    if (originalWindow) {
      Object.defineProperty(globalThis, "window", originalWindow);
    } else {
      Reflect.deleteProperty(globalThis, "window");
    }
  }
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

test("sword strikes resolve on their animation beat and respect the facing arc", () => {
  const simulation = new GameSimulation();
  simulation.begin();
  simulation.enterInterior("saint-varra-ossuary");
  simulation.state.player = { x: 0, y: 1.1, z: 0 };
  simulation.state.playerYaw = 0;

  const [front, flank] = simulation.state.enemies;
  assert.ok(front);
  assert.ok(flank);
  front.position = { x: 0, y: 1.1, z: -3 };
  flank.position = { x: 3, y: 1.1, z: 0 };
  front.health = 100;
  flank.health = 100;
  front.stagger = 99;
  flank.stagger = 99;

  assert.equal(simulation.requestAttack(false), true);
  for (let frame = 0; frame < 3; frame += 1) simulation.update(0.05);
  assert.equal(front.health, 100, "light damage must wait for the 0.19s hit beat");
  assert.equal(flank.health, 100);

  simulation.update(0.05);
  assert.equal(front.health, 66);
  assert.equal(flank.health, 100, "a 90-degree flank target must miss");
  assert.match(simulation.state.prompt, /found its mark/i);
  assert.equal(
    simulation.requestAttack(false),
    false,
    "the attack cooldown must reject immediate repeat strikes",
  );
});

test("sword strikes require an unobstructed line of sight", () => {
  const simulation = new GameSimulation();
  simulation.begin();
  simulation.enterInterior("saint-varra-ossuary");
  simulation.state.player = { x: 0, y: 1.1, z: 0 };
  simulation.state.playerYaw = 0;

  const [target, ...bystanders] = simulation.state.enemies;
  assert.ok(target);
  target.position = { x: 0, y: 1.1, z: -2.5 };
  target.health = 100;
  target.stagger = 99;
  for (const bystander of bystanders) bystander.active = false;

  let lineOfSightChecks = 0;
  simulation.setAttackLineOfSight((origin, destination) => {
    lineOfSightChecks += 1;
    assert.deepEqual(origin, simulation.state.player);
    assert.deepEqual(destination, target.position);
    return false;
  });
  assert.equal(simulation.requestAttack(false), true);
  for (let frame = 0; frame < 4; frame += 1) simulation.update(0.05);
  assert.equal(lineOfSightChecks, 1);
  assert.equal(target.health, 100, "a wall must block an otherwise valid strike");
  assert.match(simulation.state.prompt, /empty air/i);

  for (let frame = 0; frame < 8; frame += 1) simulation.update(0.05);
  simulation.setAttackLineOfSight(() => true);
  assert.equal(simulation.requestAttack(false), true);
  for (let frame = 0; frame < 4; frame += 1) simulation.update(0.05);
  assert.equal(target.health, 66, "the same strike must connect once unobstructed");
});

test("enemy pursuit applies collision-resolved movement and cannot cross a blocked path", () => {
  const simulation = new GameSimulation();
  simulation.begin();
  simulation.enterInterior("saint-varra-ossuary");
  simulation.state.player = { x: 0, y: 1.1, z: 0 };
  const pursuer = simulation.state.enemies.find(
    (enemy) => enemy.role === "plague-pursuer",
  );
  assert.ok(pursuer);
  for (const enemy of simulation.state.enemies) {
    enemy.active = enemy === pursuer;
  }
  pursuer.position = { x: 0, y: 1.1, z: -10 };
  pursuer.stagger = 0;
  const blockedPosition = { ...pursuer.position };
  let resolverCalls = 0;

  simulation.setEnemyMovementResolver((region, position, desired) => {
    resolverCalls += 1;
    assert.equal(region, "saint-varra-ossuary");
    assert.deepEqual(position, blockedPosition);
    assert.ok(desired.z > 0);
    return {
      movement: { x: 0, y: 0, z: 0 },
      grounded: true,
      hitWall: true,
    };
  });
  simulation.update(0.05);
  assert.equal(resolverCalls, 1);
  assert.deepEqual(pursuer.position, blockedPosition);

  simulation.setEnemyMovementResolver(null);
  simulation.update(0.05);
  assert.ok(
    pursuer.position.z > blockedPosition.z,
    "the default headless path must preserve direct pursuit",
  );
});

test("enemy melee requires hostile line of sight before damage or cooldown", () => {
  const simulation = new GameSimulation();
  simulation.begin();
  simulation.enterInterior("saint-varra-ossuary");
  simulation.state.player = { x: 0, y: 1.1, z: 0 };
  simulation.state.health = 100;
  const attacker = simulation.state.enemies.find(
    (enemy) => enemy.role === "cultist-skirmisher",
  );
  assert.ok(attacker);
  for (const enemy of simulation.state.enemies) {
    enemy.active = enemy === attacker;
  }
  attacker.position = { x: 0, y: 1.1, z: -2 };
  attacker.stagger = 0;
  attacker.attackCooldown = 0;
  let lineOfSightChecks = 0;

  simulation.setAttackLineOfSight((origin, target) => {
    lineOfSightChecks += 1;
    assert.deepEqual(origin, attacker.position);
    assert.deepEqual(target, simulation.state.player);
    return false;
  });
  simulation.update(0.05);
  assert.equal(lineOfSightChecks, 1);
  assert.equal(simulation.state.health, 100);
  assert.equal(
    attacker.attackCooldown,
    0,
    "a blocked swing must not consume the enemy attack cooldown",
  );

  simulation.setAttackLineOfSight(() => true);
  simulation.update(0.05);
  assert.equal(simulation.state.health, 89);
  assert.ok(attacker.attackCooldown > 1.4);
});

test("heavy attacks use the longer windup, reach and armored damage reduction", () => {
  const simulation = new GameSimulation();
  simulation.begin();
  simulation.enterInterior("drowned-abbey");
  simulation.state.player = { x: 0, y: 1.1, z: 0 };
  simulation.state.playerYaw = 0;

  const armored = simulation.state.enemies.find(
    (enemy) => enemy.role === "armored-warden",
  );
  assert.ok(armored);
  armored.position = { x: 0, y: 1.1, z: -3.8 };
  armored.health = 100;
  armored.stagger = 99;

  assert.equal(simulation.requestAttack(true), true);
  for (let frame = 0; frame < 6; frame += 1) simulation.update(0.05);
  assert.equal(armored.health, 100, "heavy damage must wait for the 0.31s hit beat");
  simulation.update(0.05);
  assert.ok(Math.abs(armored.health - 61.12) < 1e-9);
  assert.ok(armored.stagger >= 0.64 && armored.stagger <= 0.7);
});

test("mount, dismount and mounted attack transitions clear stale movement", () => {
  const simulation = new GameSimulation();
  simulation.begin();
  const horse = simulation.state.vehicles.find(
    (vehicle) => vehicle.mode === "horse",
  );
  assert.ok(horse);

  simulation.state.player = { ...horse.position };
  simulation.state.playerVelocity = { x: 7, y: -2, z: 4 };
  simulation.toggleVehicle();
  assert.equal(simulation.state.travelMode, "horse");
  assert.equal(horse.mounted, true);
  assert.deepEqual(simulation.state.playerVelocity, { x: 0, y: 0, z: 0 });
  assert.equal(
    simulation.state.vehicles.filter((vehicle) => vehicle.mounted).length,
    1,
  );

  simulation.moveVehicle(0, -1, false, 1 / 60);
  assert.ok(Math.hypot(horse.velocity.x, horse.velocity.z) > 0);
  simulation.toggleVehicle();
  assert.equal(simulation.state.travelMode, "foot");
  assert.equal(horse.mounted, false);
  assert.deepEqual(simulation.state.playerVelocity, { x: 0, y: 0, z: 0 });

  simulation.state.player = { ...horse.position };
  simulation.toggleVehicle();
  assert.equal(simulation.state.travelMode, "horse");
  const staminaBeforeAttack = simulation.state.stamina;
  assert.equal(simulation.requestAttack(false), true);
  assert.equal(simulation.state.travelMode, "foot");
  assert.equal(
    simulation.state.vehicles.some((vehicle) => vehicle.mounted),
    false,
  );
  assert.equal(simulation.state.stamina, staminaBeforeAttack - 13);
  assert.deepEqual(simulation.state.playerVelocity, { x: 0, y: 0, z: 0 });
});

test("horse acceleration, turning and coasting remain smooth and finite", () => {
  const simulation = new GameSimulation();
  simulation.begin();
  const horse = simulation.state.vehicles.find(
    (vehicle) => vehicle.mode === "horse",
  );
  assert.ok(horse);
  simulation.state.player = { ...horse.position };
  simulation.toggleVehicle();

  const resolveMovement = (
    _position: { x: number; y: number; z: number },
    desired: { x: number; y: number; z: number },
  ) => ({ movement: desired, grounded: true, hitWall: false });
  const initialYaw = horse.yaw;
  const targetYaw = yawFromHeading(0, -1);
  const initialTurn = Math.abs(targetYaw - initialYaw);

  simulation.moveVehicle(0, -1, false, 1 / 60, resolveMovement);
  const firstSpeed = Math.hypot(horse.velocity.x, horse.velocity.z);
  const firstTurn = Math.abs(targetYaw - horse.yaw);
  assert.ok(firstSpeed > 0 && firstSpeed < 9);
  assert.ok(firstTurn < initialTurn && firstTurn > 0);

  simulation.moveVehicle(0, -1, false, 1 / 60, resolveMovement);
  const secondSpeed = Math.hypot(horse.velocity.x, horse.velocity.z);
  assert.ok(secondSpeed > firstSpeed && secondSpeed < 9);

  for (let frame = 0; frame < 180; frame += 1) {
    simulation.moveVehicle(0, -1, false, 1 / 60, resolveMovement);
  }
  const canterSpeed = Math.hypot(horse.velocity.x, horse.velocity.z);
  assert.ok(canterSpeed > 8.5 && canterSpeed <= 9.01);

  simulation.moveVehicle(0, -1, true, 1 / 60, resolveMovement);
  const firstGallopSpeed = Math.hypot(horse.velocity.x, horse.velocity.z);
  assert.ok(firstGallopSpeed > canterSpeed && firstGallopSpeed < 17);

  simulation.moveVehicle(0, 0, false, 1 / 60, resolveMovement);
  const coastSpeed = Math.hypot(horse.velocity.x, horse.velocity.z);
  assert.ok(coastSpeed > 0 && coastSpeed < firstGallopSpeed);
  assert.ok(
    [
      horse.position.x,
      horse.position.y,
      horse.position.z,
      horse.yaw,
      horse.velocity.x,
      horse.velocity.z,
    ].every(Number.isFinite),
  );
});

test("mounted traversal applies negative terrain resolution while descending", () => {
  const simulation = new GameSimulation();
  simulation.begin();
  const horse = simulation.state.vehicles.find(
    (vehicle) => vehicle.mode === "horse",
  );
  assert.ok(horse);
  simulation.state.player = { ...horse.position };
  simulation.toggleVehicle();
  const startingHeight = horse.position.y;

  simulation.moveVehicle(0, -1, false, 1 / 60, (_position, desired) => ({
    movement: { ...desired, y: -0.75 },
    grounded: true,
    hitWall: false,
  }));

  assert.equal(horse.position.y, startingHeight - 0.75);
  assert.equal(simulation.state.player.y, horse.position.y);
  assert.equal(horse.grounded, true);
});

test("vehicle simulation repairs a missing mounted actor without split state", () => {
  const simulation = new GameSimulation();
  simulation.begin();
  simulation.state.travelMode = "horse";
  for (const vehicle of simulation.state.vehicles) vehicle.mounted = false;
  simulation.moveVehicle(0, -1, false, 1 / 60);
  assert.equal(simulation.state.travelMode, "foot");
  assert.equal(
    simulation.state.vehicles.some((vehicle) => vehicle.mounted),
    false,
  );
});

test("death recovery clears mounted and combat transient state", () => {
  const simulation = new GameSimulation();
  simulation.begin();
  const horse = simulation.state.vehicles.find(
    (vehicle) => vehicle.mode === "horse",
  );
  assert.ok(horse);
  simulation.state.player = { ...horse.position };
  simulation.toggleVehicle();
  simulation.state.health = 1;
  simulation.state.score = 500;
  simulation.state.enemies = [
    {
      id: "fatal-checkpoint-strike",
      role: "cultist-skirmisher",
      region: "gloam-coast",
      position: { ...simulation.state.player },
      yaw: 0,
      health: 10,
      maxHealth: 10,
      active: true,
      stagger: 0,
      attackCooldown: 0,
    },
  ];

  simulation.update(0.05);
  assert.equal(simulation.state.health, 100);
  assert.equal(simulation.state.score, 250);
  assert.equal(simulation.state.region, simulation.state.checkpoint.region);
  assert.deepEqual(simulation.state.player, simulation.state.checkpoint.position);
  assert.deepEqual(simulation.state.playerVelocity, { x: 0, y: 0, z: 0 });
  assert.equal(simulation.state.travelMode, "foot");
  assert.equal(
    simulation.state.vehicles.some((vehicle) => vehicle.mounted),
    false,
  );
  assert.equal(simulation.requestAttack(false), true);
});

test("foot motor acceleration and deceleration stay finite without speed snaps", () => {
  const motor = new CharacterMotor(
    { x: 0, y: 1.05, z: 0 },
    (_position, desired) => ({
      movement: { ...desired, y: 0 },
      grounded: true,
      hitWall: false,
    }),
  );

  let result = motor.step(
    { headingX: 0, headingZ: -1, sprint: false, jump: false, dodge: false },
    1 / 60,
  );
  const firstSpeed = Math.hypot(result.velocity.x, result.velocity.z);
  assert.ok(firstSpeed > 0 && firstSpeed < 5.6);

  for (let frame = 0; frame < 120; frame += 1) {
    result = motor.step(
      { headingX: 0, headingZ: -1, sprint: false, jump: false, dodge: false },
      1 / 60,
    );
  }
  const runningSpeed = Math.hypot(result.velocity.x, result.velocity.z);
  assert.ok(runningSpeed > 5.5 && runningSpeed <= 5.61);

  result = motor.step(
    { headingX: 0, headingZ: 0, sprint: false, jump: false, dodge: false },
    1 / 60,
  );
  const coastSpeed = Math.hypot(result.velocity.x, result.velocity.z);
  assert.ok(coastSpeed > 0 && coastSpeed < runningSpeed);
  assert.ok(
    [
      result.position.x,
      result.position.y,
      result.position.z,
      result.velocity.x,
      result.velocity.y,
      result.velocity.z,
    ].every(Number.isFinite),
  );
});

test("player turning interpolates toward headings without snapping or wrapping", () => {
  const simulation = new GameSimulation();
  simulation.begin();
  simulation.state.playerYaw = 0;
  const target = Math.PI / 2;
  simulation.rotatePlayer(target, 1 / 60);
  assert.ok(simulation.state.playerYaw > 0);
  assert.ok(simulation.state.playerYaw < target);

  for (let frame = 0; frame < 120; frame += 1) {
    simulation.rotatePlayer(target, 1 / 60);
  }
  assert.ok(Math.abs(simulation.state.playerYaw - target) < 1e-6);

  const settled = simulation.state.playerYaw;
  simulation.rotatePlayer(Number.NaN, 1 / 60);
  assert.equal(simulation.state.playerYaw, settled);

  simulation.state.playerYaw = Math.PI - 0.05;
  simulation.rotatePlayer(-Math.PI + 0.05, 1 / 60);
  assert.ok(
    Math.abs(simulation.state.playerYaw - (Math.PI - 0.05)) < 0.05,
    "turning across the wrap boundary must take the short path",
  );
});

test("road network reaches every settlement with bounded terrain height steps", () => {
  for (const settlement of SETTLEMENTS) {
    const nearestRoadPoint = Math.min(
      ...ROADS.flatMap((road) =>
        road.points.map((point) =>
          Math.hypot(
            point.x - settlement.position.x,
            point.z - settlement.position.z,
          ),
        ),
      ),
    );
    assert.ok(
      nearestRoadPoint <= settlement.radius,
      `${settlement.name} is disconnected from authored roads`,
    );
  }

  let maximumHeightStep = 0;
  for (const road of ROADS) {
    for (let index = 1; index < road.points.length; index += 1) {
      const start = road.points[index - 1];
      const end = road.points[index];
      const distance = Math.hypot(end.x - start.x, end.z - start.z);
      const steps = Math.max(1, Math.ceil(distance / 2));
      let previousHeight = gloamTerrainHeight(start.x, start.z);
      for (let step = 1; step <= steps; step += 1) {
        const ratio = step / steps;
        const height = gloamTerrainHeight(
          start.x + (end.x - start.x) * ratio,
          start.z + (end.z - start.z) * ratio,
        );
        assert.equal(Number.isFinite(height), true);
        maximumHeightStep = Math.max(
          maximumHeightStep,
          Math.abs(height - previousHeight),
        );
        previousHeight = height;
      }
    }
  }
  assert.ok(
    maximumHeightStep < 1.6,
    `road terrain jumped ${maximumHeightStep.toFixed(3)}m within 2m`,
  );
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
  assert.ok(knight.getObjectByName("front-tabard"));
  assert.ok(knight.getObjectByName("cape-sigil"));
  assert.match(prior.name, /hollow-prior/);
  assert.ok(guard.getObjectByName("npc-resident"));
  assert.match(horse.name, /horse/);
  assert.equal(horse.userData.scaleMeters.heightMeters, 1.62);
  assert.equal(horse.userData.scaleMeters.lengthMeters, 2.45);
  assert.ok(horse.getObjectByName("animal-lower-joint-0"));
  const rat = buildAnimal("rat");
  assert.equal(rat.userData.scaleMeters.heightMeters, 0.2);
  assert.ok(rat.scale.x < 0.5);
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
  const initialRenderScale = settings.renderScale;
  for (let frame = 0; frame < 60; frame += 1) {
    settings = controller.update(settings, 24, 3 + frame / 60);
  }
  assert.ok(settings.renderScale < initialRenderScale);
  assert.equal(settings.shadowSize, 0);
  assert.ok(settings.particleBudget <= 240);

  const recoveryController = new AdaptiveQualityController();
  let recovered = createQualitySettings("auto");
  const recoveryStart = recovered.renderScale;
  for (let sample = 0; sample < 12; sample += 1) {
    recovered = recoveryController.update(
      recovered,
      10,
      10 + sample * 0.5,
    );
  }
  assert.ok(recovered.renderScale > recoveryStart);

  const input = new InputController();
  input.press("attack");
  input.press("forward");
  input.reset();
  assert.equal(input.consume("attack"), false);
  assert.equal(input.isHeld("forward"), false);
});

test("adaptive quality respects automatic floors, ceilings and manual presets", () => {
  const controller = new AdaptiveQualityController();
  let automatic = createQualitySettings("auto");
  for (let sample = 0; sample < 72; sample += 1) {
    automatic = controller.update(automatic, 28, 3 + sample * 0.5);
  }
  assert.equal(automatic.renderScale, 0.65);
  assert.equal(automatic.shadowSize, 0);
  assert.equal(automatic.particleBudget, 120);
  assert.equal(automatic.features.bloom, false);
  assert.equal(automatic.features.reflections, false);

  for (let sample = 0; sample < 144; sample += 1) {
    automatic = controller.update(automatic, 10, 50 + sample * 0.5);
  }
  assert.equal(automatic.renderScale, 1);
  assert.equal(automatic.shadowSize, 768);
  assert.equal(automatic.particleBudget, 360);

  const manualController = new AdaptiveQualityController();
  const high = createQualitySettings("high");
  let unchanged = high;
  for (let sample = 0; sample < 120; sample += 1) {
    unchanged = manualController.update(unchanged, 40, 10 + sample);
  }
  assert.equal(unchanged, high);
});

test("critical keyboard mappings preserve held and edge-trigger semantics", () => {
  const target = new EventTarget();
  const input = new InputController();
  input.attach(target as unknown as Window);

  const dispatchKey = (
    type: "keydown" | "keyup",
    code: string,
    repeat = false,
  ) => {
    const event = new Event(type, { cancelable: true });
    Object.defineProperties(event, {
      code: { value: code },
      repeat: { value: repeat },
    });
    target.dispatchEvent(event);
    return event;
  };

  const heldMappings = [
    ["KeyW", "forward"],
    ["ArrowUp", "forward"],
    ["KeyS", "backward"],
    ["ArrowDown", "backward"],
    ["KeyA", "left"],
    ["ArrowLeft", "left"],
    ["KeyD", "right"],
    ["ArrowRight", "right"],
    ["ShiftLeft", "sprint"],
    ["ShiftRight", "sprint"],
    ["KeyQ", "block"],
  ] as const;
  for (const [code, action] of heldMappings) {
    const down = dispatchKey("keydown", code);
    assert.equal(input.isHeld(action), true, `${code} should hold ${action}`);
    assert.equal(input.consume(action), true);
    if (code.startsWith("Arrow")) assert.equal(down.defaultPrevented, true);
    dispatchKey("keyup", code);
    assert.equal(input.isHeld(action), false);
  }

  const edgeMappings = [
    ["Space", "jump"],
    ["ControlLeft", "dodge"],
    ["ControlRight", "dodge"],
    ["KeyJ", "attack"],
    ["KeyK", "heavyAttack"],
    ["KeyE", "interact"],
    ["KeyF", "vehicle"],
    ["KeyP", "photo"],
    ["Escape", "pause"],
  ] as const;
  for (const [code, action] of edgeMappings) {
    const down = dispatchKey("keydown", code);
    assert.equal(input.consume(action), true, `${code} should press ${action}`);
    assert.equal(input.consume(action), false, `${action} should be consumed`);
    dispatchKey("keydown", code, true);
    assert.equal(input.consume(action), false, `${action} must ignore repeats`);
    if (code === "Space") assert.equal(down.defaultPrevented, true);
    dispatchKey("keyup", code);
  }

  dispatchKey("keydown", "KeyR");
  assert.equal(
    input.consume("reset"),
    false,
    "a bare R press must not erase campaign progress",
  );

  Object.defineProperty(target, "tagName", {
    value: "BUTTON",
    configurable: true,
  });
  const buttonSpace = dispatchKey("keydown", "Space");
  assert.equal(buttonSpace.defaultPrevented, false);
  assert.equal(
    input.consume("jump"),
    false,
    "focused menu controls must not feed gameplay input",
  );
  Reflect.deleteProperty(target, "tagName");

  dispatchKey("keydown", "KeyW");
  dispatchKey("keydown", "KeyJ");
  target.dispatchEvent(new Event("blur"));
  assert.equal(input.isHeld("forward"), false);
  assert.equal(input.consume("attack"), false);

  input.detach();
  dispatchKey("keydown", "KeyW");
  assert.equal(input.isHeld("forward"), false);
});
