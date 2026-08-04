import type {
  CheckpointState,
  GuildId,
  GuildRank,
  InventoryStack,
  MissionState,
  PlayerProgression,
  QualityPreset,
  QuestState,
  RegionId,
  SavedGameV2,
  SavedGameV3,
  TravelMode,
  Vec3State,
  VehicleState,
} from "./types";
import {
  createDefaultProgression,
  DISCOVERIES,
  GUILDS,
  GUILD_MISSIONS,
  INVENTORY_ITEMS,
  MAIN_QUEST,
  VENDORS,
  WORLD_BOUNDS,
} from "./world-data";

export const SAVE_VERSION = 3;
export const SAVE_KEY = "gloam-coast-save-v3";
export const V2_SAVE_KEY = "dreamer-gloam-coast-save-v2";
export const LEGACY_PREFERENCES_KEY = "dreamer-preferences";

const REGIONS: RegionId[] = [
  "gloam-coast",
  "saint-varra-ossuary",
  "drowned-abbey",
  "blackthorn-plague-vault",
];
const PRESETS: QualityPreset[] = ["auto", "ultra", "high", "performance"];
const VEHICLE_MODES: TravelMode[] = ["horse", "boat"];
const VEHICLE_IDENTITIES = {
  "horse-ember": "horse",
  "boat-dawn-tern": "boat",
  "boat-orla-cutter": "boat",
} as const satisfies Record<string, Exclude<TravelMode, "foot">>;
const VEHICLE_IDS = Object.keys(VEHICLE_IDENTITIES);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function getBrowserStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function finite(
  value: unknown,
  minimum: number,
  maximum: number,
): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= minimum &&
    value <= maximum
  );
}

function stringArray(value: unknown, maximum = 128): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= maximum &&
    value.every((entry) => typeof entry === "string" && entry.length <= 128)
  );
}

function parseVec3(value: unknown): Vec3State | null {
  if (!isRecord(value)) return null;
  if (
    !finite(value.x, -5000, 5000) ||
    !finite(value.y, -500, 500) ||
    !finite(value.z, -5000, 5000)
  ) {
    return null;
  }
  return { x: value.x, y: value.y, z: value.z };
}

function validRegionPosition(region: RegionId, position: Vec3State) {
  if (region === "gloam-coast") {
    return (
      position.x >= WORLD_BOUNDS.minX - 4 &&
      position.x <= WORLD_BOUNDS.maxX + 4 &&
      position.z >= WORLD_BOUNDS.minZ - 4 &&
      position.z <= WORLD_BOUNDS.maxZ + 4
    );
  }
  return (
    position.x >= -26 &&
    position.x <= 26 &&
    position.z >= -118 &&
    position.z <= 14
  );
}

function parseCheckpoint(value: unknown): CheckpointState | null {
  if (!isRecord(value)) return null;
  const position = parseVec3(value.position);
  if (
    typeof value.id !== "string" ||
    value.id.length > 128 ||
    !REGIONS.includes(value.region as RegionId) ||
    !finite(value.yaw, -Math.PI * 8, Math.PI * 8) ||
    !position
  ) {
    return null;
  }
  return {
    id: value.id,
    region: value.region as RegionId,
    position,
    yaw: value.yaw,
  };
}

function parseQuest(value: unknown): QuestState | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.activeQuestId !== "string" ||
    value.activeQuestId.length > 128 ||
    !Number.isInteger(value.stageIndex) ||
    !finite(value.stageIndex, 0, MAIN_QUEST.length) ||
    !stringArray(value.completedObjectives) ||
    !stringArray(value.completedQuests, 16) ||
    !stringArray(value.rewardedKeys, 32)
  ) {
    return null;
  }
  const completedObjectives = [...new Set(value.completedObjectives)];
  const completedQuests = [...new Set(value.completedQuests)];
  const rewardedKeys = [...new Set(value.rewardedKeys)];
  const stageIndex = value.stageIndex;
  const expectedCompletedQuests = MAIN_QUEST.slice(0, stageIndex).map(
    (quest) => quest.id,
  );
  const allowedObjectiveIds = new Set(
    MAIN_QUEST.slice(0, Math.min(stageIndex + 1, MAIN_QUEST.length)).flatMap(
      (quest) => quest.objectives.map((objective) => objective.id),
    ),
  );
  const priorObjectives = MAIN_QUEST.slice(0, stageIndex).flatMap((quest) =>
    quest.objectives.map((objective) => objective.id),
  );
  const currentObjectives = MAIN_QUEST[stageIndex]?.objectives ?? [];
  const completedCurrent = currentObjectives.filter((objective) =>
    completedObjectives.includes(objective.id),
  );
  const currentIsPrefix = completedCurrent.every(
    (objective, index) => currentObjectives[index]?.id === objective.id,
  );
  const activeQuestId = MAIN_QUEST[stageIndex]?.id ?? "";
  if (
    value.activeQuestId !== activeQuestId ||
    completedQuests.length !== expectedCompletedQuests.length ||
    completedQuests.some((id, index) => id !== expectedCompletedQuests[index]) ||
    priorObjectives.some((id) => !completedObjectives.includes(id)) ||
    completedObjectives.some((id) => !allowedObjectiveIds.has(id)) ||
    !currentIsPrefix ||
    (stageIndex < MAIN_QUEST.length &&
      completedCurrent.length === currentObjectives.length)
  ) {
    return null;
  }
  return {
    activeQuestId: value.activeQuestId,
    stageIndex,
    completedObjectives,
    completedQuests,
    rewardedKeys,
  };
}

function parseVehicle(value: unknown): VehicleState | null {
  if (!isRecord(value)) return null;
  const position = parseVec3(value.position);
  const velocity = parseVec3(value.velocity);
  const expectedMode =
    typeof value.id === "string"
      ? VEHICLE_IDENTITIES[value.id as keyof typeof VEHICLE_IDENTITIES]
      : undefined;
  if (
    typeof value.id !== "string" ||
    !expectedMode ||
    !VEHICLE_MODES.includes(value.mode as TravelMode) ||
    value.mode !== expectedMode ||
    value.owningRegion !== "gloam-coast" ||
    typeof value.mounted !== "boolean" ||
    typeof value.grounded !== "boolean" ||
    !finite(value.yaw, -Math.PI * 8, Math.PI * 8) ||
    !finite(value.sailPower, 0, 1) ||
    !position ||
    !velocity
  ) {
    return null;
  }
  return {
    id: value.id,
    mode: value.mode as "horse" | "boat",
    position,
    velocity,
    yaw: value.yaw,
    mounted: value.mounted,
    owningRegion: value.owningRegion as RegionId,
    grounded: value.grounded,
    sailPower: value.sailPower,
  };
}

const ITEM_BY_ID = new Map(INVENTORY_ITEMS.map((item) => [item.id, item]));
const GUILD_BY_ID = new Map(GUILDS.map((guild) => [guild.id, guild]));
const MISSION_BY_ID = new Map(GUILD_MISSIONS.map((mission) => [mission.id, mission]));

function parseInventory(
  value: unknown,
  allowZero = false,
): InventoryStack[] | null {
  if (!Array.isArray(value) || value.length > 64) return null;
  const parsed: InventoryStack[] = [];
  const ids = new Set<string>();
  for (const entry of value) {
    if (!isRecord(entry) || typeof entry.itemId !== "string") return null;
    const definition = ITEM_BY_ID.get(entry.itemId);
    const minimum = allowZero ? 0 : 1;
    if (
      !definition ||
      ids.has(entry.itemId) ||
      !Number.isInteger(entry.quantity) ||
      !finite(entry.quantity, minimum, definition.maxStack)
    ) {
      return null;
    }
    ids.add(entry.itemId);
    parsed.push({ itemId: entry.itemId, quantity: entry.quantity });
  }
  return parsed;
}

function parseMissionState(
  value: unknown,
  missionId: string,
): MissionState | null {
  const definition = MISSION_BY_ID.get(missionId);
  if (!definition || !isRecord(value)) return null;
  if (
    value.id !== missionId ||
    !["locked", "active", "completed"].includes(String(value.status)) ||
    !stringArray(value.completedObjectives, 32) ||
    typeof value.rewarded !== "boolean"
  ) {
    return null;
  }
  const completedObjectives = [...new Set(value.completedObjectives)];
  const completedPrefix = definition.objectives.slice(
    0,
    completedObjectives.length,
  );
  if (
    completedObjectives.some(
      (id, index) => id !== completedPrefix[index]?.id,
    ) ||
    (value.status === "locked" &&
      (completedObjectives.length > 0 || value.rewarded)) ||
    (value.status === "active" &&
      (completedObjectives.length >= definition.objectives.length ||
        value.rewarded)) ||
    (value.status === "completed" &&
      (completedObjectives.length !== definition.objectives.length ||
        !value.rewarded))
  ) {
    return null;
  }
  return {
    id: missionId,
    status: value.status as MissionState["status"],
    completedObjectives,
    rewarded: value.rewarded,
  };
}

function parseProgression(value: unknown): PlayerProgression | null {
  if (!isRecord(value)) return null;
  const guilds = isRecord(value.guilds) ? value.guilds : null;
  const missions = isRecord(value.missions) ? value.missions : null;
  const vendorStock = isRecord(value.vendorStock) ? value.vendorStock : null;
  const inventory = parseInventory(value.inventory);
  const guildIds = GUILDS.map((guild) => guild.id);
  const missionIds = GUILD_MISSIONS.map((mission) => mission.id);
  const vendorIds = VENDORS.map((vendor) => vendor.id);
  if (
    !inventory ||
    !guilds ||
    !missions ||
    !vendorStock ||
    !finite(value.currency, 0, 1_000_000) ||
    !Number.isInteger(value.currency) ||
    !Number.isInteger(value.weaponTier) ||
    !finite(value.weaponTier, 1, 3) ||
    !Number.isInteger(value.armorTier) ||
    !finite(value.armorTier, 1, 3) ||
    Object.keys(guilds).length !== guildIds.length ||
    Object.keys(missions).length !== missionIds.length ||
    Object.keys(vendorStock).length !== vendorIds.length
  ) {
    return null;
  }

  const parsedMissions: Record<string, MissionState> = {};
  for (const missionId of missionIds) {
    const parsed = parseMissionState(missions[missionId], missionId);
    if (!parsed) return null;
    parsedMissions[missionId] = parsed;
  }

  const parsedGuilds = {} as PlayerProgression["guilds"];
  for (const guildId of guildIds) {
    const candidate = guilds[guildId];
    const definition = GUILD_BY_ID.get(guildId);
    if (
      !definition ||
      !isRecord(candidate) ||
      !definition.ranks.includes(candidate.rank as GuildRank) ||
      !finite(candidate.reputation, 0, 100_000) ||
      !Number.isInteger(candidate.reputation) ||
      !stringArray(candidate.completedMissions, 64)
    ) {
      return null;
    }
    const completedMissions = [...new Set(candidate.completedMissions)];
    const expected = GUILD_MISSIONS.filter(
      (mission) =>
        mission.guildId === guildId &&
        parsedMissions[mission.id]?.status === "completed",
    ).map((mission) => mission.id);
    if (
      completedMissions.length !== expected.length ||
      completedMissions.some((id, index) => id !== expected[index])
    ) {
      return null;
    }
    parsedGuilds[guildId as GuildId] = {
      rank: candidate.rank as GuildRank,
      reputation: candidate.reputation,
      completedMissions,
    };
  }

  const parsedVendorStock: Record<string, InventoryStack[]> = {};
  for (const vendor of VENDORS) {
    const parsed = parseInventory(vendorStock[vendor.id], true);
    if (!parsed || parsed.length !== vendor.stock.length) return null;
    for (const original of vendor.stock) {
      const current = parsed.find((entry) => entry.itemId === original.itemId);
      if (!current || current.quantity > original.quantity) return null;
    }
    parsedVendorStock[vendor.id] = parsed;
  }

  return {
    currency: value.currency,
    inventory,
    vendorStock: parsedVendorStock,
    guilds: parsedGuilds,
    missions: parsedMissions,
    weaponTier: value.weaponTier as 1 | 2 | 3,
    armorTier: value.armorTier as 1 | 2 | 3,
  };
}

export function migrateSavedGameV2(save: SavedGameV2): SavedGameV3 {
  return {
    ...save,
    version: 3,
    progression: createDefaultProgression(),
  };
}

export function parseSave(value: string | unknown): SavedGameV3 | null {
  let candidate: unknown = value;
  if (typeof value === "string") {
    if (value.length > 256_000) return null;
    try {
      candidate = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (
    !isRecord(candidate) ||
    (candidate.version !== 2 && candidate.version !== SAVE_VERSION)
  ) {
    return null;
  }
  const player = parseVec3(candidate.player);
  const checkpoint = parseCheckpoint(candidate.checkpoint);
  const quest = parseQuest(candidate.quest);
  const vehicles = Array.isArray(candidate.vehicles)
    ? candidate.vehicles.map(parseVehicle)
    : null;
  const vehicleIds = vehicles
    ? new Set(
        vehicles
          .filter((entry): entry is VehicleState => entry !== null)
          .map((entry) => entry.id),
      )
    : null;
  const preferences = isRecord(candidate.preferences)
    ? candidate.preferences
    : null;
  const region = candidate.region as RegionId;
  const knownDiscoveryIds = new Set(DISCOVERIES.map((entry) => entry.id));
  if (
    !player ||
    !checkpoint ||
    !quest ||
    !preferences ||
    !vehicles ||
    vehicles.some((entry) => !entry) ||
    vehicles.length !== VEHICLE_IDS.length ||
    vehicleIds?.size !== VEHICLE_IDS.length ||
    VEHICLE_IDS.some((id) => !vehicleIds?.has(id)) ||
    vehicles.filter((entry) => entry?.mounted).length > 1 ||
    !REGIONS.includes(region) ||
    !validRegionPosition(region, player) ||
    !validRegionPosition(checkpoint.region, checkpoint.position) ||
    vehicles.some(
      (vehicle) =>
        !vehicle || !validRegionPosition("gloam-coast", vehicle.position),
    ) ||
    !finite(candidate.playerYaw, -Math.PI * 8, Math.PI * 8) ||
    !stringArray(candidate.discoveries, 32) ||
    candidate.discoveries.some(
      (discovery) => !knownDiscoveryIds.has(discovery),
    ) ||
    !finite(candidate.health, 0, 100) ||
    !finite(candidate.score, 0, 10_000_000) ||
    !finite(candidate.elapsed, 0, 1_000_000) ||
    !finite(candidate.savedAt, 0, Number.MAX_SAFE_INTEGER) ||
    !PRESETS.includes(preferences.preset as QualityPreset) ||
    !finite(preferences.masterVolume, 0, 1) ||
    !finite(preferences.mouseSensitivity, 0.2, 3)
  ) {
    return null;
  }
  const saveV2: SavedGameV2 = {
    version: 2,
    savedAt: candidate.savedAt,
    region,
    player,
    playerYaw: candidate.playerYaw,
    checkpoint,
    quest,
    discoveries: [...new Set(candidate.discoveries)],
    vehicles: vehicles as VehicleState[],
    health: candidate.health,
    score: candidate.score,
    elapsed: candidate.elapsed,
    preferences: {
      preset: preferences.preset as QualityPreset,
      masterVolume: preferences.masterVolume,
      mouseSensitivity: preferences.mouseSensitivity,
    },
  };
  if (candidate.version === 2) return migrateSavedGameV2(saveV2);
  const progression = parseProgression(candidate.progression);
  if (!progression) return null;
  return {
    ...saveV2,
    version: 3,
    progression,
  };
}

export function migrateLegacyPreferences(raw: string | null) {
  const fallback = {
    preset: "auto" as QualityPreset,
    masterVolume: 0.8,
    mouseSensitivity: 1,
  };
  if (!raw || raw.length > 16_000) return fallback;
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value)) return fallback;
    return {
      ...fallback,
      preset: PRESETS.includes(value.preset as QualityPreset)
        ? (value.preset as QualityPreset)
        : fallback.preset,
    };
  } catch {
    return fallback;
  }
}

export function loadSavedGame(storage: Pick<Storage, "getItem">) {
  try {
    const current = storage.getItem(SAVE_KEY);
    if (current) {
      const parsed = parseSave(current);
      if (parsed) return parsed;
    }
    return parseSave(storage.getItem(V2_SAVE_KEY) ?? "");
  } catch {
    return null;
  }
}

export function saveGame(
  storage: Pick<Storage, "setItem">,
  save: SavedGameV2 | SavedGameV3,
) {
  const validated = parseSave(save);
  if (!validated) return false;
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(validated));
    return true;
  } catch {
    return false;
  }
}
