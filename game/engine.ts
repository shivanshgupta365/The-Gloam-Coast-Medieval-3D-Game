"use client";

import * as THREE from "three/webgpu";
import {
  float,
  mrt,
  nodeObject,
  normalView,
  output,
  pass,
  perspectiveDepthToViewZ,
  uniform,
  vec3,
  vec4,
} from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { ao } from "three/addons/tsl/display/GTAONode.js";
import { dof } from "three/addons/tsl/display/DepthOfFieldNode.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import cathedralAssetUrl from "./assets/gloam/vesperhold-cathedral.glb?url";
import keepAssetUrl from "./assets/gloam/blackthorn-keep.glb?url";
import portAssetUrl from "./assets/gloam/port-landmarks.glb?url";
import dungeonAssetUrl from "./assets/gloam/dungeon-arch.glb?url";
import villageAssetUrl from "./assets/gloam/village-kit.glb?url";
import guildHallAssetUrl from "./assets/gloam/guild-hall.glb?url";
import marketAssetUrl from "./assets/gloam/market-square.glb?url";
import lakeAssetUrl from "./assets/gloam/lake-landmarks.glb?url";
import { CharacterMotor, yawFromHeading } from "./character-motor";
import {
  animateKnight,
  animateHorse,
  animateMountedKnight,
  animateNpc,
  buildAnimal,
  buildEnemyModel,
  buildHorse,
  buildKnightCharacter,
  buildNpc,
  buildSailboat,
} from "./gloam-models";
import {
  buildGloamWorld,
  gloamTerrainHeight,
  type GloamWorldRuntime,
} from "./gloam-world";
import { InputController } from "./input";
import {
  AdaptiveQualityController,
  createQualitySettings,
  emptyPerformance,
} from "./quality";
import {
  getBrowserStorage,
  LEGACY_PREFERENCES_KEY,
  loadSavedGame,
  migrateLegacyPreferences,
  SAVE_KEY,
  saveGame,
} from "./save";
import { createInitialState, GameSimulation } from "./simulation";
import type {
  EngineCallbacks,
  GameSnapshot,
  GraphicsFeature,
  GraphicsSettings,
  PerformanceSnapshot,
  QualityPreset,
  RegionId,
  RendererLifecycle,
  SavedGameV3,
  TravelMode,
  Vec3State,
} from "./types";
import { SETTLEMENTS } from "./world-data";

type RapierModule = typeof import("@dimforge/rapier3d-compat");
type RapierWorld = import("@dimforge/rapier3d-compat").World;
type RapierRigidBody = import("@dimforge/rapier3d-compat").RigidBody;
type RapierCollider = import("@dimforge/rapier3d-compat").Collider;
type RapierCharacterController =
  import("@dimforge/rapier3d-compat").KinematicCharacterController;

const PLAYER_VISUAL_OFFSET = 1.05;
const tmpTarget = new THREE.Vector3();
const tmpDirection = new THREE.Vector3();
const tmpDesired = new THREE.Vector3();
const tmpCameraRight = new THREE.Vector3();
const tmpCameraUp = new THREE.Vector3();
const tmpCameraProbeOrigin = new THREE.Vector3();
const worldUp = new THREE.Vector3(0, 1, 0);
const CAMERA_PROBE_OFFSETS = [
  [0, 0],
  [0.28, 0],
  [-0.28, 0],
  [0, 0.22],
  [0, -0.22],
] as const;

export interface CinematicTourShot {
  readonly name: string;
  readonly x: number;
  readonly z: number;
  readonly cameraRadius: number;
  readonly cameraHeight: number;
  readonly orbitRate: number;
  readonly orbitPhase: number;
}

export const CINEMATIC_TOUR_SHOT_SECONDS = 15;
export const CINEMATIC_TOUR_SHOTS = [
  {
    name: "Vesperhold · Cathedral Dawn",
    x: 0,
    z: 250,
    cameraRadius: 58,
    cameraHeight: 24,
    orbitRate: 0.085,
    orbitPhase: 0.2,
  },
  {
    name: "King's Road · Bellcross Fields",
    x: -145,
    z: 72,
    cameraRadius: 45,
    cameraHeight: 16,
    orbitRate: 0.07,
    orbitPhase: 1.1,
  },
  {
    name: "Dunmere · Fever Market",
    x: -300,
    z: -165,
    cameraRadius: 48,
    cameraHeight: 20,
    orbitRate: 0.1,
    orbitPhase: 2.2,
  },
  {
    name: "Greyhaven · Salt Piers",
    x: -760,
    z: 455,
    cameraRadius: 62,
    cameraHeight: 19,
    orbitRate: 0.075,
    orbitPhase: 0.7,
  },
  {
    name: "Saint Orla's Reach · Quarantine Chain",
    x: 760,
    z: 450,
    cameraRadius: 64,
    cameraHeight: 22,
    orbitRate: -0.072,
    orbitPhase: 2.8,
  },
  {
    name: "The Drowned Abbey · Tidal Ruins",
    x: -735,
    z: -430,
    cameraRadius: 42,
    cameraHeight: 17,
    orbitRate: 0.09,
    orbitPhase: 1.8,
  },
  {
    name: "Blackthorn · Hollow Prior",
    x: 650,
    z: -470,
    cameraRadius: 66,
    cameraHeight: 30,
    orbitRate: -0.08,
    orbitPhase: 0.4,
  },
  {
    name: "The Gloam Coast · Bell and Tide",
    x: 185,
    z: 515,
    cameraRadius: 76,
    cameraHeight: 31,
    orbitRate: 0.055,
    orbitPhase: 2.4,
  },
] as const satisfies readonly CinematicTourShot[];
export const CINEMATIC_TOUR_DURATION_SECONDS =
  CINEMATIC_TOUR_SHOT_SECONDS * CINEMATIC_TOUR_SHOTS.length;

interface TransformSnapshot {
  position: Vec3State;
  yaw: number;
}

function copyPosition(position: Vec3State): Vec3State {
  return { x: position.x, y: position.y, z: position.z };
}

function shortestAngleDifference(from: number, to: number) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

function disposeObject(root: THREE.Object3D) {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh || object instanceof THREE.Points)) return;
    if (!object.geometry?.userData.sharedAsset) object.geometry?.dispose();
    const materials = Array.isArray(object.material)
      ? object.material
      : [object.material];
    for (const material of materials) {
      if (!material.userData.sharedAsset) material.dispose();
    }
  });
}

function actuallyVisible(object: THREE.Object3D) {
  let current: THREE.Object3D | null = object;
  while (current) {
    if (!current.visible) return false;
    current = current.parent;
  }
  return true;
}

export class GloamCoastEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly callbacks: EngineCallbacks;
  private renderer!: THREE.WebGPURenderer;
  private lifecycle: RendererLifecycle = "initializing";
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(58, 1, 0.08, 2600);
  private readonly timer = new THREE.Timer();
  private pipeline: THREE.RenderPipeline | null = null;
  private bloomOnlyPipeline: THREE.RenderPipeline | null = null;
  private photoPipeline: THREE.RenderPipeline | null = null;
  private bloomNode: ReturnType<typeof bloom> | null = null;
  private bloomOnlyNode: ReturnType<typeof bloom> | null = null;
  private photoBloomNode: ReturnType<typeof bloom> | null = null;
  private ambientDepthStrength: { value: number } | null = null;
  private ambientOcclusion: {
    resolutionScale: number;
    radius: { value: number };
    distanceFallOff: { value: number };
    thickness: { value: number };
    samples: { value: number };
  } | null = null;

  private readonly simulation = new GameSimulation();
  private readonly input = new InputController();
  private readonly adaptive = new AdaptiveQualityController();
  private quality: GraphicsSettings;
  private performance: PerformanceSnapshot = emptyPerformance();
  private readonly world: GloamWorldRuntime;
  private readonly playerRoot = new THREE.Group();
  private readonly knight = buildKnightCharacter();
  private readonly actorRoot = new THREE.Group();
  private readonly animalRoot = new THREE.Group();
  private readonly enemyRoot = new THREE.Group();
  private readonly vehicleRoot = new THREE.Group();
  private readonly actorMeshes = new Map<string, THREE.Group>();
  private readonly animalMeshes = new Map<string, THREE.Group>();
  private readonly enemyMeshes = new Map<string, THREE.Group>();
  private readonly vehicleMeshes = new Map<string, THREE.Group>();
  private readonly visualGroundCache = new WeakMap<
    THREE.Object3D,
    { region: RegionId; x: number; z: number; height: number }
  >();
  private readonly raycaster = new THREE.Raycaster();
  private readonly combatRaycaster = new THREE.Raycaster();
  private readonly visibleCollisionMeshes: THREE.Object3D[] = [];
  private readonly cameraHits: THREE.Intersection[] = [];
  private readonly combatHits: THREE.Intersection[] = [];
  private readonly combatOrigin = new THREE.Vector3();
  private readonly combatTarget = new THREE.Vector3();
  private readonly characterMotor: CharacterMotor;

  private rapier: RapierModule | null = null;
  private physicsWorld: RapierWorld | null = null;
  private physicsBody: RapierRigidBody | null = null;
  private physicsCollider: RapierCollider | null = null;
  private physicsController: RapierCharacterController | null = null;
  private physicsRegion: RegionId | null = null;

  private fixedAccumulator = 0;
  private readonly fixedStep = 1 / 60;
  private previousPlayerPosition: Vec3State = { x: 0, y: 0, z: 0 };
  private previousPlayerYaw = 0;
  private readonly previousVehicleTransforms = new Map<
    string,
    TransformSnapshot
  >();
  private readonly renderedPlayerPosition = new THREE.Vector3();
  private renderedPlayerYaw = 0;
  private motorTravelMode: TravelMode = "foot";
  private yaw = 0;
  private pitch = -0.22;
  private cameraDistance = 8.2;
  private pointerDown = false;
  private rightPointerDown = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private cameraProbeElapsed = 0;
  private cachedObstructionDistance = Number.POSITIVE_INFINITY;
  private inputBlocked = false;
  private destroyed = false;
  private recovering = false;
  private animationLoopActive = false;
  private attackAnimation = 0;
  private locomotion = 0;
  private frameSamples: number[] = [];
  private sampleElapsed = 0;
  private snapshotElapsed = 0;
  private saveElapsed = 0;
  private cinematicTour = false;
  private tourElapsed = 0;
  private tourShotIndex = -1;
  private tourPrewarmedShotIndex = -1;
  private idleElapsed = 0;
  private lastInputAt = performance.now();
  private nativeSaveWrite: Promise<void> = Promise.resolve();

  private constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    const storage = getBrowserStorage();
    let storedPreferences: string | null = null;
    try {
      storedPreferences = storage?.getItem(LEGACY_PREFERENCES_KEY) ?? null;
    } catch {
      // Storage can be exposed but unreadable in privacy-restricted contexts.
    }
    const preferences = migrateLegacyPreferences(storedPreferences);
    this.quality = createQualitySettings(preferences.preset);
    this.world = buildGloamWorld();
    this.scene.add(
      this.world.group,
      this.playerRoot,
      this.actorRoot,
      this.animalRoot,
      this.enemyRoot,
      this.vehicleRoot,
    );
    this.playerRoot.add(this.knight);
    this.buildPopulationVisuals();
    this.characterMotor = new CharacterMotor(
      this.simulation.state.player,
      (position, desired) => this.resolveCharacterMovement(position, desired),
    );
    this.simulation.setAttackLineOfSight((origin, target) =>
      this.hasCombatLineOfSight(origin, target),
    );
    this.simulation.setEnemyMovementResolver(
      (region, position, desired) =>
        this.resolveEnemyMovement(region, position, desired),
    );
    this.resetRenderInterpolation();
  }

  static async create(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    const engine = new GloamCoastEngine(canvas, callbacks);
    try {
      await engine.initialize();
      return engine;
    } catch (error) {
      engine.destroy();
      throw error;
    }
  }

  private async initialize() {
    try {
      this.timer.connect(document);
      await this.hydrateNativeSave();
      const [backend] = await Promise.all([
        this.initializeRenderer(false),
        this.initializePhysics(this.simulation.state.region),
      ]);
      this.performance.backend = backend;
      this.performance.rendererState = "ready";
      this.lifecycle = "ready";
      await this.loadAuthoredLandmarks();
      this.world.prewarmLandmarkCells();
      const initialCells = this.world.warmDestination(
        this.simulation.state.player,
        this.quality,
      );
      this.simulation.setActiveCells([...initialCells]);
      this.world.update(
        0,
        0,
        this.simulation.state.player,
        this.simulation.state.region,
        this.quality,
        this.simulation.state.dayTime,
        false,
      );
      this.input.attach(window);
      this.attachEvents();
      this.applyEnvironment();
      this.resize();
      this.snapCameraToPlayer();
      this.resumeAnimationLoop();
      this.callbacks.onReady(backend);
      this.emitSnapshot(true);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown initialization error";
      this.callbacks.onError(
        `GLOAM-BOOT-01: The coast could not initialize: ${message}. Try Performance mode or reload.`,
      );
      throw error;
    }
  }

  private async initializeRenderer(
    forceWebGL: boolean,
  ): Promise<PerformanceSnapshot["backend"]> {
    let renderer = new THREE.WebGPURenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
      ...(forceWebGL ? { forceWebGL: true } : {}),
    });
    try {
      await renderer.init();
    } catch (firstError) {
      renderer.dispose();
      if (forceWebGL) throw firstError;
      renderer = new THREE.WebGPURenderer({
        canvas: this.canvas,
        antialias: true,
        forceWebGL: true,
      });
      await renderer.init();
    }
    this.renderer = renderer;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.28;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x17242c, 1);
    const backendName =
      (renderer as unknown as { backend?: { constructor?: { name?: string } } })
        .backend?.constructor?.name ?? "";
    const backend: PerformanceSnapshot["backend"] =
      backendName.toLowerCase().includes("webgpu") ? "WebGPU" : "WebGL 2";

    const device = (
      renderer as unknown as {
        backend?: { device?: { lost?: Promise<{ message?: string }> } };
      }
    ).backend?.device;
    void device?.lost?.then((info) => {
      if (this.destroyed) return;
      void this.recoverRenderer(
        `WebGPU device lost${info.message ? `: ${info.message}` : ""}`,
      );
    });
    this.buildPostProcessing();
    this.applyQuality();
    return backend;
  }

  private buildPostProcessing() {
    this.pipeline = null;
    this.bloomOnlyPipeline = null;
    this.photoPipeline = null;
    this.bloomNode = null;
    this.bloomOnlyNode = null;
    this.photoBloomNode = null;
    this.ambientDepthStrength = null;
    this.ambientOcclusion = null;
    try {
      const scenePass = pass(this.scene, this.camera);
      scenePass.setMRT(mrt({ output, normal: normalView }));
      const sceneColor = scenePass.getTextureNode("output");
      const sceneNormal = scenePass.getTextureNode("normal");
      const sceneDepth = scenePass.getTextureNode("depth");
      const ambientOcclusion = ao(sceneDepth, sceneNormal, this.camera);
      ambientOcclusion.resolutionScale = 0.5;
      ambientOcclusion.radius.value = 0.4;
      ambientOcclusion.distanceFallOff.value = 0.78;
      ambientOcclusion.thickness.value = 1.1;
      ambientOcclusion.samples.value = 10;
      const strength = uniform(1);
      const ambientFactor = float(1)
        .sub(strength)
        .add(ambientOcclusion.getTextureNode().r.mul(strength));
      const shaded = sceneColor.mul(vec4(vec3(ambientFactor), 1));
      this.bloomOnlyNode = bloom(sceneColor, 0.24, 0.18, 0.9);
      this.bloomOnlyPipeline = new THREE.RenderPipeline(this.renderer);
      this.bloomOnlyPipeline.outputNode = sceneColor.add(this.bloomOnlyNode);
      this.bloomNode = bloom(shaded, 0.28, 0.2, 0.9);
      this.pipeline = new THREE.RenderPipeline(this.renderer);
      this.pipeline.outputNode = shaded.add(this.bloomNode);

      const viewZ = perspectiveDepthToViewZ(
        sceneDepth,
        float(this.camera.near),
        float(this.camera.far),
      );
      const photoDepth = nodeObject(
        dof(shaded, viewZ, 10, 4.5, 1.1),
      ) as unknown as typeof shaded;
      this.photoBloomNode = bloom(photoDepth, 0.22, 0.18, 0.9);
      this.photoPipeline = new THREE.RenderPipeline(this.renderer);
      this.photoPipeline.outputNode = photoDepth.add(this.photoBloomNode);
      this.ambientDepthStrength = strength as unknown as { value: number };
      this.ambientOcclusion = ambientOcclusion as unknown as {
        resolutionScale: number;
        radius: { value: number };
        distanceFallOff: { value: number };
        thickness: { value: number };
        samples: { value: number };
      };
    } catch {
      // Basic rendering remains available if an experimental TSL node is not
      // supported by the selected backend.
    }
  }

  private async recoverRenderer(reason: string) {
    if (this.recovering || this.destroyed) return;
    this.recovering = true;
    this.lifecycle = "recovering";
    this.performance.rendererState = "recovering";
    this.suspendAnimationLoop();
    try {
      this.renderer?.dispose();
      const backend = await this.initializeRenderer(true);
      this.performance.backend = backend;
      this.lifecycle = "ready";
      this.performance.rendererState = "ready";
      this.resize();
      this.resumeAnimationLoop();
      this.callbacks.onErrorClear();
      this.callbacks.onNotice(
        `GLOAM-RECOVERED: ${reason}. Rendering was recreated with ${backend}; campaign state was preserved.`,
      );
    } catch (error) {
      this.lifecycle = "lost";
      this.performance.rendererState = "lost";
      this.callbacks.onError(
        `GLOAM-GPU-02: Recovery failed after ${reason}: ${
          error instanceof Error ? error.message : "unknown renderer error"
        }. Reload safely to continue from the local save.`,
      );
    } finally {
      this.recovering = false;
    }
  }

  private async initializePhysics(region: RegionId) {
    try {
      const rapier = this.rapier ?? (await import("@dimforge/rapier3d-compat"));
      if (!this.rapier) await rapier.init();
      this.rapier = rapier;
      this.resetPhysics(region);
    } catch (error) {
      console.warn("Rapier physics fallback active", error);
      this.physicsWorld = null;
      this.physicsBody = null;
      this.physicsCollider = null;
      this.physicsController = null;
    }
  }

  private resetPhysics(region: RegionId) {
    if (!this.rapier) return;
    this.physicsWorld?.free();
    const world = new this.rapier.World({ x: 0, y: -18.5, z: 0 });
    this.physicsWorld = world;
    this.physicsRegion = region;
    if (region === "gloam-coast") {
      const rows = 96;
      const columns = 128;
      const vertexRows = rows + 1;
      const vertexColumns = columns + 1;
      const heights = new Float32Array(vertexRows * vertexColumns);
      for (let column = 0; column < vertexColumns; column += 1) {
        for (let row = 0; row < vertexRows; row += 1) {
          const x = -1200 + (column / columns) * 2400;
          const z = -900 + (row / rows) * 1800;
          heights[column * vertexRows + row] = gloamTerrainHeight(x, z);
        }
      }
      const terrainBody = world.createRigidBody(
        this.rapier.RigidBodyDesc.fixed().setTranslation(0, 0, 0),
      );
      world.createCollider(
        this.rapier.ColliderDesc.heightfield(rows, columns, heights, {
          x: 2400,
          y: 1,
          z: 1800,
        })
          .setFriction(0.92)
          .setRestitution(0),
        terrainBody,
      );
    } else {
      const floor = world.createRigidBody(
        this.rapier.RigidBodyDesc.fixed().setTranslation(0, -0.25, -52),
      );
      world.createCollider(
        this.rapier.ColliderDesc.cuboid(26, 0.25, 65).setFriction(0.94),
        floor,
      );
      for (const x of [-26, 26]) {
        const body = world.createRigidBody(
          this.rapier.RigidBodyDesc.fixed().setTranslation(x, 6, -52),
        );
        world.createCollider(this.rapier.ColliderDesc.cuboid(1.5, 6, 65), body);
      }
      const back = world.createRigidBody(
        this.rapier.RigidBodyDesc.fixed().setTranslation(0, 6, -117),
      );
      world.createCollider(this.rapier.ColliderDesc.cuboid(27.5, 6, 1.5), back);
    }

    const position = this.simulation.state.player;
    this.physicsBody = world.createRigidBody(
      this.rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(
        position.x,
        position.y,
        position.z,
      ),
    );
    this.physicsCollider = world.createCollider(
      this.rapier.ColliderDesc.capsule(0.62, 0.36)
        .setFriction(0.15)
        .setActiveEvents(this.rapier.ActiveEvents.COLLISION_EVENTS),
      this.physicsBody,
    );
    const controller = world.createCharacterController(0.045);
    controller.enableAutostep(0.45, 0.24, false);
    controller.enableSnapToGround(0.28);
    controller.setMaxSlopeClimbAngle((48 * Math.PI) / 180);
    controller.setMinSlopeSlideAngle((54 * Math.PI) / 180);
    controller.setSlideEnabled(true);
    this.physicsController = controller;
  }

  private teleportPhysicsBody(position: Vec3State, region: RegionId) {
    if (this.physicsRegion !== region) {
      this.resetPhysics(region);
      return;
    }
    // Same-region fast travel must retain the Rapier world and its terrain.
    // Repositioning the existing kinematic body avoids rebuilding the full
    // overworld heightfield during city and QA travel.
    this.physicsBody?.setTranslation(position, true);
    this.physicsBody?.setNextKinematicTranslation(position);
  }

  private resolveCharacterMovement(position: Vec3State, desired: Vec3State) {
    const region = this.simulation.state.region;
    const manual = this.resolveWorldMovement(region, position, desired);
    if (
      !this.physicsWorld ||
      !this.physicsBody ||
      !this.physicsCollider ||
      !this.physicsController ||
      this.physicsRegion !== region
    ) {
      return manual;
    }
    try {
      this.physicsBody.setTranslation(position, true);
      this.physicsController.computeColliderMovement(
        this.physicsCollider,
        manual.movement,
      );
      const movement = this.physicsController.computedMovement();
      const grounded =
        this.physicsController.computedGrounded() || manual.grounded;
      const requestedHorizontal = Math.hypot(
        manual.movement.x,
        manual.movement.z,
      );
      const resolvedHorizontal = Math.hypot(movement.x, movement.z);
      const terrainMismatch =
        region === "gloam-coast" &&
        manual.grounded &&
        !manual.hitWall &&
        requestedHorizontal > 1e-4 &&
        manual.movement.y <= requestedHorizontal * 1.1 + 0.08 &&
        resolvedHorizontal < requestedHorizontal * 0.7;
      const resolvedX = terrainMismatch ? manual.movement.x : movement.x;
      const resolvedZ = terrainMismatch ? manual.movement.z : movement.z;
      const exactFloorDelta =
        this.world.heightAt(
          region,
          position.x + resolvedX,
          position.z + resolvedZ,
        ) - position.y;
      const followExactFloor =
        manual.grounded ||
        (grounded &&
          desired.y <= 0 &&
          Math.abs(exactFloorDelta) <= 0.45);
      return {
        movement: {
          x: resolvedX,
          y: followExactFloor ? exactFloorDelta : movement.y,
          z: resolvedZ,
        },
        grounded,
        hitWall:
          manual.hitWall ||
          (!terrainMismatch &&
            requestedHorizontal > 1e-4 &&
            resolvedHorizontal < requestedHorizontal * 0.3),
      };
    } catch {
      return manual;
    }
  }

  private resolveWorldMovement(
    region: RegionId,
    position: Vec3State,
    desired: Vec3State,
  ) {
    const direct = this.world.resolveMovement(region, position, desired);
    if (
      !direct.hitWall ||
      Math.abs(desired.x) < 1e-6 ||
      Math.abs(desired.z) < 1e-6
    ) {
      return direct;
    }

    const xOnly = this.world.resolveMovement(region, position, {
      x: desired.x,
      y: desired.y,
      z: 0,
    });
    const zOnly = this.world.resolveMovement(region, position, {
      x: 0,
      y: desired.y,
      z: desired.z,
    });
    const candidates = [direct, xOnly, zOnly];
    return candidates.reduce((best, candidate) => {
      const bestDistance = Math.hypot(best.movement.x, best.movement.z);
      const candidateDistance = Math.hypot(
        candidate.movement.x,
        candidate.movement.z,
      );
      return candidateDistance > bestDistance ? candidate : best;
    });
  }

  private resolveVehicleMovement(position: Vec3State, desired: Vec3State) {
    const region: RegionId = "gloam-coast";
    const resolved = this.resolveWorldMovement(region, position, desired);
    const nextX = position.x + resolved.movement.x;
    const nextZ = position.z + resolved.movement.z;
    const floorDelta =
      this.world.heightAt(region, nextX, nextZ) - position.y;
    const horizontalDistance = Math.hypot(
      resolved.movement.x,
      resolved.movement.z,
    );
    if (
      floorDelta > 0.45 &&
      floorDelta > horizontalDistance * 1.1 + 0.08
    ) {
      return {
        movement: {
          x: 0,
          y:
            this.world.heightAt(region, position.x, position.z) -
            position.y,
          z: 0,
        },
        grounded: true,
        hitWall: true,
      };
    }
    return {
      movement: {
        x: resolved.movement.x,
        y: floorDelta,
        z: resolved.movement.z,
      },
      grounded: true,
      hitWall: resolved.hitWall,
    };
  }

  private resolveEnemyMovement(
    region: RegionId,
    position: Vec3State,
    desired: Vec3State,
  ) {
    if (region !== this.simulation.state.region) {
      return {
        movement: { x: 0, y: 0, z: 0 },
        grounded: true,
        hitWall: true,
      };
    }
    const resolved = this.resolveCharacterMovement(position, desired);
    this.physicsBody?.setTranslation(this.simulation.state.player, true);
    return resolved;
  }

  private capturePreviousTransforms() {
    const state = this.simulation.state;
    this.previousPlayerPosition = copyPosition(state.player);
    this.previousPlayerYaw = state.playerYaw;
    this.previousVehicleTransforms.clear();
    for (const vehicle of state.vehicles) {
      this.previousVehicleTransforms.set(vehicle.id, {
        position: copyPosition(vehicle.position),
        yaw: vehicle.yaw,
      });
    }
  }

  private resetRenderInterpolation() {
    this.capturePreviousTransforms();
    const state = this.simulation.state;
    this.renderedPlayerPosition.set(
      state.player.x,
      state.player.y,
      state.player.z,
    );
    this.renderedPlayerYaw = state.playerYaw;
  }

  private synchronizeCharacterMotorForTravelMode() {
    const state = this.simulation.state;
    if (this.motorTravelMode === state.travelMode) return;
    this.characterMotor.teleport(state.player);
    this.motorTravelMode = state.travelMode;
  }

  private snapCameraToPlayer() {
    const state = this.simulation.state;
    this.renderedPlayerPosition.set(
      state.player.x,
      state.player.y,
      state.player.z,
    );
    const targetHeight =
      state.travelMode === "horse"
        ? 2.4
        : state.travelMode === "boat"
          ? 1.9
          : 1.6;
    const distance =
      state.travelMode === "boat"
        ? 15
        : state.travelMode === "horse"
          ? 12
          : this.cameraDistance;
    tmpTarget.set(
      state.player.x,
      state.player.y + targetHeight,
      state.player.z,
    );
    this.camera.position.set(
      tmpTarget.x + Math.sin(this.yaw) * Math.cos(this.pitch) * distance,
      tmpTarget.y + 2.1 - Math.sin(this.pitch) * distance,
      tmpTarget.z + Math.cos(this.yaw) * Math.cos(this.pitch) * distance,
    );
    this.camera.lookAt(tmpTarget);
    this.cachedObstructionDistance = Number.POSITIVE_INFINITY;
    this.cameraProbeElapsed = 0;
  }

  private buildPopulationVisuals() {
    for (const actor of this.simulation.state.actors) {
      const visual = buildNpc(actor.role, actor.name);
      this.actorMeshes.set(actor.id, visual);
      this.actorRoot.add(visual);
    }
    for (const animal of this.simulation.state.animals) {
      const visual = buildAnimal(animal.species);
      this.animalMeshes.set(animal.id, visual);
      this.animalRoot.add(visual);
    }
    for (const vehicle of this.simulation.state.vehicles) {
      const visual = vehicle.mode === "horse" ? buildHorse() : buildSailboat();
      this.vehicleMeshes.set(vehicle.id, visual);
      this.vehicleRoot.add(visual);
      if (vehicle.mode === "horse") {
        const rider = buildKnightCharacter();
        rider.name = "mounted-knight";
        rider.scale.setScalar(0.84);
        rider.position.set(0, 1.68, 0.18);
        rider.rotation.x = -0.14;
        visual.add(rider);
      }
    }
  }

  private async loadAuthoredLandmarks() {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const assets = [
      ["cathedral", cathedralAssetUrl],
      ["keep", keepAssetUrl],
      ["port", portAssetUrl],
      ["dungeon", dungeonAssetUrl],
      ["village", villageAssetUrl],
      ["guild", guildHallAssetUrl],
      ["market", marketAssetUrl],
      ["lake", lakeAssetUrl],
    ] as const;
    const results = await Promise.allSettled(
      assets.map(async ([kind, path]) => {
        const gltf = await loader.loadAsync(path);
        this.world.installAuthoredLandmark(kind, gltf.scene);
      }),
    );
    const failed = results.filter((result) => result.status === "rejected");
    if (failed.length > 0) {
      this.callbacks.onNotice(
        `GLOAM-ASSET-03: ${failed.length} authored landmark pack${
          failed.length === 1 ? "" : "s"
        } could not be loaded. Procedural recovery geometry remains active.`,
      );
    }
  }

  beginCampaign() {
    this.input.reset();
    const storage = getBrowserStorage();
    const save = storage ? loadSavedGame(storage) : null;
    if (save) this.simulation.restore(save);
    else this.simulation.begin();
    if (this.simulation.state.region === "gloam-coast") {
      this.simulation.setActiveCells([
        ...this.world.warmDestination(this.simulation.state.player, this.quality),
      ]);
    }
    this.characterMotor.teleport(this.simulation.state.player);
    this.motorTravelMode = this.simulation.state.travelMode;
    this.teleportPhysicsBody(
      this.simulation.state.player,
      this.simulation.state.region,
    );
    this.resetRenderInterpolation();
    this.snapCameraToPlayer();
    this.cinematicTour = false;
    this.idleElapsed = 0;
    this.canvas.focus();
    this.emitSnapshot(true);
  }

  startNewCampaign() {
    this.simulation.resetCampaign();
    this.simulation.setActiveCells([
      ...this.world.warmDestination(this.simulation.state.player, this.quality),
    ]);
    this.characterMotor.teleport(this.simulation.state.player);
    this.motorTravelMode = this.simulation.state.travelMode;
    this.teleportPhysicsBody(this.simulation.state.player, "gloam-coast");
    this.resetRenderInterpolation();
    this.snapCameraToPlayer();
    this.cinematicTour = false;
    this.canvas.focus();
    this.persistSave();
    this.emitSnapshot(true);
  }

  togglePause() {
    this.input.reset();
    const phase = this.simulation.state.phase;
    if (phase === "playing") {
      this.simulation.setPhase("paused");
      if (document.pointerLockElement === this.canvas) document.exitPointerLock();
      this.persistSave();
    } else if (phase === "paused") {
      this.simulation.setPhase("playing");
    }
    this.resetRenderInterpolation();
    this.emitSnapshot(true);
  }

  togglePhotoMode() {
    this.input.reset();
    const phase = this.simulation.state.phase;
    if (phase === "playing") {
      this.simulation.setPhase("photo");
      if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    } else if (phase === "photo") {
      this.simulation.setPhase("playing");
    }
    this.resetRenderInterpolation();
    this.emitSnapshot(true);
  }

  startCinematicTour() {
    this.cinematicTour = true;
    this.tourElapsed = 0;
    this.tourShotIndex = -1;
    this.tourPrewarmedShotIndex = -1;
    this.simulation.setPhase("cinematic");
    this.simulation.state.cinematicLabel = "A kingdom between bell and tide";
    this.updateTour(0);
    this.emitSnapshot(true);
  }

  stopCinematicTour() {
    if (!this.cinematicTour) return;
    this.cinematicTour = false;
    this.simulation.state = createInitialState();
    this.simulation.setPhase("menu");
    this.characterMotor.teleport(this.simulation.state.player);
    this.motorTravelMode = this.simulation.state.travelMode;
    this.teleportPhysicsBody(
      this.simulation.state.player,
      this.simulation.state.region,
    );
    this.resetRenderInterpolation();
    this.snapCameraToPlayer();
    this.markInput();
    this.emitSnapshot(true);
  }

  restart() {
    this.startNewCampaign();
  }

  setQuality(preset: QualityPreset, persist = true) {
    this.quality = createQualitySettings(preset);
    if (persist) this.savePreferences();
    this.applyQuality();
    this.emitSnapshot(true);
  }

  setFeature(feature: GraphicsFeature, enabled: boolean) {
    this.quality = {
      ...this.quality,
      features: { ...this.quality.features, [feature]: enabled },
    };
    this.applyQuality();
    this.emitSnapshot(true);
  }

  purchaseFromVendor(vendorId: string, itemId: string) {
    const result = this.simulation.purchaseFromVendor(vendorId, itemId);
    if (result.purchased) this.persistSave();
    this.emitSnapshot(true);
    return result;
  }

  travelToLocation(id: string) {
    const site = SETTLEMENTS.find((entry) => entry.id === id);
    if (!site) return;
    const arrival =
      site.id === "vesperhold"
        ? { x: -60, z: 336 }
        : {
            x: site.position.x,
            z: site.position.z + Math.min(80, site.radius * 0.55),
          };
    this.simulation.setPhase("playing");
    this.simulation.state.region = "gloam-coast";
    this.simulation.state.currentLocation = site.name;
    this.simulation.state.player = {
      x: arrival.x,
      y: this.world.heightAt("gloam-coast", arrival.x, arrival.z),
      z: arrival.z,
    };
    this.simulation.state.playerVelocity = { x: 0, y: 0, z: 0 };
    this.simulation.state.playerYaw = 0;
    this.simulation.state.travelMode = "foot";
    for (const vehicle of this.simulation.state.vehicles) {
      vehicle.mounted = false;
    }
    this.simulation.setActiveCells([
      ...this.world.warmDestination(this.simulation.state.player, this.quality),
    ]);
    this.characterMotor.teleport(this.simulation.state.player);
    this.motorTravelMode = this.simulation.state.travelMode;
    this.teleportPhysicsBody(this.simulation.state.player, "gloam-coast");
    this.resetRenderInterpolation();
    this.applyEnvironment();
    this.snapCameraToPlayer();
    this.emitSnapshot(true);
  }

  captureFrame() {
    this.renderFrame();
    this.canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `the-gloam-coast-${Date.now()}.png`;
      link.click();
      URL.revokeObjectURL(url);
    }, "image/png");
  }

  setInputBlocked(blocked: boolean) {
    this.inputBlocked = blocked;
    this.input.reset();
    this.pointerDown = false;
    this.rightPointerDown = false;
    this.simulation.setBlocking(false);
    this.resetRenderInterpolation();
    if (blocked && document.pointerLockElement === this.canvas) {
      document.exitPointerLock();
    }
  }

  destroy() {
    if (this.destroyed) return;
    const shouldPersist = this.lifecycle !== "initializing";
    this.destroyed = true;
    this.lifecycle = "destroyed";
    this.performance.rendererState = "destroyed";
    if (shouldPersist) this.persistSave();
    this.suspendAnimationLoop();
    this.timer.dispose();
    this.detachEvents();
    this.input.detach();
    this.world.dispose();
    disposeObject(this.playerRoot);
    disposeObject(this.actorRoot);
    disposeObject(this.animalRoot);
    disposeObject(this.enemyRoot);
    disposeObject(this.vehicleRoot);
    this.physicsWorld?.free();
    this.renderer?.dispose();
  }

  private animate = () => {
    if (this.destroyed || this.lifecycle !== "ready") return;
    this.timer.update();
    const delta = Math.min(this.timer.getDelta(), 0.05);
    const frameMs = delta * 1000;
    this.frameSamples.push(frameMs);
    if (this.frameSamples.length > 240) this.frameSamples.shift();
    this.sampleElapsed += delta;
    this.snapshotElapsed += delta;
    this.saveElapsed += delta;
    this.idleElapsed = (performance.now() - this.lastInputAt) / 1000;

    if (
      this.idleElapsed > 90 &&
      this.simulation.state.phase === "menu" &&
      !this.cinematicTour
    ) {
      this.startCinematicTour();
    }
    if (this.cinematicTour) this.updateTour(delta);

    this.fixedAccumulator += delta;
    while (this.fixedAccumulator >= this.fixedStep) {
      this.fixedUpdate(this.fixedStep);
      this.fixedAccumulator -= this.fixedStep;
    }
    this.updateVisuals(delta);
    this.updateCamera(delta);
    this.renderer.info.reset();
    this.renderFrame();

    if (this.sampleElapsed >= 0.5) {
      const average =
        this.frameSamples.reduce((sum, entry) => sum + entry, 0) /
        Math.max(1, this.frameSamples.length);
      const sorted = [...this.frameSamples].sort((a, b) => a - b);
      const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0;
      this.performance.frameTime = Math.round(average * 10) / 10;
      this.performance.p95FrameTime = Math.round(p95 * 10) / 10;
      this.performance.fps = Math.round(1000 / Math.max(1, average));
      this.performance.drawCalls = this.renderer.info.render.drawCalls;
      this.performance.triangles = this.renderer.info.render.triangles;
      this.performance.renderScale = this.quality.renderScale;
      this.performance.activeCells = this.simulation.state.activeCells.length;
      this.performance.rendererState = this.lifecycle;
      this.sampleElapsed = 0;
      const nextQuality = this.adaptive.update(
        this.quality,
        average,
        this.simulation.state.elapsed,
      );
      if (nextQuality !== this.quality) {
        this.quality = nextQuality;
        this.applyQuality();
      }
    }
    if (this.snapshotElapsed >= 0.25) {
      this.emitSnapshot();
      this.snapshotElapsed = 0;
    }
    if (this.saveElapsed >= 20 && this.simulation.state.phase === "playing") {
      this.persistSave();
      this.saveElapsed = 0;
    }
  };

  private suspendAnimationLoop() {
    if (!this.animationLoopActive) return;
    this.renderer?.setAnimationLoop(null);
    this.animationLoopActive = false;
  }

  private resumeAnimationLoop() {
    if (
      this.animationLoopActive ||
      this.destroyed ||
      this.lifecycle !== "ready" ||
      document.hidden
    ) {
      return;
    }
    this.timer.reset();
    this.fixedAccumulator = 0;
    this.resetRenderInterpolation();
    this.frameSamples.length = 0;
    this.sampleElapsed = 0;
    this.renderer.setAnimationLoop(this.animate);
    this.animationLoopActive = true;
  }

  private fixedUpdate(delta: number) {
    const state = this.simulation.state;
    if (this.inputBlocked) {
      this.input.reset();
      this.resetRenderInterpolation();
      return;
    }
    if (this.input.consume("pause")) {
      this.togglePause();
      return;
    }
    if (this.input.consume("photo")) {
      this.togglePhotoMode();
      return;
    }
    if (this.input.consume("reset")) {
      this.restart();
      return;
    }
    if (state.phase !== "playing") {
      this.input.reset();
      this.resetRenderInterpolation();
      return;
    }
    if (this.physicsRegion !== state.region) {
      this.characterMotor.teleport(state.player);
      this.motorTravelMode = state.travelMode;
      this.resetPhysics(state.region);
      this.applyEnvironment();
      this.resetRenderInterpolation();
      this.snapCameraToPlayer();
    }
    this.synchronizeCharacterMotorForTravelMode();

    this.capturePreviousTransforms();
    if (this.input.consume("interact")) {
      const before = state.region;
      this.simulation.interact();
      if (state.region !== before) {
        this.characterMotor.teleport(state.player);
        this.motorTravelMode = state.travelMode;
        this.resetPhysics(state.region);
        this.applyEnvironment();
        this.resetRenderInterpolation();
        this.snapCameraToPlayer();
        this.persistSave();
      }
    }
    if (this.input.consume("vehicle")) this.simulation.toggleVehicle();
    if (this.input.consume("attack")) {
      this.simulation.facePlayer(this.yaw);
      if (this.simulation.requestAttack(false)) {
        this.attackAnimation = 1;
      }
    }
    if (this.input.consume("heavyAttack")) {
      this.simulation.facePlayer(this.yaw);
      if (this.simulation.requestAttack(true)) {
        this.attackAnimation = 1;
      }
    }
    this.synchronizeCharacterMotorForTravelMode();
    const dodge = this.input.consume("dodge");

    const horizontal =
      Number(this.input.isHeld("right")) - Number(this.input.isHeld("left"));
    const vertical =
      Number(this.input.isHeld("forward")) -
      Number(this.input.isHeld("backward"));
    const length = Math.hypot(horizontal, vertical);
    let headingX = 0;
    let headingZ = 0;
    if (length > 0) {
      const moveX = horizontal / length;
      const moveZ = vertical / length;
      const forwardX = -Math.sin(this.yaw);
      const forwardZ = -Math.cos(this.yaw);
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);
      headingX = rightX * moveX + forwardX * moveZ;
      headingZ = rightZ * moveX + forwardZ * moveZ;
    }

    if (state.travelMode === "foot") {
      const dodging = dodge && this.simulation.notifyDodge();
      const result = this.characterMotor.step(
        {
          headingX,
          headingZ,
          sprint: this.input.isHeld("sprint"),
          jump: this.input.consume("jump"),
          dodge: dodging,
        },
        delta,
      );
      this.simulation.applyCharacterStep(result);
      if (length > 0) {
        this.simulation.rotatePlayer(
          yawFromHeading(headingX, headingZ, state.playerYaw),
          delta,
        );
      }
      this.locomotion +=
        ((length > 0 ? (this.input.isHeld("sprint") ? 1 : 0.63) : 0) -
          this.locomotion) *
        Math.min(1, delta * 12);
    } else {
      this.simulation.moveVehicle(
        headingX,
        headingZ,
        this.input.isHeld("sprint") || this.input.isHeld("boost"),
        delta,
        (position, desired) =>
          this.resolveVehicleMovement(position, desired),
      );
      const speed = Math.hypot(
        state.playerVelocity.x,
        state.playerVelocity.z,
      );
      const speedScale = state.travelMode === "horse" ? 16.5 : 13;
      this.locomotion +=
        (THREE.MathUtils.clamp(speed / speedScale, 0, 1) - this.locomotion) *
        (1 - Math.exp(-8 * delta));
    }
    this.simulation.setBlocking(
      this.rightPointerDown || this.input.isHeld("block"),
    );
    this.physicsBody?.setNextKinematicTranslation(state.player);
    this.physicsWorld?.step();
    const beforeSimulationUpdate = copyPosition(state.player);
    const beforeSimulationRegion = state.region;
    this.simulation.update(delta);
    const teleported =
      beforeSimulationRegion !== state.region ||
      Math.hypot(
        state.player.x - beforeSimulationUpdate.x,
        state.player.y - beforeSimulationUpdate.y,
        state.player.z - beforeSimulationUpdate.z,
      ) > 5;
    if (teleported) {
      this.characterMotor.teleport(state.player);
      this.motorTravelMode = state.travelMode;
      if (state.region === "gloam-coast") {
        this.simulation.setActiveCells([
          ...this.world.warmDestination(state.player, this.quality),
        ]);
      }
      this.teleportPhysicsBody(state.player, state.region);
      this.applyEnvironment();
      this.resetRenderInterpolation();
      this.snapCameraToPlayer();
    }
    this.synchronizeCharacterMotorForTravelMode();
  }

  private updateTour(delta: number) {
    this.tourElapsed =
      (this.tourElapsed + delta) % CINEMATIC_TOUR_DURATION_SECONDS;
    const segment =
      Math.floor(this.tourElapsed / CINEMATIC_TOUR_SHOT_SECONDS) %
      CINEMATIC_TOUR_SHOTS.length;
    const site = CINEMATIC_TOUR_SHOTS[segment];
    if (segment !== this.tourShotIndex) {
      this.tourShotIndex = segment;
      this.tourPrewarmedShotIndex = -1;
      this.world.warmDestination(
        { x: site.x, y: 0, z: site.z },
        this.quality,
      );
      this.simulation.state.cinematicLabel = site.name;
      this.simulation.state.region = "gloam-coast";
      this.simulation.state.player.x = site.x;
      this.simulation.state.player.z = site.z;
      this.simulation.state.player.y = this.world.heightAt(
        "gloam-coast",
        site.x,
        site.z,
      );
      this.resetRenderInterpolation();
    }

    const local = this.tourElapsed % CINEMATIC_TOUR_SHOT_SECONDS;
    if (local >= CINEMATIC_TOUR_SHOT_SECONDS - 4) {
      const nextIndex = (segment + 1) % CINEMATIC_TOUR_SHOTS.length;
      if (nextIndex !== this.tourPrewarmedShotIndex) {
        const next = CINEMATIC_TOUR_SHOTS[nextIndex];
        this.world.warmDestination(
          { x: next.x, y: 0, z: next.z },
          this.quality,
        );
        this.tourPrewarmedShotIndex = nextIndex;
      }
    }
  }

  private visualGroundHeight(
    visual: THREE.Object3D,
    region: RegionId,
    x: number,
    z: number,
  ) {
    const cached = this.visualGroundCache.get(visual);
    if (
      cached &&
      cached.region === region &&
      (cached.x - x) ** 2 + (cached.z - z) ** 2 < 0.16
    ) {
      return cached.height;
    }
    const height = this.world.heightAt(region, x, z);
    this.visualGroundCache.set(visual, { region, x, z, height });
    return height;
  }

  private updateVisuals(delta: number) {
    const state = this.simulation.state;
    const elapsed = state.elapsed + this.tourElapsed;
    const interpolationAlpha = this.cinematicTour
      ? 1
      : THREE.MathUtils.clamp(
          this.fixedAccumulator / this.fixedStep,
          0,
          1,
        );
    this.renderedPlayerPosition.set(
      THREE.MathUtils.lerp(
        this.previousPlayerPosition.x,
        state.player.x,
        interpolationAlpha,
      ),
      THREE.MathUtils.lerp(
        this.previousPlayerPosition.y,
        state.player.y,
        interpolationAlpha,
      ),
      THREE.MathUtils.lerp(
        this.previousPlayerPosition.z,
        state.player.z,
        interpolationAlpha,
      ),
    );
    this.renderedPlayerYaw =
      this.previousPlayerYaw +
      shortestAngleDifference(this.previousPlayerYaw, state.playerYaw) *
        interpolationAlpha;
    this.attackAnimation = Math.max(0, this.attackAnimation - delta * 2.4);
    const activeCells = this.world.update(
      delta,
      elapsed,
      state.player,
      state.region,
      this.quality,
      state.dayTime,
      state.weather === "rain" || state.weather === "storm",
    );
    if (activeCells) this.simulation.setActiveCells(activeCells);

    this.playerRoot.position.set(
      this.renderedPlayerPosition.x,
      this.renderedPlayerPosition.y - PLAYER_VISUAL_OFFSET,
      this.renderedPlayerPosition.z,
    );
    this.playerRoot.rotation.y = this.renderedPlayerYaw;
    const overworldVisible = state.region === "gloam-coast";
    const mountedHorse =
      overworldVisible &&
      state.travelMode === "horse" &&
      state.vehicles.some(
        (vehicle) => vehicle.mode === "horse" && vehicle.mounted,
      );
    this.playerRoot.visible =
      !this.cinematicTour && !mountedHorse;
    if (state.travelMode === "boat") {
      this.playerRoot.visible = !this.cinematicTour;
      this.playerRoot.position.y += 0.45;
    }
    if (this.playerRoot.visible) {
      animateKnight(this.knight, elapsed, this.locomotion, this.attackAnimation);
    }

    const populationRange =
      this.quality.preset === "ultra"
        ? 420
        : this.quality.preset === "high"
          ? 300
          : this.quality.preset === "auto"
            ? 190
            : 150;
    const populationRangeSquared = populationRange * populationRange;
    for (const actor of state.actors) {
      const visual = this.actorMeshes.get(actor.id);
      if (!visual) continue;
      const dx = actor.position.x - state.player.x;
      const dz = actor.position.z - state.player.z;
      visual.visible =
        overworldVisible &&
        actor.active &&
        dx * dx + dz * dz <= populationRangeSquared;
      if (!visual.visible) continue;
      const height = this.visualGroundHeight(
        visual,
        "gloam-coast",
        actor.position.x,
        actor.position.z,
      );
      visual.position.set(actor.position.x, height - PLAYER_VISUAL_OFFSET, actor.position.z);
      visual.rotation.y = actor.yaw;
      animateNpc(visual, elapsed, actor.navigationState === "walking");
      if (actor.navigationState === "walking") {
        visual.position.y += Math.abs(Math.sin(elapsed * 5 + actor.yaw)) * 0.035;
      }
    }
    for (const animal of state.animals) {
      const visual = this.animalMeshes.get(animal.id);
      if (!visual) continue;
      const dx = animal.position.x - state.player.x;
      const dz = animal.position.z - state.player.z;
      visual.visible =
        overworldVisible &&
        animal.active &&
        dx * dx + dz * dz <= populationRangeSquared;
      if (!visual.visible) continue;
      let height =
        this.visualGroundHeight(
          visual,
          "gloam-coast",
          animal.position.x,
          animal.position.z,
        ) - 1.05;
      if (animal.species === "gull") height += 7 + Math.sin(elapsed * 1.8 + animal.phase) * 2;
      visual.position.set(animal.position.x, height, animal.position.z);
      visual.rotation.y = animal.yaw;
      visual.position.y +=
        animal.species === "gull"
          ? 0
          : Math.abs(Math.sin(elapsed * 4.5 + animal.phase)) * 0.03;
    }
    this.syncEnemyVisuals(elapsed);
    for (const vehicle of state.vehicles) {
      const visual = this.vehicleMeshes.get(vehicle.id);
      if (!visual) continue;
      visual.visible = overworldVisible;
      const previous =
        this.previousVehicleTransforms.get(vehicle.id) ??
        ({ position: vehicle.position, yaw: vehicle.yaw } satisfies TransformSnapshot);
      const renderX = THREE.MathUtils.lerp(
        previous.position.x,
        vehicle.position.x,
        interpolationAlpha,
      );
      const renderY = THREE.MathUtils.lerp(
        previous.position.y,
        vehicle.position.y,
        interpolationAlpha,
      );
      const renderZ = THREE.MathUtils.lerp(
        previous.position.z,
        vehicle.position.z,
        interpolationAlpha,
      );
      visual.position.set(renderX, renderY, renderZ);
      visual.rotation.y =
        previous.yaw +
        shortestAngleDifference(previous.yaw, vehicle.yaw) *
          interpolationAlpha;
      if (vehicle.mode === "horse") {
        const rider = visual.getObjectByName("mounted-knight");
        const riderVisible =
          overworldVisible &&
          vehicle.mounted &&
          state.travelMode === "horse";
        if (rider instanceof THREE.Group) {
          rider.visible = riderVisible;
          if (riderVisible) {
            const speed01 = THREE.MathUtils.clamp(
              Math.hypot(vehicle.velocity.x, vehicle.velocity.z) / 16.5,
              0,
              1,
            );
            animateMountedKnight(rider, elapsed, speed01);
          }
        }
        visual.position.y =
          this.visualGroundHeight(visual, "gloam-coast", renderX, renderZ) - 1.05;
        const speed01 = THREE.MathUtils.clamp(
          Math.hypot(vehicle.velocity.x, vehicle.velocity.z) / 16.5,
          0,
          1,
        );
        animateHorse(visual, elapsed, speed01);
        visual.position.y +=
          Math.abs(Math.sin(elapsed * (3.8 + speed01 * 6))) *
          (0.015 + speed01 * 0.065);
      } else {
        visual.position.y = 0.4 + Math.sin(elapsed * 1.7 + vehicle.position.x) * 0.08;
        visual.rotation.z = Math.sin(elapsed * 1.3) * 0.025;
      }
    }
  }

  private syncEnemyVisuals(elapsed: number) {
    if (
      this.simulation.state.enemies.length === 0 &&
      this.enemyMeshes.size === 0
    ) {
      return;
    }
    const activeIds = new Set(this.simulation.state.enemies.map((entry) => entry.id));
    for (const [id, visual] of this.enemyMeshes) {
      if (activeIds.has(id)) continue;
      this.enemyRoot.remove(visual);
      disposeObject(visual);
      this.enemyMeshes.delete(id);
    }
    for (const enemy of this.simulation.state.enemies) {
      let visual = this.enemyMeshes.get(enemy.id);
      if (!visual) {
        visual = buildEnemyModel(enemy.role);
        this.enemyMeshes.set(enemy.id, visual);
        this.enemyRoot.add(visual);
      }
      visual.visible = enemy.active;
      visual.position.set(
        enemy.position.x,
        this.visualGroundHeight(
          visual,
          enemy.region,
          enemy.position.x,
          enemy.position.z,
        ) - PLAYER_VISUAL_OFFSET,
        enemy.position.z,
      );
      visual.rotation.y = enemy.yaw;
      visual.position.y += enemy.stagger > 0 ? Math.sin(elapsed * 42) * 0.06 : 0;
      const scale =
        enemy.role === "hollow-prior"
          ? 1.3 + Math.sin(elapsed * 2.2) * 0.03
          : 1;
      visual.scale.setScalar(scale);
    }
  }

  private updateCamera(delta: number) {
    const state = this.simulation.state;
    const targetHeight =
      state.travelMode === "horse" ? 2.4 : state.travelMode === "boat" ? 1.9 : 1.6;
    const target = tmpTarget.set(
      this.renderedPlayerPosition.x,
      this.renderedPlayerPosition.y + targetHeight,
      this.renderedPlayerPosition.z,
    );
    if (this.cinematicTour) {
      const shotIndex =
        Math.floor(this.tourElapsed / CINEMATIC_TOUR_SHOT_SECONDS) %
        CINEMATIC_TOUR_SHOTS.length;
      const shot = CINEMATIC_TOUR_SHOTS[shotIndex];
      const local = this.tourElapsed % CINEMATIC_TOUR_SHOT_SECONDS;
      const angle = shot.orbitPhase + local * shot.orbitRate;
      const radius = shot.cameraRadius + Math.sin(local * 0.21) * 7;
      this.camera.position.set(
        target.x + Math.sin(angle) * radius,
        target.y + shot.cameraHeight + Math.sin(local * 0.18) * 4,
        target.z + Math.cos(angle) * radius,
      );
      this.camera.lookAt(target);
      return;
    }

    const distance =
      state.travelMode === "boat" ? 15 : state.travelMode === "horse" ? 12 : this.cameraDistance;
    tmpDesired.set(
      target.x + Math.sin(this.yaw) * Math.cos(this.pitch) * distance,
      target.y + 2.1 - Math.sin(this.pitch) * distance,
      target.z + Math.cos(this.yaw) * Math.cos(this.pitch) * distance,
    );
    this.cameraProbeElapsed += delta;
    if (
      this.cameraProbeElapsed >= 1 / 15 ||
      !Number.isFinite(this.cachedObstructionDistance)
    ) {
      this.cachedObstructionDistance = this.cameraObstructionDistance(
        target,
        tmpDesired,
      );
      this.cameraProbeElapsed = 0;
    }
    const obstructionDistance = Math.min(
      distance,
      this.cachedObstructionDistance,
    );
    if (obstructionDistance < distance) {
      tmpDirection.copy(tmpDesired).sub(target).normalize();
      tmpDesired.copy(target).addScaledVector(tmpDirection, Math.max(1.4, obstructionDistance - 0.5));
    }
    const smoothing = 1 - Math.exp(-delta * (obstructionDistance < distance ? 17 : 7.5));
    this.camera.position.lerp(tmpDesired, smoothing);
    this.camera.lookAt(target);
    const speed = Math.hypot(state.playerVelocity.x, state.playerVelocity.z);
    const targetFov = state.travelMode === "foot" ? 58 + Math.min(4, speed * 0.35) : 63 + Math.min(7, speed * 0.4);
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, smoothing);
    this.camera.updateProjectionMatrix();
  }

  private cameraObstructionDistance(target: THREE.Vector3, desired: THREE.Vector3) {
    tmpDirection.copy(desired).sub(target);
    const distance = tmpDirection.length();
    if (distance <= 0.01) return distance;
    tmpDirection.normalize();
    tmpCameraRight.crossVectors(tmpDirection, worldUp).normalize();
    tmpCameraUp.crossVectors(tmpCameraRight, tmpDirection).normalize();
    this.visibleCollisionMeshes.length = 0;
    for (const candidate of this.world.collisionMeshesNear(
      this.simulation.state.region,
      this.simulation.state.player,
    )) {
      if (actuallyVisible(candidate)) {
        this.visibleCollisionMeshes.push(candidate);
      }
    }
    let nearest = distance;
    // Five parallel probes approximate a 0.28 m camera sphere without
    // allocating geometry or coupling the render camera to physics state.
    for (const [horizontal, vertical] of CAMERA_PROBE_OFFSETS) {
      tmpCameraProbeOrigin
        .copy(target)
        .addScaledVector(tmpCameraRight, horizontal)
        .addScaledVector(tmpCameraUp, vertical);
      this.raycaster.set(tmpCameraProbeOrigin, tmpDirection);
      this.raycaster.near = 0.2;
      this.raycaster.far = distance;
      this.cameraHits.length = 0;
      this.raycaster.intersectObjects(
        this.visibleCollisionMeshes,
        false,
        this.cameraHits,
      );
      nearest = Math.min(nearest, this.cameraHits[0]?.distance ?? distance);
    }
    return nearest;
  }

  private hasCombatLineOfSight(origin: Vec3State, target: Vec3State) {
    this.combatOrigin.set(origin.x, origin.y + 1.05, origin.z);
    this.combatTarget.set(target.x, target.y + 1.05, target.z);
    tmpDirection.copy(this.combatTarget).sub(this.combatOrigin);
    const distance = tmpDirection.length();
    if (distance <= 0.35) return true;

    this.world.group.updateWorldMatrix(true, true);
    this.visibleCollisionMeshes.length = 0;
    for (const candidate of this.world.collisionMeshesNear(
      this.simulation.state.region,
      origin,
    )) {
      if (actuallyVisible(candidate)) {
        this.visibleCollisionMeshes.push(candidate);
      }
    }
    tmpDirection.normalize();
    this.combatRaycaster.set(this.combatOrigin, tmpDirection);
    this.combatRaycaster.near = 0.12;
    this.combatRaycaster.far = Math.max(0.12, distance - 0.25);
    this.combatHits.length = 0;
    this.combatRaycaster.intersectObjects(
      this.visibleCollisionMeshes,
      false,
      this.combatHits,
    );
    return this.combatHits.length === 0;
  }

  private renderFrame() {
    if (
      this.photoPipeline &&
      this.simulation.state.phase === "photo" &&
      this.quality.features.depthOfField
    ) {
      this.photoPipeline.render();
    } else if (
      this.pipeline &&
      this.quality.features.ambientDepth
    ) {
      this.pipeline.render();
    } else if (
      this.bloomOnlyPipeline &&
      this.quality.features.bloom
    ) {
      this.bloomOnlyPipeline.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private applyEnvironment() {
    const environment = this.world.environment(this.simulation.state.region);
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.set(environment.sky);
    } else {
      this.scene.background = new THREE.Color(environment.sky);
    }
    if (this.quality.features.fog) {
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.set(environment.fog);
        this.scene.fog.density = environment.fogDensity;
      } else {
        this.scene.fog = new THREE.FogExp2(
          environment.fog,
          environment.fogDensity,
        );
      }
    } else {
      this.scene.fog = null;
    }
    this.renderer.toneMappingExposure =
      this.simulation.state.region !== "gloam-coast"
        ? 0.94
        : this.quality.preset === "performance"
          ? 1.16
          : this.quality.preset === "ultra"
            ? 1.32
            : 1.28;
  }

  private applyQuality() {
    if (!this.renderer) return;
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, this.quality.renderScale),
    );
    this.renderer.shadowMap.enabled = this.quality.shadowSize > 0;
    this.world.setShadowQuality(this.quality.shadowSize);
    if (this.bloomNode) {
      this.bloomNode.strength.value = this.quality.features.bloom
        ? this.quality.preset === "ultra"
          ? 0.34
          : 0.24
        : 0;
      this.bloomNode.radius.value = 0.2;
    }
    if (this.bloomOnlyNode) {
      this.bloomOnlyNode.strength.value = this.quality.features.bloom
        ? this.quality.preset === "ultra"
          ? 0.3
          : 0.2
        : 0;
      this.bloomOnlyNode.radius.value = 0.18;
    }
    if (this.photoBloomNode) {
      this.photoBloomNode.strength.value = this.quality.features.bloom ? 0.22 : 0;
    }
    if (this.ambientDepthStrength) {
      this.ambientDepthStrength.value = this.quality.features.ambientDepth
        ? this.quality.preset === "ultra"
          ? 0.9
          : 0.72
        : 0;
    }
    if (this.ambientOcclusion) {
      this.ambientOcclusion.resolutionScale =
        this.quality.preset === "ultra" ? 0.66 : 0.5;
      this.ambientOcclusion.samples.value =
        this.quality.preset === "ultra" ? 14 : 9;
    }
    this.world.setReflections(this.quality.features.reflections);
    this.applyEnvironment();
    this.resize();
  }

  private persistSave() {
    const storage = getBrowserStorage();
    if (
      !storage ||
      this.simulation.state.phase === "menu" ||
      this.simulation.state.phase === "cinematic"
    ) {
      return;
    }
    const state = this.simulation.state;
    const save: SavedGameV3 = {
      version: 3,
      savedAt: Date.now(),
      region: state.region,
      player: structuredClone(state.player),
      playerYaw: state.playerYaw,
      checkpoint: structuredClone(state.checkpoint),
      quest: structuredClone(state.quest),
      progression: structuredClone(state.progression),
      discoveries: [...state.discoveries],
      vehicles: structuredClone(state.vehicles),
      health: state.health,
      score: state.score,
      elapsed: state.elapsed,
      preferences: {
        preset: this.quality.preset,
        masterVolume: 0.8,
        mouseSensitivity: 1,
      },
    };
    if (!saveGame(storage, save)) return;
    const nativeBridge = window.__GLOAM_NATIVE__;
    if (nativeBridge?.available) {
      const contents = JSON.stringify(save);
      this.nativeSaveWrite = this.nativeSaveWrite
        .catch(() => undefined)
        .then(() => nativeBridge.writeSavedGame("autosave", contents))
        .catch((error) => {
          const message = error instanceof Error ? error.message : String(error);
          this.callbacks.onNotice(`GLOAM-SAVE-02: Native backup failed: ${message}`);
        });
    }
  }

  private async hydrateNativeSave() {
    const nativeBridge = window.__GLOAM_NATIVE__;
    const storage = getBrowserStorage();
    if (!nativeBridge?.available || !storage) return;
    try {
      const contents = await nativeBridge.readSavedGame("autosave");
      if (!contents) return;
      const nativeSave = loadSavedGame({
        getItem: (key: string) => (key === SAVE_KEY ? contents : null),
      });
      if (!nativeSave) {
        this.callbacks.onNotice("GLOAM-SAVE-03: Native save was invalid; local checkpoint retained.");
        return;
      }
      const localSave = loadSavedGame(storage);
      if (!localSave || nativeSave.savedAt > localSave.savedAt) {
        storage.setItem(SAVE_KEY, contents);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.callbacks.onNotice(`GLOAM-SAVE-04: Native save recovery unavailable: ${message}`);
    }
  }

  private savePreferences() {
    const storage = getBrowserStorage();
    if (!storage) return;
    try {
      storage.setItem(
        LEGACY_PREFERENCES_KEY,
        JSON.stringify({ preset: this.quality.preset }),
      );
    } catch {
      // Preference storage may be unavailable in private browsing.
    }
  }

  private resize = () => {
    if (!this.renderer) return;
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  };

  private onPointerMove = (event: PointerEvent) => {
    const phase = this.simulation.state.phase;
    if (this.inputBlocked || (phase !== "playing" && phase !== "photo")) return;
    let movementX = event.movementX;
    let movementY = event.movementY;
    if (document.pointerLockElement !== this.canvas && this.pointerDown) {
      movementX = event.clientX - this.lastPointerX;
      movementY = event.clientY - this.lastPointerY;
      this.lastPointerX = event.clientX;
      this.lastPointerY = event.clientY;
    }
    if (document.pointerLockElement === this.canvas || this.pointerDown) {
      this.yaw -= movementX * 0.0025;
      this.pitch = THREE.MathUtils.clamp(this.pitch - movementY * 0.002, -0.72, 0.36);
      this.markInput();
    }
  };

  private onPointerDown = (event: PointerEvent) => {
    if (this.inputBlocked || this.simulation.state.phase !== "playing") return;
    this.pointerDown = true;
    this.lastPointerX = event.clientX;
    this.lastPointerY = event.clientY;
    this.markInput();
    if (event.button === 0) {
      this.simulation.facePlayer(this.yaw);
      if (this.simulation.requestAttack(event.shiftKey)) {
        this.attackAnimation = 1;
      }
    }
    if (event.button === 2) {
      this.rightPointerDown = true;
      this.simulation.setBlocking(true);
    }
    if (
      document.pointerLockElement !== this.canvas &&
      event.pointerType !== "touch"
    ) {
      this.canvas.requestPointerLock().catch(() => undefined);
    }
  };

  private onPointerUp = (event: PointerEvent) => {
    this.pointerDown = false;
    if (event.button === 2) {
      this.rightPointerDown = false;
      this.simulation.setBlocking(false);
    }
  };

  private onWheel = (event: WheelEvent) => {
    event.preventDefault();
    const phase = this.simulation.state.phase;
    if (this.inputBlocked || (phase !== "playing" && phase !== "photo")) return;
    const capped = THREE.MathUtils.clamp(event.deltaY, -80, 80);
    this.cameraDistance = THREE.MathUtils.clamp(
      this.cameraDistance + capped * 0.014,
      4.5,
      13,
    );
    this.markInput();
  };

  private onContextMenu = (event: Event) => event.preventDefault();

  private onContextLost = (event: Event) => {
    event.preventDefault();
    if (this.destroyed) return;
    this.lifecycle = "lost";
    this.performance.rendererState = "lost";
    this.suspendAnimationLoop();
    this.callbacks.onError(
      "GLOAM-GPU-01: Graphics context lost. Waiting for restoration; campaign simulation is preserved.",
    );
  };

  private onContextRestored = () => {
    if (this.destroyed) return;
    void this.recoverRenderer("WebGL context restored");
  };

  private onCanvasKeyDown = () => this.markInput();

  private onWindowBlur = () => {
    this.suspendAnimationLoop();
    this.input.reset();
    this.pointerDown = false;
    this.rightPointerDown = false;
    this.simulation.setBlocking(false);
  };

  private onWindowFocus = () => {
    if (document.hidden) return;
    this.lastInputAt = performance.now();
    this.resumeAnimationLoop();
  };

  private onVisibilityChange = () => {
    if (document.hidden) {
      this.suspendAnimationLoop();
      this.input.reset();
      this.pointerDown = false;
      this.rightPointerDown = false;
      this.simulation.setBlocking(false);
      return;
    }
    this.lastInputAt = performance.now();
    this.resumeAnimationLoop();
  };

  private onPageHide = () => {
    this.suspendAnimationLoop();
    this.input.reset();
    this.pointerDown = false;
    this.rightPointerDown = false;
    this.simulation.setBlocking(false);
    this.persistSave();
  };

  private onPageShow = () => {
    this.lastInputAt = performance.now();
    this.resumeAnimationLoop();
  };

  private attachEvents() {
    window.addEventListener("resize", this.resize);
    window.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointerup", this.onPointerUp);
    window.addEventListener("keydown", this.onCanvasKeyDown);
    window.addEventListener("blur", this.onWindowBlur);
    window.addEventListener("focus", this.onWindowFocus);
    window.addEventListener("pagehide", this.onPageHide);
    window.addEventListener("pageshow", this.onPageShow);
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    this.canvas.addEventListener("pointerdown", this.onPointerDown);
    this.canvas.addEventListener("wheel", this.onWheel, { passive: false });
    this.canvas.addEventListener("contextmenu", this.onContextMenu);
    this.canvas.addEventListener("webglcontextlost", this.onContextLost);
    this.canvas.addEventListener("webglcontextrestored", this.onContextRestored);
  }

  private detachEvents() {
    window.removeEventListener("resize", this.resize);
    window.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("pointerup", this.onPointerUp);
    window.removeEventListener("keydown", this.onCanvasKeyDown);
    window.removeEventListener("blur", this.onWindowBlur);
    window.removeEventListener("focus", this.onWindowFocus);
    window.removeEventListener("pagehide", this.onPageHide);
    window.removeEventListener("pageshow", this.onPageShow);
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    this.canvas.removeEventListener("wheel", this.onWheel);
    this.canvas.removeEventListener("contextmenu", this.onContextMenu);
    this.canvas.removeEventListener("webglcontextlost", this.onContextLost);
    this.canvas.removeEventListener("webglcontextrestored", this.onContextRestored);
  }

  private markInput() {
    this.lastInputAt = performance.now();
    if (this.cinematicTour) this.stopCinematicTour();
  }

  private emitSnapshot(force = false) {
    if ((!force && this.destroyed) || !this.callbacks) return;
    const state = structuredClone(this.simulation.state);
    const snapshot: GameSnapshot = {
      ...state,
      quality: {
        ...this.quality,
        features: { ...this.quality.features },
      },
      performance: { ...this.performance },
    };
    this.callbacks.onSnapshot(snapshot);
  }
}

// Keep the original public name as a compatibility alias for the React shell
// and any saved local demo integrations.
export { GloamCoastEngine as FracturedRealmsEngine };
