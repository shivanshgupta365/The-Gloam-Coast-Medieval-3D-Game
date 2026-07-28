export type RealmId = "hub" | "verdant" | "ashen" | "neon" | "finale";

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
  | "attack"
  | "pulse"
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

export interface EnemyState {
  id: string;
  position: Vec3State;
  health: number;
  maxHealth: number;
  isBoss: boolean;
  active: boolean;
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
  drawCalls: number;
  triangles: number;
  renderScale: number;
}

export interface GameState {
  phase: GamePhase;
  realm: RealmId;
  player: Vec3State;
  playerYaw: number;
  health: number;
  energy: number;
  score: number;
  elapsed: number;
  objective: string;
  prompt: string;
  completedRealms: RealmId[];
  realmProgress: number;
  totalProgress: number;
  activatedTargets: string[];
  enemies: EnemyState[];
  bossHealth: number;
  bossMaxHealth: number;
  inVehicle: boolean;
  vehicleSpeed: number;
  cinematicLabel: string;
}

export interface GameSnapshot extends GameState {
  quality: GraphicsSettings;
  performance: PerformanceSnapshot;
}

export interface EngineCallbacks {
  onSnapshot(snapshot: GameSnapshot): void;
  onReady(backend: PerformanceSnapshot["backend"]): void;
  onError(message: string): void;
}

export interface RealmModule {
  readonly id: RealmId;
  readonly name: string;
  preload(): Promise<void>;
  enter(): void;
  update(delta: number, elapsed: number): void;
  exit(): void;
  dispose(): void;
}

