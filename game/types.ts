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

export type SettlementKind = "city" | "port";
export type LandmarkKind =
  | SettlementKind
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
}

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

export interface ActorState {
  id: string;
  name: string;
  role: ActorRole;
  position: Vec3State;
  yaw: number;
  schedule: "work" | "travel" | "rest";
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
  dialogue: string;
  quest: QuestState;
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

export interface EngineCallbacks {
  onSnapshot(snapshot: GameSnapshot): void;
  onReady(backend: PerformanceSnapshot["backend"]): void;
  onError(message: string): void;
  onErrorClear(): void;
  onNotice(message: string): void;
}
