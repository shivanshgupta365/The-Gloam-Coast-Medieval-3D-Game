import type {
  CheckpointState,
  QualityPreset,
  QuestState,
  RegionId,
  SavedGameV2,
  TravelMode,
  Vec3State,
  VehicleState,
} from "./types";
import { MAIN_QUEST } from "./world-data";

export const SAVE_VERSION = 2;
export const SAVE_KEY = "dreamer-gloam-coast-save-v2";
export const LEGACY_PREFERENCES_KEY = "dreamer-preferences";

const REGIONS: RegionId[] = [
  "gloam-coast",
  "saint-varra-ossuary",
  "drowned-abbey",
  "blackthorn-plague-vault",
];
const PRESETS: QualityPreset[] = ["auto", "ultra", "high", "performance"];
const VEHICLE_MODES: TravelMode[] = ["horse", "boat"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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
    !finite(value.stageIndex, 0, 7) ||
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
  if (
    typeof value.id !== "string" ||
    !VEHICLE_MODES.includes(value.mode as TravelMode) ||
    !REGIONS.includes(value.owningRegion as RegionId) ||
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

export function parseSave(value: string | unknown): SavedGameV2 | null {
  let candidate: unknown = value;
  if (typeof value === "string") {
    if (value.length > 256_000) return null;
    try {
      candidate = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!isRecord(candidate) || candidate.version !== SAVE_VERSION) return null;
  const player = parseVec3(candidate.player);
  const checkpoint = parseCheckpoint(candidate.checkpoint);
  const quest = parseQuest(candidate.quest);
  const vehicles = Array.isArray(candidate.vehicles)
    ? candidate.vehicles.map(parseVehicle)
    : null;
  const preferences = isRecord(candidate.preferences)
    ? candidate.preferences
    : null;
  if (
    !player ||
    !checkpoint ||
    !quest ||
    !preferences ||
    !vehicles ||
    vehicles.some((entry) => !entry) ||
    vehicles.length > 8 ||
    vehicles.filter((entry) => entry?.mounted).length > 1 ||
    !REGIONS.includes(candidate.region as RegionId) ||
    !finite(candidate.playerYaw, -Math.PI * 8, Math.PI * 8) ||
    !stringArray(candidate.discoveries, 32) ||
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
  return {
    version: 2,
    savedAt: candidate.savedAt,
    region: candidate.region as RegionId,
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
    return parseSave(storage.getItem(SAVE_KEY) ?? "");
  } catch {
    return null;
  }
}

export function saveGame(
  storage: Pick<Storage, "setItem">,
  save: SavedGameV2,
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
