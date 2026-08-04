export type RegionId =
  | "gloam-coast"
  | "saint-varra-ossuary"
  | "drowned-abbey"
  | "blackthorn-plague-vault";

export type WorldCellId = string;
export type TravelMode = "foot" | "horse" | "boat";
export type WeatherState = "clear" | "mist" | "rain" | "storm";
export type RendererLifecycle =
  | "initializing"
  | "ready"
  | "lost"
  | "recovering"
  | "destroyed";

export type GamePhase =
  | "loading"
  | "menu"
  | "playing"
  | "paused"
  | "photo"
  | "cinematic"
  | "results";

export type QualityPreset = "auto" | "ultra" | "high" | "performance";

export type GraphicsFeature =
  | "bloom"
  | "ambientDepth"
  | "fog"
  | "particles"
  | "reflections"
  | "depthOfField";

export type InputAction =
  | "forward"
  | "backward"
  | "left"
  | "right"
  | "sprint"
  | "jump"
  | "dodge"
  | "attack"
  | "heavyAttack"
  | "block"
  | "interact"
  | "vehicle"
  | "boost"
  | "pause"
  | "reset"
  | "photo";

export interface Vec3State {
  x: number;
  y: number;
  z: number;
}

export interface Bounds2D {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

export interface EnvironmentSettings {
  sky: number;
  horizon: number;
  fog: number;
  fogDensity: number;
  rain: number;
  wind: number;
  waterLevel: number;
}

export type SettlementKind = "city" | "port" | "village";
export type LandmarkKind =
  | SettlementKind
  | "lake"
  | "dungeon"
  | "discovery"
  | "road"
  | "dock";

export interface LandmarkDefinition {
  id: string;
  name: string;
  kind: LandmarkKind;
  region: RegionId;
  position: Vec3State;
  radius: number;
  description: string;
}

export type ActorRole =
  | "clergy"
  | "guard"
  | "merchant"
  | "healer"
  | "fisher"
  | "dockworker"
  | "farmer"
  | "cult-suspect";

export interface ActorSpawnDefinition {
  id: string;
  name: string;
  role: ActorRole;
  position: Vec3State;
  homeLandmark: string;
  dialogue: string[];
  questTarget?: string;
  scheduleProfile?: ActorScheduleProfile;
  roamingRadius?: number;
}

export type ActorScheduleProfile =
  | "civic"
  | "devotional"
  | "market"
  | "harbor"
  | "rural"
  | "watch";

export type ActorScheduleActivity =
  | "work"
  | "travel"
  | "meal"
  | "market"
  | "worship"
  | "tavern"
  | "shelter"
  | "rest";

export type AnimalSpecies =
  | "horse"
  | "deer"
  | "wolf"
  | "dog"
  | "chicken"
  | "gull"
  | "rat";

export type AnimalBehavior =
  | "graze"
  | "flock"
  | "flee"
  | "hunt"
  | "domestic"
  | "ambient";

export interface AnimalSpawnDefinition {
  id: string;
  species: AnimalSpecies;
  behavior: AnimalBehavior;
  position: Vec3State;
  count: number;
}

export type EnemyRole =
  | "cultist-skirmisher"
  | "plague-pursuer"
  | "armored-warden"
  | "hollow-prior";

export interface EnemySpawnDefinition {
  id: string;
  role: EnemyRole;
  position: Vec3State;
  health: number;
  persistent: boolean;
}

export interface WorldCellManifest {
  id: WorldCellId;
  region: RegionId;
  bounds: Bounds2D;
  visualAssets: string[];
  collisionAssets: string[];
  navigationAssets: string[];
  environment: EnvironmentSettings;
  landmarks: string[];
  actors: ActorSpawnDefinition[];
  animals: AnimalSpawnDefinition[];
  enemies: EnemySpawnDefinition[];
}

export interface QuestObjective {
  id: string;
  label: string;
  targetId: string;
  region: RegionId;
  position: Vec3State;
  radius: number;
}

export interface QuestDefinition {
  id: string;
  title: string;
  description: string;
  prerequisites: string[];
  objectives: QuestObjective[];
  reward: number;
}

export interface QuestState {
  activeQuestId: string;
  stageIndex: number;
  completedObjectives: string[];
  completedQuests: string[];
  rewardedKeys: string[];
}

export type GuildId = "lantern-company" | "salt-ledger";
export type GuildRank =
  | "ash"
  | "iron"
  | "silver"
  | "gilt"
  | "licensed"
  | "favored";

export interface GuildDefinition {
  id: GuildId;
  name: string;
  description: string;
  ranks: GuildRank[];
  starterMissionId: string;
  headquarters: string;
}

export type MissionStatus = "locked" | "active" | "completed";

export interface MissionReward {
  currency: number;
  reputation: number;
  items: InventoryStack[];
}

export interface MissionDefinition {
  id: string;
  guildId: GuildId;
  title: string;
  description: string;
  prerequisites: string[];
  objectives: QuestObjective[];
  reward: MissionReward;
}

export interface MissionState {
  id: string;
  status: MissionStatus;
  completedObjectives: string[];
  rewarded: boolean;
}

export type InventoryItemCategory =
  | "consumable"
  | "material"
  | "quest"
  | "equipment";

export interface InventoryItem {
  id: string;
  name: string;
  description: string;
  category: InventoryItemCategory;
  maxStack: number;
  value: number;
}

export interface InventoryStack {
  itemId: string;
  quantity: number;
}

export interface VendorStockItem extends InventoryStack {
  price: number;
}

export interface VendorDefinition {
  id: string;
  name: string;
  actorId: string;
  settlementId: string;
  stock: VendorStockItem[];
  priceModifier: number;
}

export interface GuildProgress {
  rank: GuildRank;
  reputation: number;
  completedMissions: string[];
}

export interface PlayerProgression {
  currency: number;
  inventory: InventoryStack[];
  vendorStock: Record<string, InventoryStack[]>;
  guilds: Record<GuildId, GuildProgress>;
  missions: Record<string, MissionState>;
  weaponTier: 1 | 2 | 3;
  armorTier: 1 | 2 | 3;
}

export type ContextualFocusKind =
  | "objective"
  | "mission"
  | "actor"
  | "vendor"
  | "interior"
  | "vehicle";

export interface ContextualFocus {
  kind: ContextualFocusKind;
  id: string;
  action: "interact" | "vehicle";
  label: string;
  distance: number;
}

export interface ActorState {
  id: string;
  name: string;
  role: ActorRole;
  position: Vec3State;
  yaw: number;
  schedule: ActorScheduleActivity;
  navigationState: "idle" | "walking" | "speaking";
  dialogueIndex: number;
  persistenceKey: string;
  active: boolean;
}

export interface AnimalState {
  id: string;
  species: AnimalSpecies;
  behavior: AnimalBehavior;
  position: Vec3State;
  origin: Vec3State;
  yaw: number;
  phase: number;
  active: boolean;
}

export interface EnemyState {
  id: string;
  role: EnemyRole;
  region: RegionId;
  position: Vec3State;
  yaw: number;
  health: number;
  maxHealth: number;
  active: boolean;
  stagger: number;
  attackCooldown: number;
}

export interface VehicleState {
  id: string;
  mode: Exclude<TravelMode, "foot">;
  position: Vec3State;
  velocity: Vec3State;
  yaw: number;
  mounted: boolean;
  owningRegion: RegionId;
  grounded: boolean;
  sailPower: number;
}

export interface CharacterStepResult {
  position: Vec3State;
  velocity: Vec3State;
  grounded: boolean;
  hitWall: boolean;
}

export interface MovementIntent {
  headingX: number;
  headingZ: number;
  sprint: boolean;
  jump: boolean;
  dodge: boolean;
}

export interface CharacterMotor {
  step(intent: MovementIntent, delta: number): CharacterStepResult;
  teleport(position: Vec3State): void;
}

export interface CheckpointState {
  id: string;
  region: RegionId;
  position: Vec3State;
  yaw: number;
}

export interface GraphicsSettings {
  preset: QualityPreset;
  renderScale: number;
  shadowSize: number;
  particleBudget: number;
  features: Record<GraphicsFeature, boolean>;
}

export interface PerformanceSnapshot {
  backend: "WebGPU" | "WebGL 2" | "initializing";
  fps: number;
  frameTime: number;
  p95FrameTime: number;
  drawCalls: number;
  triangles: number;
  renderScale: number;
  activeCells: number;
  rendererState: RendererLifecycle;
}

export interface GameState {
  phase: GamePhase;
  region: RegionId;
  currentLocation: string;
  player: Vec3State;
  playerVelocity: Vec3State;
  playerYaw: number;
  grounded: boolean;
  health: number;
  stamina: number;
  score: number;
  elapsed: number;
  objective: string;
  prompt: string;
  contextPrompt: string;
  dialogue: string;
  interactionFocus: ContextualFocus | null;
  quest: QuestState;
  progression: PlayerProgression;
  discoveries: string[];
  actors: ActorState[];
  animals: AnimalState[];
  enemies: EnemyState[];
  bossName: string;
  bossHealth: number;
  bossMaxHealth: number;
  travelMode: TravelMode;
  vehicles: VehicleState[];
  checkpoint: CheckpointState;
  dayTime: number;
  weather: WeatherState;
  activeCells: WorldCellId[];
  streamingStatus: "idle" | "loading" | "recovering" | "failed";
  cinematicLabel: string;
}

export interface GameSnapshot extends GameState {
  quality: GraphicsSettings;
  performance: PerformanceSnapshot;
}

export interface SavedGameV2 {
  version: 2;
  savedAt: number;
  region: RegionId;
  player: Vec3State;
  playerYaw: number;
  checkpoint: CheckpointState;
  quest: QuestState;
  discoveries: string[];
  vehicles: VehicleState[];
  health: number;
  score: number;
  elapsed: number;
  preferences: {
    preset: QualityPreset;
    masterVolume: number;
    mouseSensitivity: number;
  };
}

export interface SavedGameV3 {
  version: 3;
  savedAt: number;
  region: RegionId;
  player: Vec3State;
  playerYaw: number;
  checkpoint: CheckpointState;
  quest: QuestState;
  progression: PlayerProgression;
  discoveries: string[];
  vehicles: VehicleState[];
  health: number;
  score: number;
  elapsed: number;
  preferences: {
    preset: QualityPreset;
    masterVolume: number;
    mouseSensitivity: number;
  };
}

export interface EngineCallbacks {
  onSnapshot(snapshot: GameSnapshot): void;
  onReady(backend: PerformanceSnapshot["backend"]): void;
  onError(message: string): void;
  onErrorClear(): void;
  onNotice(message: string): void;
}
