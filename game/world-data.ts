import type {
  ActorSpawnDefinition,
  AnimalSpawnDefinition,
  EnvironmentSettings,
  GuildDefinition,
  InventoryItem,
  LandmarkDefinition,
  MissionDefinition,
  PlayerProgression,
  QuestDefinition,
  RegionId,
  SettlementKind,
  Vec3State,
  VendorDefinition,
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
  {
    id: "bellcross",
    name: "Bellcross",
    kind: "village",
    region: "gloam-coast",
    position: { x: -145, y: 3, z: 72 },
    radius: 74,
    description: "A King's Road farming village gathered around a cracked pilgrim bell.",
  },
  {
    id: "fenwatch",
    name: "Fenwatch",
    kind: "village",
    region: "gloam-coast",
    position: { x: -606, y: 2, z: -42 },
    radius: 70,
    description: "A reed-cutters' village keeping the Fen Causeway above black water.",
  },
  {
    id: "rowanstead",
    name: "Rowanstead",
    kind: "village",
    region: "gloam-coast",
    position: { x: 395, y: 7, z: -190 },
    radius: 76,
    description: "A forest village of hunters, charcoal burners, and red rowan charms.",
  },
  {
    id: "saltmere",
    name: "Saltmere",
    kind: "village",
    region: "gloam-coast",
    position: { x: -468, y: 3, z: 332 },
    radius: 72,
    description: "A lakeside exchange where inland barges meet the western salt carts.",
  },
];

export const LAKES: LandmarkDefinition[] = [
  {
    id: "lake-saltmere",
    name: "Lake Saltmere",
    kind: "lake",
    region: "gloam-coast",
    position: { x: -520, y: 0, z: 252 },
    radius: 96,
    description: "A broad rain-fed lake linked to Greyhaven by the Saltmere Cut.",
  },
  {
    id: "lake-rowan",
    name: "Lake Rowan",
    kind: "lake",
    region: "gloam-coast",
    position: { x: 312, y: 1, z: -118 },
    radius: 78,
    description: "A dark forest lake feeding Dunmere's eastern tributary.",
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
      { x: -145, z: 72 },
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
      { x: -468, z: 332 },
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
      { x: -606, z: -42 },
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
      { x: 395, z: -190 },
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
  roamingRadius?: number,
): ActorSpawnDefinition => ({
  id,
  name,
  role,
  homeLandmark,
  position: { x, y: 2, z },
  dialogue,
  questTarget,
  scheduleProfile:
    role === "clergy"
      ? "devotional"
      : role === "merchant" || role === "healer"
        ? "market"
        : role === "fisher" || role === "dockworker"
          ? "harbor"
          : role === "farmer"
            ? "rural"
            : role === "guard"
              ? "watch"
              : "civic",
  roamingRadius: roamingRadius ?? (role === "guard" ? 22 : role === "farmer" ? 18 : 13),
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
  npc("pilgrim-ada", "Ada of the Low Road", "farmer", "vesperhold", -72, 292, ["The King's Road is whole, but it does not feel safe.", "I count the bells before every crossing."]),
  npc("lamplighter-tovin", "Tovin Reed", "dockworker", "vesperhold", 66, 244, ["Vesperhold burns twice the oil it did last winter.", "A lit street is still a watched street."]),
  npc("netmender-els", "Els Marrow", "fisher", "greyhaven", -842, 468, ["The nets come back warm from the western shoals.", "Bran knows more than he says."]),
  npc("salt-runner-keir", "Keir Salt", "dockworker", "greyhaven", -686, 454, ["I can smell Dunmere before I see the causeway.", "Keep to the pale stones when the tide turns."]),
  npc("apothecary-nia", "Nia Vale", "healer", "dunmere", -238, -112, ["The market coughs in three different rhythms.", "Fresh yarrow grows beyond the Hanging Oak."]),
  npc("reed-cutter-hobb", "Hobb Fen", "farmer", "dunmere", -372, -225, ["Something walks beside us under the reeds.", "The causeway stones have shifted east again."]),
  npc("signalman-caro", "Caro Venn", "guard", "saint-orlas-reach", 824, 430, ["Two lanterns mean plague. Three mean no survivors.", "The chain rises only on Captain Orla's word."]),
  npc("ropewright-senn", "Senn Pike", "dockworker", "saint-orlas-reach", 700, 500, ["Royal rope, common hemp, same salt rot.", "Greyhaven still answers our night signals."]),
  npc("stoneward-beric", "Beric Thorne", "guard", "blackthorn", 558, -482, ["The cliff path is older than the fortress.", "Do not stand beneath the western murder holes."]),
  npc("charcoal-wife-mara", "Mara Flint", "merchant", "blackthorn", 706, -418, ["Blackthorn buys charcoal by the grave-cart.", "The smithy fires have not cooled in nine days."]),
  npc("registrar-elowen", "Registrar Elowen", "guard", "vesperhold", 24, 205, ["The Lantern Company records every road that fails the living.", "Take the ash badge and read the tracks at Bellcross."], "lantern-bellcross-tracks", 12),
  npc("factor-sera", "Factor Sera Vane", "merchant", "greyhaven", -776, 438, ["The Salt Ledger pays for goods delivered, not excuses offered.", "Carry this sealed tally to Saltmere before the evening bell."], "salt-ledger-delivery", 11),
  npc("reeve-halwen", "Reeve Halwen", "farmer", "bellcross", -151, 82, ["Something heavy crossed the barley without bending it.", "Elowen's ash badge still means help here."], undefined, 18),
  npc("ostler-pell", "Ostler Pell", "farmer", "bellcross", -112, 58, ["Ember is taller than the local ponies, but gentler too.", "The north paddock gate sticks after rain."], undefined, 20),
  npc("miller-anwen", "Anwen Brice", "merchant", "bellcross", -174, 51, ["Bellcross flour reaches every inn on the King's Road.", "I trade fairly while the bell is watching."], undefined, 12),
  npc("watcher-cael", "Cael of the Reeds", "guard", "fenwatch", -596, -32, ["Step only where the causeway stones show white.", "The fen moves when the rain is hardest."], undefined, 24),
  npc("reedwife-tamsin", "Tamsin Fen", "farmer", "fenwatch", -632, -56, ["We weave dry roofs from a drowning field.", "Wolves hunt the ridge, never the water."], undefined, 18),
  npc("healer-sive", "Sive Marr", "healer", "fenwatch", -575, -68, ["Fen mint cools a fever if you catch it before dusk.", "Dunmere sends more empty bottles each week."], undefined, 11),
  npc("ranger-orie", "Orie Rowan", "guard", "rowanstead", 384, -181, ["Keep the red ribbons on your left and the lake on your right.", "A frightened deer can tell you where the hunters are not."], undefined, 26),
  npc("charburner-joss", "Joss Ember", "farmer", "rowanstead", 420, -209, ["Good charcoal rings when struck.", "Blackthorn buys the poor sort by the wagon."], undefined, 18),
  npc("kennel-maeve", "Maeve Rowan", "healer", "rowanstead", 365, -218, ["The hounds know every safe forest trail.", "Bring injured animals here before the cold sets in."], undefined, 14),
  npc("ledger-owen", "Owen Mere", "merchant", "saltmere", -454, 326, ["Every crate earns two records: one for the guild and one for the lake.", "Factor Sera's seal is accepted here."], "salt-ledger-delivery", 12),
  npc("bargeman-rulf", "Rulf Calder", "dockworker", "saltmere", -498, 349, ["The cut is shallow, but a flat barge can reach Greyhaven.", "Lake fog hides sound before it hides shore."], undefined, 18),
  npc("innkeeper-eira", "Eira Moss", "merchant", "saltmere", -440, 358, ["The Mere Lantern has beds, stew, and no questions before dawn.", "Guild couriers drink the first cup free."], undefined, 10),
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
  animal("bellcross-horses", "horse", "domestic", -118, 93, 4),
  animal("bellcross-chickens", "chicken", "domestic", -175, 88, 9),
  animal("fenwatch-dogs", "dog", "domestic", -590, -20, 3),
  animal("rowanstead-deer", "deer", "flee", 445, -160, 7),
  animal("rowanstead-dogs", "dog", "domestic", 382, -224, 3),
  animal("saltmere-gulls", "gull", "flock", -520, 278, 8),
];

export const INVENTORY_ITEMS: InventoryItem[] = [
  {
    id: "healing-draught",
    name: "Healing Draught",
    description: "A bitter coastal tonic that restores health.",
    category: "consumable",
    maxStack: 6,
    value: 42,
  },
  {
    id: "lamp-oil",
    name: "Lantern Oil",
    description: "Clean-burning oil issued to Lantern Company field agents.",
    category: "material",
    maxStack: 12,
    value: 18,
  },
  {
    id: "tempered-iron",
    name: "Tempered Iron",
    description: "A smithing billet suitable for equipment upgrades.",
    category: "material",
    maxStack: 20,
    value: 65,
  },
  {
    id: "sealed-salt-tally",
    name: "Sealed Salt Tally",
    description: "A Greyhaven delivery record bearing the Salt Ledger seal.",
    category: "quest",
    maxStack: 1,
    value: 0,
  },
];

export const GUILDS: GuildDefinition[] = [
  {
    id: "lantern-company",
    name: "The Lantern Company",
    description: "Roadwardens and investigators who take contracts beyond the city lamps.",
    ranks: ["ash", "iron", "silver", "gilt"],
    starterMissionId: "lantern-bellcross-tracks",
    headquarters: "vesperhold",
  },
  {
    id: "salt-ledger",
    name: "The Salt Ledger",
    description: "A coastwide merchant compact securing cargo, couriers, and honest measures.",
    ranks: ["licensed", "favored"],
    starterMissionId: "salt-ledger-delivery",
    headquarters: "greyhaven",
  },
];

export const GUILD_MISSIONS: MissionDefinition[] = [
  {
    id: "lantern-bellcross-tracks",
    guildId: "lantern-company",
    title: "Tracks Beyond the Bell",
    description: "Take Elowen's field brief, then inspect the strange tracks at Bellcross.",
    prerequisites: [],
    objectives: [
      { id: "brief-elowen", label: "Take Registrar Elowen's field brief", targetId: "registrar-elowen", region: "gloam-coast", position: { x: 24, y: 2, z: 205 }, radius: 7 },
      { id: "inspect-bellcross-tracks", label: "Inspect the tracks beside Bellcross's pilgrim bell", targetId: "bellcross", region: "gloam-coast", position: { x: -145, y: 3, z: 72 }, radius: 12 },
    ],
    reward: { currency: 90, reputation: 25, items: [{ itemId: "lamp-oil", quantity: 2 }] },
  },
  {
    id: "salt-ledger-delivery",
    guildId: "salt-ledger",
    title: "A Tally for Saltmere",
    description: "Collect Factor Sera's tally and deliver it to the Saltmere ledger post.",
    prerequisites: [],
    objectives: [
      { id: "collect-salt-tally", label: "Collect the sealed tally from Factor Sera", targetId: "factor-sera", region: "gloam-coast", position: { x: -776, y: 2, z: 438 }, radius: 7 },
      { id: "deliver-salt-tally", label: "Deliver the tally to Owen Mere in Saltmere", targetId: "ledger-owen", region: "gloam-coast", position: { x: -454, y: 2, z: 326 }, radius: 7 },
    ],
    reward: { currency: 120, reputation: 20, items: [{ itemId: "healing-draught", quantity: 1 }] },
  },
];

export const VENDORS: VendorDefinition[] = [
  {
    id: "mira-vesperhold-provisions",
    name: "Mira's Road Provisions",
    actorId: "mira-vell",
    settlementId: "vesperhold",
    priceModifier: 1,
    stock: [
      { itemId: "healing-draught", quantity: 4, price: 48 },
      { itemId: "lamp-oil", quantity: 8, price: 20 },
    ],
  },
  {
    id: "nell-greyhaven-outfitters",
    name: "Cobb's Harbor Outfitters",
    actorId: "nell-cobb",
    settlementId: "greyhaven",
    priceModifier: 1.05,
    stock: [
      { itemId: "healing-draught", quantity: 3, price: 52 },
      { itemId: "tempered-iron", quantity: 3, price: 74 },
    ],
  },
];

export function createDefaultProgression(): PlayerProgression {
  return {
    currency: 75,
    inventory: [{ itemId: "healing-draught", quantity: 2 }],
    vendorStock: Object.fromEntries(
      VENDORS.map((vendor) => [
        vendor.id,
        vendor.stock.map(({ itemId, quantity }) => ({ itemId, quantity })),
      ]),
    ),
    guilds: {
      "lantern-company": {
        rank: "ash",
        reputation: 0,
        completedMissions: [],
      },
      "salt-ledger": {
        rank: "licensed",
        reputation: 0,
        completedMissions: [],
      },
    },
    missions: Object.fromEntries(
      GUILD_MISSIONS.map((mission) => [
        mission.id,
        {
          id: mission.id,
          status: mission.prerequisites.length === 0 ? "active" : "locked",
          completedObjectives: [],
          rewarded: false,
        },
      ]),
    ),
    weaponTier: 1,
    armorTier: 1,
  };
}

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
    id: "bells-across-the-road",
    title: "Bells Across the Road",
    description: "Trace Dunmere's ash carts through Bellcross and the drowned Fen Causeway.",
    prerequisites: ["dunmeres-fever"],
    objectives: [
      { id: "question-halwen", label: "Question Reeve Halwen at Bellcross", targetId: "reeve-halwen", region: "gloam-coast", position: { x: -151, y: 3, z: 82 }, radius: 8 },
      { id: "warn-cael", label: "Warn Cael at Fenwatch", targetId: "watcher-cael", region: "gloam-coast", position: { x: -596, y: 2, z: -32 }, radius: 8 },
    ],
    reward: 850,
  },
  {
    id: "the-rowan-water",
    title: "The Rowan Water",
    description: "Follow the unbent tracks into Rowanstead and inspect the lake feeding Dunmere.",
    prerequisites: ["bells-across-the-road"],
    objectives: [
      { id: "consult-orie", label: "Consult Ranger Orie in Rowanstead", targetId: "ranger-orie", region: "gloam-coast", position: { x: 384, y: 7, z: -181 }, radius: 8 },
      { id: "inspect-rowan-lake", label: "Inspect the black water at Lake Rowan", targetId: "lake-rowan", region: "gloam-coast", position: { x: 312, y: 1, z: -118 }, radius: 14 },
    ],
    reward: 950,
  },
  {
    id: "saltmeres-reckoning",
    title: "Saltmere's Reckoning",
    description: "Match the lake cargo tallies against the quarantine ledger before sailing east.",
    prerequisites: ["the-rowan-water"],
    objectives: [
      { id: "audit-owen", label: "Audit Owen Mere's lake ledger", targetId: "ledger-owen", region: "gloam-coast", position: { x: -454, y: 3, z: 326 }, radius: 8 },
      { id: "inspect-saltmere-cut", label: "Inspect the Saltmere Cut", targetId: "lake-saltmere", region: "gloam-coast", position: { x: -520, y: 1, z: 252 }, radius: 16 },
    ],
    reward: 1000,
  },
  {
    id: "the-chain-at-orlas",
    title: "The Chain at Orla's",
    description: "Present Dunmere's findings at the naval quarantine port.",
    prerequisites: ["saltmeres-reckoning"],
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
  vesperhold: ["bellcross", "saltmere", "saint-varra-ossuary", "saint-orlas-reach"],
  bellcross: ["vesperhold", "dunmere"],
  saltmere: ["vesperhold", "greyhaven"],
  fenwatch: ["greyhaven", "dunmere", "drowned-abbey"],
  rowanstead: ["dunmere", "blackthorn", "saint-varra-ossuary"],
  greyhaven: ["saltmere", "fenwatch", "drowned-abbey"],
  dunmere: ["bellcross", "fenwatch", "rowanstead", "drowned-abbey"],
  blackthorn: ["rowanstead", "saint-orlas-reach", "blackthorn-plague-vault"],
  "saint-orlas-reach": ["vesperhold", "blackthorn"],
  "saint-varra-ossuary": ["vesperhold"],
  "drowned-abbey": ["greyhaven", "dunmere"],
  "blackthorn-plague-vault": ["blackthorn"],
};

export const GLOAM_COAST_WORLD = {
  title: "The Gloam Coast",
  bounds: WORLD_BOUNDS,
  settlements: SETTLEMENTS,
  dungeons: DUNGEONS,
  discoveries: DISCOVERIES,
  lakes: LAKES,
  roads: ROADS,
  actors: NAMED_NPCS,
  animals: ANIMAL_SPAWNS,
  quests: MAIN_QUEST,
  guilds: GUILDS,
  guildMissions: GUILD_MISSIONS,
  vendors: VENDORS,
  inventoryItems: INVENTORY_ITEMS,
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
  const landmarks = [...SETTLEMENTS, ...DUNGEONS, ...DISCOVERIES, ...LAKES]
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
