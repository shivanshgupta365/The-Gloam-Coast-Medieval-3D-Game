import type {
  ActorSpawnDefinition,
  AnimalSpawnDefinition,
  EnvironmentSettings,
  LandmarkDefinition,
  QuestDefinition,
  RegionId,
  SettlementKind,
  Vec3State,
  WorldCellManifest,
} from "./types";

export const WORLD_WIDTH = 2400;
export const WORLD_DEPTH = 1800;
export const WORLD_CELL_SIZE = 96;
export const WORLD_BOUNDS = {
  minX: -WORLD_WIDTH / 2,
  minZ: -WORLD_DEPTH / 2,
  maxX: WORLD_WIDTH / 2,
  maxZ: WORLD_DEPTH / 2,
};

export const OVERWORLD_ENVIRONMENT: EnvironmentSettings = {
  sky: 0x26384a,
  horizon: 0x9a8874,
  fog: 0x74828a,
  fogDensity: 0.00135,
  rain: 0.36,
  wind: 0.62,
  waterLevel: 0,
};

export const INTERIOR_ENVIRONMENTS: Record<
  Exclude<RegionId, "gloam-coast">,
  EnvironmentSettings
> = {
  "saint-varra-ossuary": {
    sky: 0x07090a,
    horizon: 0x16191a,
    fog: 0x272c2b,
    fogDensity: 0.018,
    rain: 0,
    wind: 0.04,
    waterLevel: -5,
  },
  "drowned-abbey": {
    sky: 0x05090b,
    horizon: 0x17242a,
    fog: 0x27444b,
    fogDensity: 0.024,
    rain: 0.12,
    wind: 0.08,
    waterLevel: -0.35,
  },
  "blackthorn-plague-vault": {
    sky: 0x090708,
    horizon: 0x211518,
    fog: 0x38262a,
    fogDensity: 0.021,
    rain: 0,
    wind: 0.02,
    waterLevel: -5,
  },
};

export const SETTLEMENTS: LandmarkDefinition[] = [
  {
    id: "vesperhold",
    name: "Vesperhold",
    kind: "city",
    region: "gloam-coast",
    position: { x: 0, y: 5, z: 250 },
    radius: 150,
    description: "A walled cathedral city where the kingdom's bells fell silent.",
  },
  {
    id: "dunmere",
    name: "Dunmere",
    kind: "city",
    region: "gloam-coast",
    position: { x: -300, y: 2, z: -165 },
    radius: 132,
    description: "A river market wrapped in quarantine cloth and fen mist.",
  },
  {
    id: "blackthorn",
    name: "Blackthorn",
    kind: "city",
    region: "gloam-coast",
    position: { x: 650, y: 18, z: -470 },
    radius: 150,
    description: "A cliff fortress whose plague vaults predate the crown.",
  },
  {
    id: "greyhaven",
    name: "Greyhaven",
    kind: "port",
    region: "gloam-coast",
    position: { x: -760, y: 2, z: 455 },
    radius: 125,
    description: "A weather-beaten fishing and salt-trade port.",
  },
  {
    id: "saint-orlas-reach",
    name: "Saint Orla's Reach",
    kind: "port",
    region: "gloam-coast",
    position: { x: 760, y: 3, z: 450 },
    radius: 130,
    description: "The royal quarantine anchorage, chained against the sea.",
  },
];

export const DUNGEONS: LandmarkDefinition[] = [
  {
    id: "saint-varra-ossuary",
    name: "Saint Varra's Ossuary",
    kind: "dungeon",
    region: "saint-varra-ossuary",
    position: { x: 105, y: 3, z: 65 },
    radius: 28,
    description: "Catacombs built from the bones of the first coastward pilgrims.",
  },
  {
    id: "drowned-abbey",
    name: "The Drowned Abbey",
    kind: "dungeon",
    region: "drowned-abbey",
    position: { x: -735, y: 1, z: -430 },
    radius: 34,
    description: "A tidal monastery sunk into the western marsh.",
  },
  {
    id: "blackthorn-plague-vault",
    name: "Blackthorn's Plague Vault",
    kind: "dungeon",
    region: "blackthorn-plague-vault",
    position: { x: 720, y: 15, z: -570 },
    radius: 30,
    description: "Sealed vaults beneath the fortress, where the Hollow Prior waits.",
  },
];

export const DISCOVERIES: LandmarkDefinition[] = [
  {
    id: "discovery-hanging-oak",
    name: "The Hanging Oak",
    kind: "discovery",
    region: "gloam-coast",
    position: { x: -125, y: 3, z: -35 },
    radius: 20,
    description: "Old verdicts have grown into the bark.",
  },
  {
    id: "discovery-glass-saint",
    name: "The Glass Saint",
    kind: "discovery",
    region: "gloam-coast",
    position: { x: 365, y: 8, z: 45 },
    radius: 18,
    description: "A roadside saint melted smooth by an impossible heat.",
  },
  {
    id: "discovery-widows-watch",
    name: "Widow's Watch",
    kind: "discovery",
    region: "gloam-coast",
    position: { x: -980, y: 8, z: 210 },
    radius: 24,
    description: "A ruined signal tower still facing an empty horizon.",
  },
  {
    id: "discovery-king-in-reeds",
    name: "The King in Reeds",
    kind: "discovery",
    region: "gloam-coast",
    position: { x: -90, y: 1, z: -440 },
    radius: 18,
    description: "A drowned crown marks a nameless fen grave.",
  },
  {
    id: "discovery-last-beacon",
    name: "The Last Beacon",
    kind: "discovery",
    region: "gloam-coast",
    position: { x: 990, y: 24, z: -90 },
    radius: 22,
    description: "A cliff fire tended long after its keepers vanished.",
  },
];

export interface RoadDefinition {
  id: string;
  name: string;
  width: number;
  points: Array<{ x: number; z: number }>;
}

export const ROADS: RoadDefinition[] = [
  {
    id: "kings-road",
    name: "King's Road",
    width: 9,
    points: [
      { x: 0, z: 340 },
      { x: -40, z: 165 },
      { x: -170, z: 20 },
      { x: -300, z: -165 },
      { x: 50, z: -300 },
      { x: 400, z: -385 },
      { x: 650, z: -470 },
    ],
  },
  {
    id: "salt-road",
    name: "Salt Road",
    width: 8,
    points: [
      { x: -760, z: 455 },
      { x: -500, z: 350 },
      { x: -240, z: 300 },
      { x: 0, z: 250 },
      { x: 380, z: 315 },
      { x: 760, z: 450 },
    ],
  },
  {
    id: "fen-causeway",
    name: "Fen Causeway",
    width: 7,
    points: [
      { x: -760, z: 455 },
      { x: -660, z: 120 },
      { x: -520, z: -180 },
      { x: -735, z: -430 },
      { x: -300, z: -165 },
    ],
  },
  {
    id: "blackthorn-forest-trail",
    name: "Blackthorn Forest Trail",
    width: 5,
    points: [
      { x: 105, z: 65 },
      { x: 280, z: -75 },
      { x: 465, z: -220 },
      { x: 650, z: -470 },
    ],
  },
];

const npc = (
  id: string,
  name: string,
  role: ActorSpawnDefinition["role"],
  homeLandmark: string,
  x: number,
  z: number,
  dialogue: string[],
  questTarget?: string,
): ActorSpawnDefinition => ({
  id,
  name,
  role,
  homeLandmark,
  position: { x, y: 2, z },
  dialogue,
  questTarget,
});

export const NAMED_NPCS: ActorSpawnDefinition[] = [
  npc("mother-ysabet", "Mother Ysabet", "clergy", "vesperhold", 8, 235, ["The bells rang beneath the earth.", "Take Saint Varra's seal before the ash reaches the harbor."], "mother-ysabet"),
  npc("sir-cadoc", "Sir Cadoc Vale", "guard", "vesperhold", -30, 282, ["The south gate stays open for one knight.", "Keep steel low inside the walls."]),
  npc("mira-vell", "Mira Vell", "merchant", "vesperhold", 42, 272, ["Salt, lamp oil, and no promises.", "Greyhaven's boats returned without crews."]),
  npc("brother-oln", "Brother Oln", "healer", "vesperhold", -42, 220, ["Breathe through the cloth.", "The sickness fears neither prayer nor coin."]),
  npc("thane-rook", "Thane Rook", "cult-suspect", "vesperhold", 55, 198, ["Every city needs an undercroft.", "Do not mistake silence for innocence."]),
  npc("harbormaster-bran", "Harbormaster Bran", "fisher", "greyhaven", -750, 443, ["The tide carries black lilies.", "Take the Dawn Tern. Bring her back with a mast."], "harbormaster-bran"),
  npc("nell-cobb", "Nell Cobb", "merchant", "greyhaven", -790, 470, ["Hooks, rope, dry bread.", "Abbey bells ring when the water falls."]),
  npc("jorren-pike", "Jorren Pike", "dockworker", "greyhaven", -720, 492, ["That chain did not break. It was cut.", "Mind the slick boards."]),
  npc("sella-wren", "Sella Wren", "fisher", "greyhaven", -825, 430, ["Gulls will not land near the abbey.", "My brother sailed east and came back old."]),
  npc("guard-tomas", "Tomas Greve", "guard", "greyhaven", -700, 420, ["No dead aboard, no exceptions.", "The road is safer than the water. Barely."]),
  npc("physician-elian", "Physician Elian Marr", "healer", "dunmere", -286, -158, ["The fever is a symptom. The ash is a message.", "Carry this ledger to Saint Orla's Reach."], "physician-elian"),
  npc("alder-voss", "Alder Voss", "merchant", "dunmere", -335, -128, ["The market opens because hunger does.", "Do not touch the blue fruit."]),
  npc("sister-maud", "Sister Maud", "clergy", "dunmere", -260, -210, ["We count the living twice.", "The river has begun flowing backward at dusk."]),
  npc("feron-hale", "Feron Hale", "farmer", "dunmere", -385, -185, ["My cattle will not cross the causeway.", "Something whistles in the reeds."]),
  npc("ivor-senn", "Ivor Senn", "cult-suspect", "dunmere", -220, -140, ["Masks make honest faces.", "Blackthorn sealed the wrong vault."]),
  npc("captain-orla", "Captain Aveline Orla", "guard", "saint-orlas-reach", 748, 438, ["The quarantine order bears Blackthorn wax.", "Show the ledger at the sea gate."], "captain-orla"),
  npc("dockmaster-rusk", "Dockmaster Rusk", "dockworker", "saint-orlas-reach", 800, 480, ["Chain stays raised until dawn.", "Wind is east by graveyard measure."]),
  npc("sable-kerr", "Sable Kerr", "merchant", "saint-orlas-reach", 710, 462, ["Royal stores are empty.", "Someone buys every jar of lampblack."]),
  npc("father-perrin", "Father Perrin", "clergy", "saint-orlas-reach", 782, 395, ["The chapel keeps no relics now.", "Listen for the third bell."]),
  npc("lysa-fenn", "Lysa Fenn", "healer", "saint-orlas-reach", 690, 420, ["Sea air slows the fever.", "It does not stop the dreams."]),
  npc("reeve-aldren", "Reeve Aldren Thorne", "guard", "blackthorn", 640, -455, ["The vault opens only for the guilty.", "End the Prior and the city will answer."], "reeve-aldren"),
  npc("smith-bara", "Bara Flint", "merchant", "blackthorn", 590, -430, ["Steel remembers every hand.", "The wardens stopped asking for edges."]),
  npc("eamon-grey", "Eamon Grey", "cult-suspect", "blackthorn", 705, -485, ["There is no cult. Only inheritance.", "The Prior wears the face we gave him."]),
  npc("warden-luc", "Warden Luc Fen", "guard", "blackthorn", 675, -405, ["North tower is empty.", "Vault keys never leave the reeve."]),
];

const animal = (
  id: string,
  species: AnimalSpawnDefinition["species"],
  behavior: AnimalSpawnDefinition["behavior"],
  x: number,
  z: number,
  count: number,
): AnimalSpawnDefinition => ({
  id,
  species,
  behavior,
  position: { x, y: 1, z },
  count,
});

export const ANIMAL_SPAWNS: AnimalSpawnDefinition[] = [
  animal("vesper-horses", "horse", "domestic", -65, 335, 3),
  animal("western-deer", "deer", "graze", -420, 50, 6),
  animal("blackthorn-deer", "deer", "flee", 390, -160, 5),
  animal("fen-wolves", "wolf", "hunt", -520, -310, 4),
  animal("forest-wolves", "wolf", "hunt", 360, -310, 3),
  animal("vesper-dogs", "dog", "domestic", 32, 300, 3),
  animal("greyhaven-dogs", "dog", "domestic", -810, 420, 2),
  animal("dunmere-chickens", "chicken", "domestic", -350, -105, 8),
  animal("vesper-chickens", "chicken", "domestic", 78, 325, 6),
  animal("coast-gulls-west", "gull", "flock", -760, 520, 12),
  animal("coast-gulls-east", "gull", "flock", 760, 520, 12),
  animal("dungeon-rats", "rat", "ambient", 105, 65, 8),
];

export const MAIN_QUEST: QuestDefinition[] = [
  {
    id: "ash-on-the-bells",
    title: "Ash on the Bells",
    description: "Question Mother Ysabet, then recover Saint Varra's funerary seal.",
    prerequisites: [],
    objectives: [
      { id: "speak-ysabet", label: "Speak with Mother Ysabet", targetId: "mother-ysabet", region: "gloam-coast", position: { x: 8, y: 2, z: 235 }, radius: 6 },
      { id: "enter-ossuary", label: "Enter Saint Varra's Ossuary", targetId: "entrance-saint-varra-ossuary", region: "gloam-coast", position: { x: 105, y: 3, z: 65 }, radius: 10 },
      { id: "claim-varra-seal", label: "Recover Saint Varra's seal", targetId: "reliquary-saint-varra", region: "saint-varra-ossuary", position: { x: 0, y: 1, z: -58 }, radius: 5 },
    ],
    reward: 900,
  },
  {
    id: "the-empty-nets",
    title: "The Empty Nets",
    description: "Carry the seal to Greyhaven and learn what came in with the tide.",
    prerequisites: ["ash-on-the-bells"],
    objectives: [
      { id: "question-bran", label: "Question Harbormaster Bran", targetId: "harbormaster-bran", region: "gloam-coast", position: { x: -750, y: 2, z: 443 }, radius: 8 },
    ],
    reward: 700,
  },
  {
    id: "beneath-the-tide",
    title: "Beneath the Tide",
    description: "Search the Drowned Abbey for the quarantine ledger.",
    prerequisites: ["the-empty-nets"],
    objectives: [
      { id: "enter-drowned-abbey", label: "Enter the Drowned Abbey", targetId: "entrance-drowned-abbey", region: "gloam-coast", position: { x: -735, y: 1, z: -430 }, radius: 11 },
      { id: "take-abbey-ledger", label: "Take the waterlogged ledger", targetId: "ledger-drowned-abbey", region: "drowned-abbey", position: { x: 0, y: 1, z: -70 }, radius: 5 },
    ],
    reward: 1100,
  },
  {
    id: "dunmeres-fever",
    title: "Dunmere's Fever",
    description: "Bring the ledger to Physician Elian in Dunmere.",
    prerequisites: ["beneath-the-tide"],
    objectives: [
      { id: "consult-elian", label: "Consult Physician Elian", targetId: "physician-elian", region: "gloam-coast", position: { x: -286, y: 2, z: -158 }, radius: 8 },
    ],
    reward: 800,
  },
  {
    id: "the-chain-at-orlas",
    title: "The Chain at Orla's",
    description: "Present Dunmere's findings at the naval quarantine port.",
    prerequisites: ["dunmeres-fever"],
    objectives: [
      { id: "report-to-orla", label: "Report to Captain Orla", targetId: "captain-orla", region: "gloam-coast", position: { x: 748, y: 2, z: 438 }, radius: 8 },
    ],
    reward: 900,
  },
  {
    id: "blackthorn-wax",
    title: "Blackthorn Wax",
    description: "Confront the reeve at Blackthorn's inner gate.",
    prerequisites: ["the-chain-at-orlas"],
    objectives: [
      { id: "confront-reeve", label: "Confront Reeve Aldren", targetId: "reeve-aldren", region: "gloam-coast", position: { x: 640, y: 15, z: -455 }, radius: 8 },
      { id: "enter-plague-vault", label: "Open the Plague Vault", targetId: "entrance-blackthorn-plague-vault", region: "gloam-coast", position: { x: 720, y: 15, z: -570 }, radius: 11 },
    ],
    reward: 1200,
  },
  {
    id: "the-hollow-prior",
    title: "The Hollow Prior",
    description: "Break the inheritance beneath Blackthorn.",
    prerequisites: ["blackthorn-wax"],
    objectives: [
      { id: "defeat-hollow-prior", label: "Defeat the Hollow Prior", targetId: "hollow-prior", region: "blackthorn-plague-vault", position: { x: 0, y: 1, z: -92 }, radius: 12 },
    ],
    reward: 5000,
  },
];

export const WORLD_GRAPH: Record<string, string[]> = {
  vesperhold: ["greyhaven", "dunmere", "saint-varra-ossuary", "saint-orlas-reach"],
  greyhaven: ["vesperhold", "dunmere", "drowned-abbey"],
  dunmere: ["vesperhold", "greyhaven", "blackthorn", "drowned-abbey"],
  blackthorn: ["dunmere", "saint-orlas-reach", "blackthorn-plague-vault"],
  "saint-orlas-reach": ["vesperhold", "blackthorn"],
  "saint-varra-ossuary": ["vesperhold"],
  "drowned-abbey": ["greyhaven", "dunmere"],
  "blackthorn-plague-vault": ["blackthorn"],
};

export const GLOAM_COAST_WORLD = {
  title: "Dreamer: The Gloam Coast",
  bounds: WORLD_BOUNDS,
  settlements: SETTLEMENTS,
  dungeons: DUNGEONS,
  discoveries: DISCOVERIES,
  roads: ROADS,
  actors: NAMED_NPCS,
  animals: ANIMAL_SPAWNS,
  quests: MAIN_QUEST,
  graph: WORLD_GRAPH,
} as const;

export function cellKey(region: RegionId, cellX: number, cellZ: number) {
  return `${region}:${cellX}:${cellZ}`;
}

export function worldToCell(x: number, z: number) {
  return {
    x: Math.floor((x - WORLD_BOUNDS.minX) / WORLD_CELL_SIZE),
    z: Math.floor((z - WORLD_BOUNDS.minZ) / WORLD_CELL_SIZE),
  };
}

export function cellBounds(cellX: number, cellZ: number) {
  const minX = WORLD_BOUNDS.minX + cellX * WORLD_CELL_SIZE;
  const minZ = WORLD_BOUNDS.minZ + cellZ * WORLD_CELL_SIZE;
  return {
    minX,
    minZ,
    maxX: minX + WORLD_CELL_SIZE,
    maxZ: minZ + WORLD_CELL_SIZE,
  };
}

function inBounds(position: Vec3State, bounds: ReturnType<typeof cellBounds>) {
  return (
    position.x >= bounds.minX &&
    position.x < bounds.maxX &&
    position.z >= bounds.minZ &&
    position.z < bounds.maxZ
  );
}

export function buildCellManifest(
  region: RegionId,
  cellX: number,
  cellZ: number,
): WorldCellManifest {
  if (region !== "gloam-coast") {
    return {
      id: cellKey(region, 0, 0),
      region,
      bounds: { minX: -80, minZ: -120, maxX: 80, maxZ: 30 },
      visualAssets: [`original://${region}/architecture`],
      collisionAssets: [`original://${region}/collision`],
      navigationAssets: [`original://${region}/navigation`],
      environment: INTERIOR_ENVIRONMENTS[region],
      landmarks: [region],
      actors: [],
      animals: region === "drowned-abbey" ? [animal("abbey-rats", "rat", "ambient", 0, -35, 6)] : [],
      enemies: [],
    };
  }
  const bounds = cellBounds(cellX, cellZ);
  const landmarks = [...SETTLEMENTS, ...DUNGEONS, ...DISCOVERIES]
    .filter((landmark) => inBounds(landmark.position, bounds))
    .map((landmark) => landmark.id);
  return {
    id: cellKey(region, cellX, cellZ),
    region,
    bounds,
    visualAssets: ["original://gloam-coast/terrain", "original://gloam-coast/foliage"],
    collisionAssets: ["original://gloam-coast/heightfield", "original://gloam-coast/structures"],
    navigationAssets: ["original://gloam-coast/travel-grid"],
    environment: OVERWORLD_ENVIRONMENT,
    landmarks,
    actors: NAMED_NPCS.filter((actor) => inBounds(actor.position, bounds)),
    animals: ANIMAL_SPAWNS.filter((spawn) => inBounds(spawn.position, bounds)),
    enemies: [],
  };
}

export function getSettlementCount(kind: SettlementKind) {
  return SETTLEMENTS.filter((entry) => entry.kind === kind).length;
}

export function isWorldGraphConnected() {
  const start = "vesperhold";
  const seen = new Set<string>([start]);
  const queue = [start];
  while (queue.length) {
    const current = queue.shift();
    if (!current) break;
    for (const neighbor of WORLD_GRAPH[current] ?? []) {
      if (seen.has(neighbor)) continue;
      seen.add(neighbor);
      queue.push(neighbor);
    }
  }
  return [...SETTLEMENTS, ...DUNGEONS].every((site) => seen.has(site.id));
}
