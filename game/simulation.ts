import { forwardFromYaw, yawFromHeading } from "./character-motor";
import type {
  ActorState,
  ActorScheduleActivity,
  ActorScheduleProfile,
  AnimalState,
  CharacterStepResult,
  ContextualFocus,
  EnemyRole,
  EnemyState,
  GamePhase,
  GameState,
  QuestState,
  RegionId,
  SavedGameV2,
  SavedGameV3,
  PlayerProgression,
  TravelMode,
  Vec3State,
  VehicleState,
} from "./types";
import {
  ANIMAL_SPAWNS,
  createDefaultProgression,
  DISCOVERIES,
  DUNGEONS,
  GUILD_MISSIONS,
  MAIN_QUEST,
  NAMED_NPCS,
  ROADS,
  SETTLEMENTS,
  VENDORS,
  WORLD_BOUNDS,
} from "./world-data";

const START = { x: 0, y: 6.2, z: 335 };
const INTERIOR_STARTS: Record<Exclude<RegionId, "gloam-coast">, Vec3State> = {
  "saint-varra-ossuary": { x: 0, y: 1.1, z: 8 },
  "drowned-abbey": { x: 0, y: 1.1, z: 8 },
  "blackthorn-plague-vault": { x: 0, y: 1.1, z: 8 },
};
const RETURN_POSITIONS: Record<Exclude<RegionId, "gloam-coast">, Vec3State> = {
  "saint-varra-ossuary": { x: 105, y: 4, z: 78 },
  "drowned-abbey": { x: -735, y: 2, z: -416 },
  "blackthorn-plague-vault": { x: 720, y: 16, z: -555 },
};

const ACTOR_HOMES = new Map(
  NAMED_NPCS.map((actor) => [
    actor.id,
    {
      x: actor.position.x,
      z: actor.position.z,
      phase: [...actor.id].reduce((sum, character) => sum + character.charCodeAt(0), 0) * 0.173,
      roamingRadius: actor.roamingRadius ?? 13,
      scheduleProfile: actor.scheduleProfile ?? "civic",
    },
  ]),
);

export interface TravelTransitionContext {
  nearHorse: boolean;
  nearBoat: boolean;
  coastalWater: boolean;
  region: RegionId;
}

export function transitionTravelMode(
  current: TravelMode,
  requested: TravelMode,
  context: TravelTransitionContext,
): TravelMode {
  if (context.region !== "gloam-coast") return "foot";
  if (requested === "foot") return "foot";
  if (current === requested) return "foot";
  if (requested === "horse" && context.nearHorse) return "horse";
  if (requested === "boat" && context.nearBoat && context.coastalWater) {
    return "boat";
  }
  return current;
}

export interface QuestCompletionResult {
  quest: QuestState;
  reward: number;
  stageCompleted: boolean;
  campaignCompleted: boolean;
}

export function completeQuestObjective(
  source: QuestState,
  objectiveId: string,
): QuestCompletionResult {
  const quest = structuredClone(source);
  const definition = MAIN_QUEST[quest.stageIndex];
  if (!definition) {
    return { quest, reward: 0, stageCompleted: false, campaignCompleted: true };
  }
  const objective = definition.objectives.find((entry) => entry.id === objectiveId);
  if (!objective || quest.completedObjectives.includes(objectiveId)) {
    return {
      quest,
      reward: 0,
      stageCompleted: false,
      campaignCompleted: quest.completedQuests.length === MAIN_QUEST.length,
    };
  }
  quest.completedObjectives.push(objectiveId);
  const stageCompleted = definition.objectives.every((entry) =>
    quest.completedObjectives.includes(entry.id),
  );
  let reward = 0;
  if (stageCompleted) {
    if (!quest.completedQuests.includes(definition.id)) {
      quest.completedQuests.push(definition.id);
    }
    const rewardKey = `quest:${definition.id}`;
    if (!quest.rewardedKeys.includes(rewardKey)) {
      quest.rewardedKeys.push(rewardKey);
      reward = definition.reward;
    }
    quest.stageIndex = Math.min(MAIN_QUEST.length, quest.stageIndex + 1);
    quest.activeQuestId = MAIN_QUEST[quest.stageIndex]?.id ?? "";
  }
  return {
    quest,
    reward,
    stageCompleted,
    campaignCompleted: quest.completedQuests.length === MAIN_QUEST.length,
  };
}

function makeQuestState(): QuestState {
  return {
    activeQuestId: MAIN_QUEST[0].id,
    stageIndex: 0,
    completedObjectives: [],
    completedQuests: [],
    rewardedKeys: [],
  };
}

export function createInitialProgression(): PlayerProgression {
  return createDefaultProgression();
}

function addInventoryItem(
  inventory: PlayerProgression["inventory"],
  itemId: string,
  quantity: number,
) {
  const existing = inventory.find((entry) => entry.itemId === itemId);
  if (existing) existing.quantity += quantity;
  else inventory.push({ itemId, quantity });
}

function removeInventoryItem(
  inventory: PlayerProgression["inventory"],
  itemId: string,
  quantity: number,
) {
  const existing = inventory.find((entry) => entry.itemId === itemId);
  if (!existing || existing.quantity < quantity) return false;
  existing.quantity -= quantity;
  if (existing.quantity === 0) {
    inventory.splice(inventory.indexOf(existing), 1);
  }
  return true;
}

export interface MissionCompletionResult {
  progression: PlayerProgression;
  rewardCurrency: number;
  objectiveCompleted: boolean;
  missionCompleted: boolean;
}

export function completeMissionObjective(
  source: PlayerProgression,
  missionId: string,
  objectiveId: string,
): MissionCompletionResult {
  const progression = structuredClone(source);
  const definition = GUILD_MISSIONS.find((mission) => mission.id === missionId);
  const state = progression.missions[missionId];
  if (!definition || !state || state.status !== "active") {
    return {
      progression,
      rewardCurrency: 0,
      objectiveCompleted: false,
      missionCompleted: state?.status === "completed",
    };
  }
  const nextObjective = definition.objectives.find(
    (objective) => !state.completedObjectives.includes(objective.id),
  );
  if (!nextObjective || nextObjective.id !== objectiveId) {
    return {
      progression,
      rewardCurrency: 0,
      objectiveCompleted: false,
      missionCompleted: false,
    };
  }

  state.completedObjectives.push(objectiveId);
  if (objectiveId === "collect-salt-tally") {
    addInventoryItem(progression.inventory, "sealed-salt-tally", 1);
  }

  const missionCompleted = definition.objectives.every((objective) =>
    state.completedObjectives.includes(objective.id),
  );
  let rewardCurrency = 0;
  if (missionCompleted && !state.rewarded) {
    if (
      missionId === "salt-ledger-delivery" &&
      !removeInventoryItem(progression.inventory, "sealed-salt-tally", 1)
    ) {
      state.completedObjectives = state.completedObjectives.filter(
        (id) => id !== objectiveId,
      );
      return {
        progression,
        rewardCurrency: 0,
        objectiveCompleted: false,
        missionCompleted: false,
      };
    }
    state.status = "completed";
    state.rewarded = true;
    rewardCurrency = definition.reward.currency;
    progression.currency += rewardCurrency;
    const guild = progression.guilds[definition.guildId];
    guild.reputation += definition.reward.reputation;
    if (!guild.completedMissions.includes(missionId)) {
      guild.completedMissions.push(missionId);
    }
    for (const item of definition.reward.items) {
      addInventoryItem(progression.inventory, item.itemId, item.quantity);
    }
    for (const candidate of GUILD_MISSIONS) {
      const candidateState = progression.missions[candidate.id];
      if (
        candidateState?.status === "locked" &&
        candidate.prerequisites.every(
          (id) => progression.missions[id]?.status === "completed",
        )
      ) {
        candidateState.status = "active";
      }
    }
  }
  return {
    progression,
    rewardCurrency,
    objectiveCompleted: true,
    missionCompleted,
  };
}

function makeActors(): ActorState[] {
  return NAMED_NPCS.map((entry, index) => ({
    id: entry.id,
    name: entry.name,
    role: entry.role,
    position: { ...entry.position },
    yaw: (index * 2.399) % (Math.PI * 2),
    schedule: "work",
    navigationState: "idle",
    dialogueIndex: 0,
    persistenceKey: `actor:${entry.id}`,
    active: true,
  }));
}

function makeAnimals(): AnimalState[] {
  const states: AnimalState[] = [];
  for (const spawn of ANIMAL_SPAWNS) {
    for (let index = 0; index < spawn.count; index += 1) {
      const angle = (index / Math.max(1, spawn.count)) * Math.PI * 2;
      const radius = 5 + (index % 4) * 3.5;
      const position = {
        x: spawn.position.x + Math.cos(angle) * radius,
        y: spawn.position.y,
        z: spawn.position.z + Math.sin(angle) * radius,
      };
      states.push({
        id: `${spawn.id}-${index + 1}`,
        species: spawn.species,
        behavior: spawn.behavior,
        position,
        origin: { ...position },
        yaw: yawFromHeading(Math.cos(angle), Math.sin(angle)),
        phase: index * 1.71,
        active: true,
      });
    }
  }
  return states;
}

function makeVehicle(
  id: string,
  mode: "horse" | "boat",
  position: Vec3State,
  yaw: number,
): VehicleState {
  return {
    id,
    mode,
    position: { ...position },
    velocity: { x: 0, y: 0, z: 0 },
    yaw,
    mounted: false,
    owningRegion: "gloam-coast",
    grounded: true,
    sailPower: 0,
  };
}

export function createInitialState(): GameState {
  return {
    phase: "menu",
    region: "gloam-coast",
    currentLocation: "Vesperhold · Pilgrim Gate",
    player: { ...START },
    playerVelocity: { x: 0, y: 0, z: 0 },
    playerYaw: 0,
    grounded: true,
    health: 100,
    stamina: 100,
    score: 0,
    elapsed: 0,
    objective: MAIN_QUEST[0].objectives[0].label,
    prompt: "WASD move · E interact · follow the bell tower",
    contextPrompt: "",
    dialogue: "",
    interactionFocus: null,
    quest: makeQuestState(),
    progression: createInitialProgression(),
    discoveries: [],
    actors: makeActors(),
    animals: makeAnimals(),
    enemies: [],
    bossName: "",
    bossHealth: 0,
    bossMaxHealth: 0,
    travelMode: "foot",
    vehicles: [
      makeVehicle("horse-ember", "horse", { x: -66, y: 5, z: 336 }, -0.5),
      makeVehicle("boat-dawn-tern", "boat", { x: -760, y: 0.4, z: 525 }, Math.PI / 2),
      makeVehicle("boat-orla-cutter", "boat", { x: 765, y: 0.4, z: 530 }, -Math.PI / 2),
    ],
    checkpoint: {
      id: "vesperhold-pilgrim-gate",
      region: "gloam-coast",
      position: { ...START },
      yaw: 0,
    },
    dayTime: 0.3,
    weather: "mist",
    activeCells: [],
    streamingStatus: "idle",
    cinematicLabel: "The bells are silent",
  };
}

function enemy(
  id: string,
  role: EnemyRole,
  region: RegionId,
  x: number,
  z: number,
  health: number,
): EnemyState {
  return {
    id,
    role,
    region,
    position: { x, y: 1.1, z },
    yaw: 0,
    health,
    maxHealth: health,
    active: true,
    stagger: 0,
    attackCooldown: 0.6,
  };
}

function regionEnemies(region: RegionId): EnemyState[] {
  if (region === "saint-varra-ossuary") {
    return [
      enemy("ossuary-pursuer-1", "plague-pursuer", region, -8, -25, 55),
      enemy("ossuary-skirmisher-1", "cultist-skirmisher", region, 7, -45, 48),
    ];
  }
  if (region === "drowned-abbey") {
    return [
      enemy("abbey-skirmisher-1", "cultist-skirmisher", region, -9, -24, 50),
      enemy("abbey-pursuer-1", "plague-pursuer", region, 10, -42, 62),
      enemy("abbey-warden-1", "armored-warden", region, 0, -60, 95),
    ];
  }
  if (region === "blackthorn-plague-vault") {
    return [
      enemy("vault-warden-1", "armored-warden", region, -10, -38, 105),
      enemy("vault-warden-2", "armored-warden", region, 10, -38, 105),
      enemy("hollow-prior", "hollow-prior", region, 0, -92, 360),
    ];
  }
  return [];
}

function copyPosition(position: Vec3State) {
  return { x: position.x, y: position.y, z: position.z };
}

function shortestAngleDifference(from: number, to: number) {
  let difference = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (difference < -Math.PI) difference += Math.PI * 2;
  return difference;
}

function moveTowards(current: number, target: number, maximumDelta: number) {
  if (current < target) return Math.min(target, current + maximumDelta);
  return Math.max(target, current - maximumDelta);
}

function scheduledActivity(
  profile: ActorScheduleProfile,
  hour: number,
  weather: GameState["weather"],
): ActorScheduleActivity {
  if (hour < 6 || hour >= 22) return "rest";
  if ((weather === "rain" || weather === "storm") && profile !== "watch") {
    return "shelter";
  }
  if (hour < 7.5) return profile === "devotional" ? "worship" : "travel";
  if (hour < 11.5) return profile === "market" ? "market" : "work";
  if (hour < 13) return "meal";
  if (hour < 17.5) {
    return profile === "devotional"
      ? "worship"
      : profile === "market"
        ? "market"
        : "work";
  }
  if (hour < 20) {
    return profile === "devotional" ? "worship" : "tavern";
  }
  return "travel";
}

export class GameSimulation {
  state = createInitialState();
  private attackLineOfSight:
    | ((origin: Vec3State, target: Vec3State) => boolean)
    | null = null;
  private enemyMovementResolver:
    | ((
        region: RegionId,
        position: Vec3State,
        desired: Vec3State,
      ) => {
        movement: Vec3State;
        grounded: boolean;
        hitWall: boolean;
      })
    | null = null;
  private attackCooldown = 0;
  private pendingAttack = -1;
  private pendingHeavy = false;
  private damageCooldown = 0;
  private dodgeInvulnerability = 0;
  private blocking = false;
  private dialogueTimer = 0;
  private completionTimer = 0;

  begin() {
    if (this.state.phase === "results") this.resetCampaign();
    this.state.phase = "playing";
    this.state.prompt = "WASD move · E interact · Shift sprint";
    this.refreshObjective();
  }

  setPhase(phase: GamePhase) {
    this.state.phase = phase;
  }

  setAttackLineOfSight(
    callback: ((origin: Vec3State, target: Vec3State) => boolean) | null,
  ) {
    this.attackLineOfSight = callback;
  }

  setEnemyMovementResolver(
    callback:
      | ((
          region: RegionId,
          position: Vec3State,
          desired: Vec3State,
        ) => {
          movement: Vec3State;
          grounded: boolean;
          hitWall: boolean;
        })
      | null,
  ) {
    this.enemyMovementResolver = callback;
  }

  resetCampaign() {
    this.state = createInitialState();
    this.state.phase = "playing";
    this.resetTransientState();
    this.refreshObjective();
  }

  restore(save: SavedGameV2 | SavedGameV3) {
    const fresh = createInitialState();
    fresh.phase = "playing";
    fresh.region = save.region;
    fresh.player = copyPosition(save.player);
    fresh.playerYaw = save.playerYaw;
    fresh.checkpoint = structuredClone(save.checkpoint);
    fresh.quest = structuredClone(save.quest);
    fresh.progression =
      save.version === 3
        ? structuredClone(save.progression)
        : createInitialProgression();
    fresh.discoveries = [...save.discoveries];
    fresh.vehicles = structuredClone(save.vehicles).map((vehicle) => ({
      ...vehicle,
      mounted: false,
      velocity: { x: 0, y: 0, z: 0 },
      sailPower: vehicle.mode === "boat" ? Math.min(vehicle.sailPower, 0.45) : 0,
    }));
    fresh.health = save.health;
    fresh.score = save.score;
    fresh.elapsed = save.elapsed;
    fresh.travelMode = "foot";
    const campaignCompleted =
      fresh.quest.stageIndex >= MAIN_QUEST.length ||
      MAIN_QUEST.every((quest) =>
        fresh.quest.completedQuests.includes(quest.id),
      );
    fresh.enemies = campaignCompleted ? [] : regionEnemies(save.region);
    if (
      campaignCompleted &&
      !fresh.quest.rewardedKeys.includes("campaign:complete")
    ) {
      // Completed saves from before the reward key was introduced already
      // include the finale score, so migrate the idempotency marker only.
      fresh.quest.rewardedKeys.push("campaign:complete");
    }
    this.state = fresh;
    this.resetTransientState();
    if (campaignCompleted) {
      this.state.phase = "results";
      this.state.objective = "The Gloam Coast endures";
      this.state.prompt =
        "Campaign complete · restart to investigate again";
      this.state.cinematicLabel = "The inheritance is broken";
    } else {
      this.refreshObjective();
    }
  }

  resetToCheckpoint() {
    for (const vehicle of this.state.vehicles) vehicle.mounted = false;
    this.state.travelMode = "foot";
    this.state.region = this.state.checkpoint.region;
    this.state.player = copyPosition(this.state.checkpoint.position);
    this.state.playerVelocity = { x: 0, y: 0, z: 0 };
    this.state.playerYaw = this.state.checkpoint.yaw;
    this.state.health = 100;
    this.state.stamina = 100;
    this.state.enemies = regionEnemies(this.state.region);
    this.state.prompt = `Recovered at ${this.state.checkpoint.id.replaceAll("-", " ")}`;
    this.resetTransientState();
  }

  private resetTransientState() {
    this.attackCooldown = 0;
    this.pendingAttack = -1;
    this.pendingHeavy = false;
    this.damageCooldown = 0;
    this.dodgeInvulnerability = 0;
    this.blocking = false;
    this.dialogueTimer = 0;
    this.completionTimer = 0;
    this.state.dialogue = "";
    this.state.interactionFocus = null;
    this.state.bossHealth = 0;
    this.state.bossMaxHealth = 0;
    this.state.bossName = "";
  }

  update(delta: number) {
    if (this.state.phase !== "playing") return;
    const dt = Math.min(0.05, Math.max(0, delta));
    this.state.elapsed += dt;
    this.state.dayTime = (this.state.dayTime + dt / 720) % 1;
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.damageCooldown = Math.max(0, this.damageCooldown - dt);
    this.dodgeInvulnerability = Math.max(0, this.dodgeInvulnerability - dt);
    this.dialogueTimer = Math.max(0, this.dialogueTimer - dt);
    if (this.dialogueTimer <= 0 && this.state.dialogue) {
      this.state.dialogue = "";
      for (const actor of this.state.actors) {
        if (actor.navigationState === "speaking") {
          actor.navigationState = "idle";
        }
      }
    }

    if (this.pendingAttack >= 0) {
      this.pendingAttack -= dt;
      if (this.pendingAttack <= 0) {
        this.pendingAttack = -1;
        this.resolveAttack(this.pendingHeavy);
      }
    }

    this.updateActors(dt);
    this.updateAnimals(dt);
    this.updateEnemies(dt);
    this.updateDiscoveries();
    this.updateLocation();
    this.updateContextPrompt();

    if (this.completionTimer > 0) {
      this.completionTimer -= dt;
      if (this.completionTimer <= 0) {
        this.state.phase = "results";
        this.state.objective = "The Gloam Coast endures";
        this.state.prompt = "Campaign complete · restart to investigate again";
      }
    }
  }

  applyCharacterStep(result: CharacterStepResult) {
    this.state.player = copyPosition(result.position);
    this.state.playerVelocity = copyPosition(result.velocity);
    this.state.grounded = result.grounded;
  }

  move(dx: number, dz: number, delta: number, sprint: boolean) {
    if (this.state.phase !== "playing" || this.state.travelMode !== "foot") return;
    const length = Math.hypot(dx, dz);
    if (length <= 1e-5) return;
    const speed = sprint ? 8.4 : 5.6;
    this.state.player.x += (dx / length) * speed * delta;
    this.state.player.z += (dz / length) * speed * delta;
    this.state.player.x = Math.max(WORLD_BOUNDS.minX, Math.min(WORLD_BOUNDS.maxX, this.state.player.x));
    this.state.player.z = Math.max(WORLD_BOUNDS.minZ, Math.min(WORLD_BOUNDS.maxZ, this.state.player.z));
    this.state.playerYaw = yawFromHeading(dx, dz, this.state.playerYaw);
  }

  rotatePlayer(yaw: number, delta = 1 / 60) {
    if (!Number.isFinite(yaw)) return;
    const dt = Math.min(0.05, Math.max(0, delta));
    const turnBlend = 1 - Math.exp(-14 * dt);
    this.state.playerYaw +=
      shortestAngleDifference(this.state.playerYaw, yaw) * turnBlend;
  }

  facePlayer(yaw: number) {
    if (Number.isFinite(yaw)) this.state.playerYaw = yaw;
  }

  setBlocking(active: boolean) {
    this.blocking = active && this.state.travelMode === "foot";
  }

  notifyDodge() {
    if (
      this.state.stamina < 18 ||
      this.state.travelMode !== "foot" ||
      !this.state.grounded
    ) {
      return false;
    }
    this.state.stamina -= 18;
    this.dodgeInvulnerability = 0.36;
    return true;
  }

  requestAttack(heavy = false) {
    if (this.state.phase !== "playing" || this.attackCooldown > 0) return false;
    if (this.state.travelMode !== "foot") {
      this.dismount();
      this.state.prompt = "Dismounted · combat is on foot";
    }
    const staminaCost = heavy ? 28 : 13;
    if (this.state.stamina < staminaCost) return false;
    this.state.stamina -= staminaCost;
    this.attackCooldown = heavy ? 0.95 : 0.58;
    this.pendingAttack = heavy ? 0.31 : 0.19;
    this.pendingHeavy = heavy;
    return true;
  }

  attack(heavy = false) {
    return this.requestAttack(heavy);
  }

  purchaseFromVendor(vendorId: string, itemId: string) {
    const vendor = VENDORS.find((entry) => entry.id === vendorId);
    const definition = vendor?.stock.find((entry) => entry.itemId === itemId);
    const stock = this.state.progression.vendorStock[vendorId]?.find(
      (entry) => entry.itemId === itemId,
    );
    if (!vendor || !definition || !stock || stock.quantity <= 0) {
      return { purchased: false, reason: "out-of-stock" as const };
    }
    const price = Math.max(1, Math.round(definition.price * vendor.priceModifier));
    if (this.state.progression.currency < price) {
      return { purchased: false, reason: "insufficient-currency" as const };
    }
    this.state.progression.currency -= price;
    stock.quantity -= 1;
    addInventoryItem(this.state.progression.inventory, itemId, 1);
    this.state.prompt = `${vendor.name} · purchased for ${price} crowns`;
    return { purchased: true, price };
  }

  private resolveAttack(heavy: boolean) {
    const forward = forwardFromYaw(this.state.playerYaw);
    const range = heavy ? 4.1 : 3.25;
    const damage = heavy ? 54 : 34;
    const arcCosine = Math.cos((heavy ? 78 : 62) * (Math.PI / 180));
    let hit = false;
    for (const enemyState of this.state.enemies) {
      if (!enemyState.active || enemyState.region !== this.state.region) continue;
      const dx = enemyState.position.x - this.state.player.x;
      const dz = enemyState.position.z - this.state.player.z;
      const distance = Math.hypot(dx, dz);
      if (distance > range || distance < 1e-5) continue;
      const facing = (forward.x * dx + forward.z * dz) / distance;
      if (facing < arcCosine) continue;
      if (
        this.attackLineOfSight &&
        !this.attackLineOfSight(this.state.player, enemyState.position)
      ) {
        continue;
      }
      const roleArmor = enemyState.role === "armored-warden" ? 0.72 : 1;
      enemyState.health = Math.max(0, enemyState.health - damage * roleArmor);
      enemyState.stagger = heavy ? 0.7 : 0.35;
      hit = true;
      if (enemyState.health <= 0) {
        enemyState.active = false;
        const rewardKey = `enemy:${enemyState.id}`;
        if (!this.state.quest.rewardedKeys.includes(rewardKey)) {
          this.state.quest.rewardedKeys.push(rewardKey);
          this.state.score += enemyState.role === "hollow-prior" ? 2500 : 180;
        }
        if (enemyState.id === "hollow-prior") {
          this.completeObjective("defeat-hollow-prior");
        }
      }
    }
    this.state.prompt = hit ? "Steel found its mark" : "The strike cut empty air";
  }

  interact() {
    if (this.state.phase !== "playing") return;
    if (this.state.region !== "gloam-coast" && Math.hypot(this.state.player.x, this.state.player.z - 8) < 7) {
      this.leaveInterior();
      return;
    }

    const current = this.currentObjective();
    if (
      current &&
      current.region === this.state.region &&
      this.distanceTo(current.position) <= current.radius
    ) {
      if (current.id.includes("reliquary") || current.id.includes("ledger")) {
        const blockers = this.state.enemies.some((entry) => entry.active && entry.role !== "hollow-prior");
        if (blockers) {
          this.state.prompt = "The chamber must be made safe";
          return;
        }
      }
      const targetId = current.targetId;
      this.completeObjective(current.id);
      if (targetId.startsWith("entrance-")) {
        const region = targetId.replace("entrance-", "") as RegionId;
        this.enterInterior(region);
      } else if (
        targetId === "reliquary-saint-varra" ||
        targetId === "ledger-drowned-abbey"
      ) {
        this.leaveInterior();
      } else {
        const npc = NAMED_NPCS.find((entry) => entry.id === targetId);
        if (npc) this.speak(npc.id);
      }
      return;
    }

    // Entrance objectives are one-shot quest events, but their doors must stay
    // usable until the active interior objective is complete. This also makes
    // checkpoint recovery and voluntary dungeon exits non-destructive.
    if (
      current &&
      this.state.region === "gloam-coast" &&
      current.region !== "gloam-coast"
    ) {
      const dungeon = DUNGEONS.find(
        (entry) => entry.region === current.region,
      );
      if (dungeon && this.distanceTo(dungeon.position) <= 12) {
        this.enterInterior(current.region);
        return;
      }
    }

    const missionFocus = this.nearestMissionObjective();
    if (missionFocus) {
      const result = completeMissionObjective(
        this.state.progression,
        missionFocus.missionId,
        missionFocus.objective.id,
      );
      if (result.objectiveCompleted) {
        this.state.progression = result.progression;
        this.state.score += result.rewardCurrency;
        const actor = NAMED_NPCS.find(
          (entry) => entry.id === missionFocus.objective.targetId,
        );
        if (actor) this.speak(actor.id);
        const definition = GUILD_MISSIONS.find(
          (entry) => entry.id === missionFocus.missionId,
        );
        this.state.prompt = result.missionCompleted
          ? `${definition?.title ?? "Guild contract"} complete · ${result.rewardCurrency} crowns`
          : `${definition?.title ?? "Guild contract"} advanced`;
        this.updateContextPrompt();
        return;
      }
    }

    const nearestActor = this.state.actors
      .filter((actor) => actor.active)
      .map((actor) => ({ actor, distance: this.distanceTo(actor.position) }))
      .sort((a, b) => a.distance - b.distance)[0];
    if (nearestActor && nearestActor.distance < 7) {
      this.speak(nearestActor.actor.id);
      return;
    }
    this.state.prompt = "Nothing here answers";
  }

  private speak(actorId: string) {
    const actor = this.state.actors.find((entry) => entry.id === actorId);
    const definition = NAMED_NPCS.find((entry) => entry.id === actorId);
    if (!actor || !definition) return;
    const line = definition.dialogue[actor.dialogueIndex % definition.dialogue.length];
    actor.dialogueIndex += 1;
    actor.navigationState = "speaking";
    this.state.dialogue = `${actor.name}: “${line}”`;
    this.dialogueTimer = 5.5;
    this.state.prompt = `${actor.role.replace("-", " ")} · ${actor.name}`;
  }

  private completeObjective(objectiveId: string) {
    const result = completeQuestObjective(this.state.quest, objectiveId);
    this.state.quest = result.quest;
    this.state.score += result.reward;
    if (result.stageCompleted && !result.campaignCompleted) {
      this.state.prompt = `Investigation advanced · ${MAIN_QUEST[this.state.quest.stageIndex].title}`;
      this.setCheckpointForProgress();
    }
    if (result.campaignCompleted) {
      const rewardKey = "campaign:complete";
      if (!this.state.quest.rewardedKeys.includes(rewardKey)) {
        this.state.quest.rewardedKeys.push(rewardKey);
        this.state.score += 3000;
      }
      this.completionTimer = 4.5;
      this.state.cinematicLabel = "The inheritance is broken";
    }
    this.refreshObjective();
  }

  private setCheckpointForProgress() {
    if (this.state.region !== "gloam-coast") return;
    this.state.checkpoint = {
      id: this.state.currentLocation.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-"),
      region: "gloam-coast",
      position: copyPosition(this.state.player),
      yaw: this.state.playerYaw,
    };
  }

  private nearestMissionObjective() {
    return GUILD_MISSIONS.flatMap((mission) => {
      const state = this.state.progression.missions[mission.id];
      if (!state || state.status !== "active") return [];
      const objective = mission.objectives.find(
        (entry) => !state.completedObjectives.includes(entry.id),
      );
      if (!objective || objective.region !== this.state.region) return [];
      return [{
        missionId: mission.id,
        objective,
        distance: this.distanceTo(objective.position),
      }];
    })
      .filter((entry) => entry.distance <= entry.objective.radius)
      .sort((a, b) => a.distance - b.distance)[0];
  }

  private currentObjective() {
    const definition = MAIN_QUEST[this.state.quest.stageIndex];
    return definition?.objectives.find(
      (entry) => !this.state.quest.completedObjectives.includes(entry.id),
    );
  }

  private refreshObjective() {
    const definition = MAIN_QUEST[this.state.quest.stageIndex];
    const objective = this.currentObjective();
    this.state.objective = objective?.label ?? (definition?.title ?? "The Gloam Coast endures");
  }

  enterInterior(region: RegionId) {
    if (region === "gloam-coast" || !INTERIOR_STARTS[region]) return;
    this.dismount();
    this.state.region = region;
    this.state.player = copyPosition(INTERIOR_STARTS[region]);
    this.state.playerVelocity = { x: 0, y: 0, z: 0 };
    this.state.playerYaw = 0;
    this.state.enemies = regionEnemies(region);
    this.state.currentLocation = DUNGEONS.find((entry) => entry.region === region)?.name ?? region;
    this.state.weather = "mist";
    const boss = this.state.enemies.find((entry) => entry.role === "hollow-prior");
    if (boss) {
      this.state.bossName = "The Hollow Prior";
      this.state.bossHealth = boss.health;
      this.state.bossMaxHealth = boss.maxHealth;
    }
    this.state.prompt = "E at the entrance to return · steel answers the restless";
  }

  leaveInterior() {
    if (this.state.region === "gloam-coast") return;
    const previous = this.state.region;
    this.state.region = "gloam-coast";
    this.state.player = copyPosition(RETURN_POSITIONS[previous]);
    this.state.playerVelocity = { x: 0, y: 0, z: 0 };
    this.state.playerYaw = Math.PI;
    this.state.enemies = [];
    this.state.bossName = "";
    this.state.bossHealth = 0;
    this.state.bossMaxHealth = 0;
    this.state.weather = "rain";
    this.state.prompt = "Returned to the coast";
    this.refreshObjective();
  }

  toggleVehicle() {
    if (!this.toggleNearestVehicle()) this.dismount();
  }

  private toggleNearestVehicle() {
    if (this.state.region !== "gloam-coast") return false;
    if (this.state.travelMode !== "foot") {
      this.dismount();
      return true;
    }
    const nearest = this.state.vehicles
      .map((vehicle) => ({
        vehicle,
        distance: this.distanceTo(vehicle.position),
      }))
      .sort((a, b) => a.distance - b.distance)[0];
    if (!nearest || nearest.distance > (nearest.vehicle.mode === "boat" ? 12 : 7)) {
      return false;
    }
    const next = transitionTravelMode("foot", nearest.vehicle.mode, {
      region: this.state.region,
      nearHorse: nearest.vehicle.mode === "horse",
      nearBoat: nearest.vehicle.mode === "boat",
      coastalWater: nearest.vehicle.mode !== "boat" || nearest.vehicle.position.z >= 500,
    });
    if (next === "foot") return false;
    for (const vehicle of this.state.vehicles) vehicle.mounted = false;
    this.state.travelMode = next;
    nearest.vehicle.mounted = true;
    nearest.vehicle.velocity = { x: 0, y: 0, z: 0 };
    this.state.player = copyPosition(nearest.vehicle.position);
    this.state.playerYaw = nearest.vehicle.yaw;
    this.state.playerVelocity = { x: 0, y: 0, z: 0 };
    this.state.prompt =
      next === "horse"
        ? "Mounted Ember · Shift gallop · F dismount"
        : "At the helm · Shift raise sail · F leave helm";
    return true;
  }

  private dismount() {
    const active = this.state.vehicles.find((vehicle) => vehicle.mounted);
    if (active) {
      active.mounted = false;
      active.position = copyPosition(this.state.player);
      active.position.x += Math.cos(this.state.playerYaw) * 2.2;
      active.position.z -= Math.sin(this.state.playerYaw) * 2.2;
      active.velocity = { x: 0, y: 0, z: 0 };
    }
    this.state.travelMode = "foot";
    this.state.playerVelocity = { x: 0, y: 0, z: 0 };
  }

  moveVehicle(
    dx: number,
    dz: number,
    boost: boolean,
    delta: number,
    resolveMovement?: (
      position: Vec3State,
      desired: Vec3State,
    ) => { movement: Vec3State; grounded: boolean; hitWall: boolean },
  ) {
    if (this.state.travelMode === "foot" || this.state.phase !== "playing") return;
    const active = this.state.vehicles.find((vehicle) => vehicle.mounted);
    if (!active) {
      this.state.travelMode = "foot";
      return;
    }
    const dt = Math.min(0.05, Math.max(0, delta));
    const inputLength = Math.hypot(dx, dz);
    const currentSpeed = Math.hypot(active.velocity.x, active.velocity.z);
    const effectiveBoost =
      boost && inputLength > 0.01 && this.state.stamina > 0.01;
    if (inputLength > 0.01) {
      const targetYaw = yawFromHeading(dx, dz, active.yaw);
      const turnResponse =
        active.mode === "boat"
          ? 1.35
          : currentSpeed < 4
            ? 3.4
            : currentSpeed < 10
              ? 2.35
              : 1.45;
      active.yaw +=
        shortestAngleDifference(active.yaw, targetYaw) *
        (1 - Math.exp(-turnResponse * dt));
    }
    const forward = forwardFromYaw(active.yaw);
    const desiredSpeed =
      active.mode === "horse"
        ? inputLength > 0
          ? effectiveBoost
            ? 16.5
            : 8.8
          : 0
        : inputLength > 0
          ? 6 + (effectiveBoost ? 7 : 0)
          : 0;
    active.sailPower +=
      ((effectiveBoost && active.mode === "boat" ? 1 : active.mode === "boat" ? 0.45 : 0) -
        active.sailPower) *
      Math.min(1, dt * 1.6);
    const acceleration =
      desiredSpeed > currentSpeed
        ? active.mode === "horse"
          ? effectiveBoost
            ? 6.8
            : 5.2
          : 3.2
        : active.mode === "horse"
          ? 7.5
          : 2.6;
    const speed = moveTowards(currentSpeed, desiredSpeed, acceleration * dt);
    active.velocity.x = forward.x * speed;
    active.velocity.z = forward.z * speed;
    const desiredMovement = {
      x: active.velocity.x * dt,
      y: 0,
      z: active.velocity.z * dt,
    };
    const resolved = resolveMovement?.(active.position, desiredMovement);
    active.position.x += resolved?.movement.x ?? desiredMovement.x;
    active.position.z += resolved?.movement.z ?? desiredMovement.z;
    if (active.mode === "horse" && resolved) {
      active.position.y += resolved.movement.y;
      active.grounded = resolved.grounded;
    }
    if (resolved?.hitWall) {
      active.velocity.x *= 0.15;
      active.velocity.z *= 0.15;
    }
    active.position.x = Math.max(WORLD_BOUNDS.minX, Math.min(WORLD_BOUNDS.maxX, active.position.x));
    active.position.z = Math.max(WORLD_BOUNDS.minZ, Math.min(WORLD_BOUNDS.maxZ, active.position.z));
    if (active.mode === "boat" && active.position.z < 500) {
      active.position.z = 500;
      active.velocity.x *= 0.25;
      active.velocity.z = 0;
      active.grounded = true;
      this.state.prompt = "The keel grinds against the shallows";
    } else if (active.mode === "boat") {
      active.grounded = false;
    } else {
      active.grounded = active.mode === "horse";
    }
    this.state.player = copyPosition(active.position);
    this.state.playerYaw = active.yaw;
    this.state.playerVelocity = copyPosition(active.velocity);
    this.state.stamina = effectiveBoost
      ? Math.max(0, this.state.stamina - dt * (active.mode === "horse" ? 9 : 4))
      : boost
        ? this.state.stamina
        : Math.min(100, this.state.stamina + dt * 12);
  }

  private updateEnemies(delta: number) {
    if (this.state.enemies.length === 0) {
      this.state.stamina = Math.min(100, this.state.stamina + delta * 15);
      return;
    }
    let boss: EnemyState | undefined;
    for (const foe of this.state.enemies) {
      if (!foe.active || foe.region !== this.state.region) continue;
      if (foe.role === "hollow-prior") boss = foe;
      foe.attackCooldown = Math.max(0, foe.attackCooldown - delta);
      foe.stagger = Math.max(0, foe.stagger - delta);
      if (foe.stagger > 0) continue;
      const dx = this.state.player.x - foe.position.x;
      const dz = this.state.player.z - foe.position.z;
      const distance = Math.hypot(dx, dz);
      foe.yaw = yawFromHeading(dx, dz, foe.yaw);
      if (distance > 2.25 && distance < 38) {
        const speed =
          foe.role === "plague-pursuer"
            ? 3.8
            : foe.role === "cultist-skirmisher"
              ? 2.7
              : foe.role === "hollow-prior"
                ? 2.35
                : 1.9;
        const desired = {
          x: (dx / Math.max(0.001, distance)) * speed * delta,
          y: 0,
          z: (dz / Math.max(0.001, distance)) * speed * delta,
        };
        const resolved = this.enemyMovementResolver?.(
          foe.region,
          foe.position,
          desired,
        );
        foe.position.x += resolved?.movement.x ?? desired.x;
        foe.position.y += resolved?.movement.y ?? desired.y;
        foe.position.z += resolved?.movement.z ?? desired.z;
      } else if (distance <= 2.6 && foe.attackCooldown <= 0) {
        if (
          this.attackLineOfSight &&
          !this.attackLineOfSight(foe.position, this.state.player)
        ) {
          continue;
        }
        foe.attackCooldown = foe.role === "hollow-prior" ? 1.2 : 1.55;
        if (this.dodgeInvulnerability > 0) {
          this.state.prompt = "Dodge cleared the blow";
          continue;
        }
        const damage =
          (foe.role === "hollow-prior" ? 24 : foe.role === "armored-warden" ? 17 : 11) *
          (this.blocking && this.state.stamina > 0 ? 0.28 : 1);
        this.state.health = Math.max(0, this.state.health - damage);
        if (this.blocking) this.state.stamina = Math.max(0, this.state.stamina - damage * 1.25);
        if (this.state.health <= 0) {
          this.state.score = Math.max(0, this.state.score - 250);
          this.resetToCheckpoint();
          return;
        }
      }
    }
    if (boss) {
      this.state.bossHealth = boss.health;
      this.state.bossMaxHealth = boss.maxHealth;
      this.state.bossName = "The Hollow Prior";
    }
    if (!this.blocking) this.state.stamina = Math.min(100, this.state.stamina + delta * 11);
  }

  private updateActors(delta: number) {
    const hour = this.state.dayTime * 24;
    for (const actor of this.state.actors) {
      const distance = this.distanceTo(actor.position);
      actor.active = this.state.region === "gloam-coast" && distance < 260;
      if (!actor.active || actor.navigationState === "speaking") continue;
      const home = ACTOR_HOMES.get(actor.id);
      if (!home) continue;
      actor.schedule = scheduledActivity(
        home.scheduleProfile,
        hour,
        this.state.weather,
      );
      const scheduleOffset: Record<ActorScheduleActivity, number> = {
        rest: 0,
        shelter: 2,
        meal: 4,
        worship: 6,
        market: 9,
        tavern: 8,
        work: Math.min(home.roamingRadius, 12),
        travel: home.roamingRadius,
      };
      const radius = scheduleOffset[actor.schedule];
      const moving =
        radius > 0 ||
        Math.hypot(actor.position.x - home.x, actor.position.z - home.z) > 0.35;
      if (moving) {
        const orbit =
          actor.schedule === "travel" || actor.schedule === "work"
            ? this.state.elapsed * 0.035 + home.phase
            : home.phase + scheduleOffset[actor.schedule] * 0.23;
        const targetX = home.x + Math.cos(orbit) * radius;
        const targetZ = home.z + Math.sin(orbit * 0.91) * radius;
        const headingX = targetX - actor.position.x;
        const headingZ = targetZ - actor.position.z;
        const distanceToTarget = Math.max(0.001, Math.hypot(headingX, headingZ));
        const scheduleSpeed =
          actor.schedule === "travel"
            ? 1.05
            : actor.schedule === "shelter"
              ? 1.35
              : actor.schedule === "rest"
                ? 0.7
                : 0.62;
        const step = Math.min(distanceToTarget, delta * scheduleSpeed);
        actor.position.x += (headingX / distanceToTarget) * step;
        actor.position.z += (headingZ / distanceToTarget) * step;
        actor.yaw = yawFromHeading(headingX, headingZ, actor.yaw);
        actor.navigationState = distanceToTarget > 0.08 ? "walking" : "idle";
      } else {
        actor.navigationState = "idle";
      }
    }
  }

  private updateContextPrompt() {
    this.state.contextPrompt = "";
    this.state.interactionFocus = null;
    if (this.state.phase !== "playing") return;
    if (this.state.travelMode !== "foot") {
      const vehicle = this.state.vehicles.find((entry) => entry.mounted);
      this.setInteractionFocus({
        kind: "vehicle",
        id: vehicle?.id ?? this.state.travelMode,
        action: "vehicle",
        label:
          this.state.travelMode === "horse" ? "Dismount Ember" : "Leave the helm",
        distance: 0,
      });
      return;
    }
    if (
      this.state.region !== "gloam-coast" &&
      Math.hypot(this.state.player.x, this.state.player.z - 8) < 9
    ) {
      this.setInteractionFocus({
        kind: "interior",
        id: this.state.region,
        action: "interact",
        label: "Return to the coast",
        distance: Math.hypot(this.state.player.x, this.state.player.z - 8),
      });
      return;
    }
    const objective = this.currentObjective();
    if (
      objective &&
      objective.region === this.state.region &&
      this.distanceTo(objective.position) <= Math.max(objective.radius * 1.45, 9)
    ) {
      this.setInteractionFocus({
        kind: "objective",
        id: objective.id,
        action: "interact",
        label: objective.label,
        distance: this.distanceTo(objective.position),
      });
      return;
    }
    if (
      objective &&
      this.state.region === "gloam-coast" &&
      objective.region !== "gloam-coast"
    ) {
      const dungeon = DUNGEONS.find((entry) => entry.region === objective.region);
      if (dungeon && this.distanceTo(dungeon.position) <= 15) {
        this.setInteractionFocus({
          kind: "interior",
          id: dungeon.id,
          action: "interact",
          label: `Enter ${dungeon.name}`,
          distance: this.distanceTo(dungeon.position),
        });
        return;
      }
    }
    const mission = GUILD_MISSIONS.flatMap((definition) => {
      const missionState = this.state.progression.missions[definition.id];
      if (!missionState || missionState.status !== "active") return [];
      const missionObjective = definition.objectives.find(
        (entry) => !missionState.completedObjectives.includes(entry.id),
      );
      if (!missionObjective || missionObjective.region !== this.state.region) {
        return [];
      }
      return [{
        definition,
        objective: missionObjective,
        distance: this.distanceTo(missionObjective.position),
      }];
    })
      .filter(
        (entry) =>
          entry.distance <= Math.max(entry.objective.radius * 1.45, 9),
      )
      .sort((a, b) => a.distance - b.distance)[0];
    if (mission) {
      this.setInteractionFocus({
        kind: "mission",
        id: mission.objective.id,
        action: "interact",
        label: mission.objective.label,
        distance: mission.distance,
      });
      return;
    }
    let nearestActor: ActorState | null = null;
    let nearestActorDistance = 9;
    for (const actor of this.state.actors) {
      if (!actor.active) continue;
      const distance = this.distanceTo(actor.position);
      if (distance < nearestActorDistance) {
        nearestActor = actor;
        nearestActorDistance = distance;
      }
    }
    if (nearestActor) {
      const vendor = VENDORS.find((entry) => entry.actorId === nearestActor?.id);
      this.setInteractionFocus({
        kind: vendor ? "vendor" : "actor",
        id: vendor?.id ?? nearestActor.id,
        action: "interact",
        label: `${vendor ? "Talk / Trade with" : "Talk to"} ${nearestActor.name}`,
        distance: nearestActorDistance,
      });
      return;
    }
    let nearestVehicle: VehicleState | null = null;
    let nearestVehicleDistance = Number.POSITIVE_INFINITY;
    for (const vehicle of this.state.vehicles) {
      const distance = this.distanceTo(vehicle.position);
      const range = vehicle.mode === "boat" ? 12 : 7;
      if (distance <= range && distance < nearestVehicleDistance) {
        nearestVehicle = vehicle;
        nearestVehicleDistance = distance;
      }
    }
    if (nearestVehicle) {
      this.setInteractionFocus({
        kind: "vehicle",
        id: nearestVehicle.id,
        action: "vehicle",
        label: nearestVehicle.mode === "horse" ? "Ride Ember" : "Take the helm",
        distance: nearestVehicleDistance,
      });
    }
  }

  private setInteractionFocus(focus: ContextualFocus) {
    this.state.interactionFocus = focus;
    this.state.contextPrompt = `${focus.action === "vehicle" ? "F" : "E"} · ${focus.label}`;
  }

  getInteractionFocus() {
    return this.state.interactionFocus
      ? structuredClone(this.state.interactionFocus)
      : null;
  }

  private updateAnimals(delta: number) {
    for (const animalState of this.state.animals) {
      const distance = this.distanceTo(animalState.position);
      animalState.active = this.state.region === "gloam-coast" && distance < 230;
      if (!animalState.active) continue;
      animalState.phase += delta;
      let speed =
        animalState.behavior === "hunt"
          ? 1.7
          : animalState.behavior === "flock"
            ? 2.3
            : animalState.behavior === "flee" && distance < 18
              ? 3.4
              : 0.45;
      let headingX = Math.cos(animalState.phase * 0.31 + animalState.origin.x);
      let headingZ = Math.sin(animalState.phase * 0.27 + animalState.origin.z);
      if (
        (animalState.behavior === "flee" || animalState.species === "deer") &&
        distance < 18
      ) {
        headingX = animalState.position.x - this.state.player.x;
        headingZ = animalState.position.z - this.state.player.z;
        speed = 4.2;
      }
      const length = Math.max(0.001, Math.hypot(headingX, headingZ));
      animalState.position.x += (headingX / length) * speed * delta;
      animalState.position.z += (headingZ / length) * speed * delta;
      const homeDistance = Math.hypot(
        animalState.position.x - animalState.origin.x,
        animalState.position.z - animalState.origin.z,
      );
      if (homeDistance > 28) {
        animalState.position.x +=
          ((animalState.origin.x - animalState.position.x) / homeDistance) * speed * delta * 1.8;
        animalState.position.z +=
          ((animalState.origin.z - animalState.position.z) / homeDistance) * speed * delta * 1.8;
      }
      animalState.yaw = yawFromHeading(headingX, headingZ, animalState.yaw);
    }
  }

  private updateDiscoveries() {
    if (this.state.region !== "gloam-coast") return;
    for (const discovery of DISCOVERIES) {
      if (
        !this.state.discoveries.includes(discovery.id) &&
        this.distanceTo(discovery.position) < discovery.radius
      ) {
        this.state.discoveries.push(discovery.id);
        this.state.score += 250;
        this.state.prompt = `Discovery · ${discovery.name}`;
        this.state.cinematicLabel = discovery.description;
      }
    }
  }

  private updateLocation() {
    if (this.state.region !== "gloam-coast") return;
    const site = [...SETTLEMENTS, ...DUNGEONS]
      .map((entry) => ({ entry, distance: this.distanceTo(entry.position) }))
      .sort((a, b) => a.distance - b.distance)[0];
    if (site && site.distance < site.entry.radius) {
      this.state.currentLocation = site.entry.name;
      return;
    }
    const road = ROADS.map((entry) => ({
      entry,
      distance: Math.min(
        ...entry.points.map((point) =>
          Math.hypot(point.x - this.state.player.x, point.z - this.state.player.z),
        ),
      ),
    })).sort((a, b) => a.distance - b.distance)[0];
    this.state.currentLocation =
      road && road.distance < 85 ? road.entry.name : "The Gloam Coast";
  }

  setActiveCells(ids: string[]) {
    if (
      ids.length === this.state.activeCells.length &&
      ids.every((id, index) => id === this.state.activeCells[index])
    ) {
      return;
    }
    this.state.activeCells = [...ids];
  }

  setWeather(weather: GameState["weather"]) {
    this.state.weather = weather;
  }

  private distanceTo(target: { x: number; z: number }) {
    return Math.hypot(
      this.state.player.x - target.x,
      this.state.player.z - target.z,
    );
  }
}
