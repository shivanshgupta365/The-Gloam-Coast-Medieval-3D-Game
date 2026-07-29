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
import { CharacterMotor, yawFromHeading } from "./character-motor";
import {
  animateKnight,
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
  LEGACY_PREFERENCES_KEY,
  loadSavedGame,
  migrateLegacyPreferences,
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
  SavedGameV2,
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

function disposeObject(root: THREE.Object3D) {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh || object instanceof THREE.Points)) return;
    object.geometry?.dispose();
    const materials = Array.isArray(object.material)
      ? object.material
      : [object.material];
    for (const material of materials) material.dispose();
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
  private readonly raycaster = new THREE.Raycaster();
  private readonly characterMotor: CharacterMotor;

  private rapier: RapierModule | null = null;
  private physicsWorld: RapierWorld | null = null;
  private physicsBody: RapierRigidBody | null = null;
  private physicsCollider: RapierCollider | null = null;
  private physicsController: RapierCharacterController | null = null;
  private physicsRegion: RegionId | null = null;

  private fixedAccumulator = 0;
  private readonly fixedStep = 1 / 60;
  private yaw = 0;
  private pitch = -0.22;
  private cameraDistance = 9.4;
  private pointerDown = false;
  private rightPointerDown = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private inputBlocked = false;
  private destroyed = false;
  private recovering = false;
  private attackAnimation = 0;
  private locomotion = 0;
  private frameSamples: number[] = [];
  private sampleElapsed = 0;
  private snapshotElapsed = 0;
  private saveElapsed = 0;
  private cinematicTour = false;
  private tourElapsed = 0;
  private idleElapsed = 0;
  private lastInputAt = performance.now();

  private constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    const preferences =
      typeof localStorage === "undefined"
        ? { preset: "auto" as QualityPreset }
        : migrateLegacyPreferences(localStorage.getItem(LEGACY_PREFERENCES_KEY));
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
      const [backend] = await Promise.all([
        this.initializeRenderer(false),
        this.initializePhysics(this.simulation.state.region),
      ]);
      this.performance.backend = backend;
      this.performance.rendererState = "ready";
      this.lifecycle = "ready";
      this.world.update(
        0,
        0,
        this.simulation.state.player,
        this.simulation.state.region,
        this.quality,
        this.simulation.state.dayTime,
        false,
      );
      await this.loadAuthoredLandmarks();
      this.input.attach(window);
      this.attachEvents();
      this.applyEnvironment();
      this.resize();
      this.renderer.setAnimationLoop(this.animate);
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
    renderer.toneMappingExposure = 1.12;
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
    this.renderer?.setAnimationLoop(null);
    try {
      this.renderer?.dispose();
      const backend = await this.initializeRenderer(true);
      this.performance.backend = backend;
      this.lifecycle = "ready";
      this.performance.rendererState = "ready";
      this.resize();
      this.renderer.setAnimationLoop(this.animate);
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
      const rows = 38;
      const columns = 50;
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

  private resolveCharacterMovement(position: Vec3State, desired: Vec3State) {
    const region = this.simulation.state.region;
    const manual = this.world.resolveMovement(region, position, desired);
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
      return {
        movement: { x: movement.x, y: movement.y, z: movement.z },
        grounded,
        hitWall:
          manual.hitWall ||
          this.physicsController.numComputedCollisions() > (grounded ? 1 : 0),
      };
    } catch {
      return manual;
    }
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
        rider.scale.setScalar(0.92);
        rider.position.set(0, 1.45, 0.12);
        rider.rotation.x = -0.08;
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
    const save =
      typeof localStorage === "undefined" ? null : loadSavedGame(localStorage);
    if (save) this.simulation.restore(save);
    else this.simulation.begin();
    this.characterMotor.teleport(this.simulation.state.player);
    if (this.physicsRegion !== this.simulation.state.region) {
      this.resetPhysics(this.simulation.state.region);
    }
    this.cinematicTour = false;
    this.idleElapsed = 0;
    this.canvas.focus();
    this.emitSnapshot(true);
  }

  startNewCampaign() {
    this.simulation.resetCampaign();
    this.characterMotor.teleport(this.simulation.state.player);
    this.resetPhysics("gloam-coast");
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
    this.emitSnapshot(true);
  }

  startCinematicTour() {
    this.cinematicTour = true;
    this.tourElapsed = 0;
    this.simulation.setPhase("cinematic");
    this.simulation.state.cinematicLabel = "A kingdom between bell and tide";
    this.emitSnapshot(true);
  }

  stopCinematicTour() {
    if (!this.cinematicTour) return;
    this.cinematicTour = false;
    this.simulation.state = createInitialState();
    this.simulation.setPhase("menu");
    this.characterMotor.teleport(this.simulation.state.player);
    this.markInput();
    this.emitSnapshot(true);
  }

  restart() {
    this.startNewCampaign();
  }

  setQuality(preset: QualityPreset) {
    this.quality = createQualitySettings(preset);
    this.savePreferences();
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

  travelToLocation(id: string) {
    const site = SETTLEMENTS.find((entry) => entry.id === id);
    if (!site) return;
    this.simulation.setPhase("playing");
    this.simulation.state.region = "gloam-coast";
    this.simulation.state.player = {
      x: site.position.x,
      y: this.world.heightAt("gloam-coast", site.position.x, site.position.z),
      z: site.position.z + Math.min(80, site.radius * 0.55),
    };
    this.simulation.state.playerYaw = 0;
    this.simulation.state.travelMode = "foot";
    this.characterMotor.teleport(this.simulation.state.player);
    this.resetPhysics("gloam-coast");
    this.emitSnapshot(true);
  }

  captureFrame() {
    this.renderFrame();
    this.canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `dreamer-gloam-coast-${Date.now()}.png`;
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
    this.renderer?.setAnimationLoop(null);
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
      if (nextQuality.renderScale !== this.quality.renderScale) {
        this.quality = nextQuality;
        this.applyQuality();
      }
    }
    if (this.snapshotElapsed >= 0.12) {
      this.emitSnapshot();
      this.snapshotElapsed = 0;
    }
    if (this.saveElapsed >= 20 && this.simulation.state.phase === "playing") {
      this.persistSave();
      this.saveElapsed = 0;
    }
  };

  private fixedUpdate(delta: number) {
    const state = this.simulation.state;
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
    if (this.inputBlocked || state.phase !== "playing") {
      this.input.reset();
      return;
    }
    if (this.physicsRegion !== state.region) {
      this.characterMotor.teleport(state.player);
      this.resetPhysics(state.region);
      this.applyEnvironment();
    }

    if (this.input.consume("interact")) {
      const before = state.region;
      this.simulation.interact();
      if (state.region !== before) {
        this.characterMotor.teleport(state.player);
        this.resetPhysics(state.region);
        this.applyEnvironment();
        this.persistSave();
      }
    }
    if (this.input.consume("vehicle")) this.simulation.toggleVehicle();
    if (this.input.consume("attack") && this.simulation.requestAttack(false)) {
      this.attackAnimation = 1;
    }
    if (this.input.consume("block")) {
      this.simulation.setBlocking(!this.rightPointerDown);
    }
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
          this.world.resolveMovement("gloam-coast", position, desired),
      );
      this.locomotion = length > 0 ? 1 : 0;
    }
    this.simulation.setBlocking(this.rightPointerDown);
    this.physicsBody?.setNextKinematicTranslation(state.player);
    this.physicsWorld?.step();
    this.simulation.update(delta);
  }

  private updateTour(delta: number) {
    this.tourElapsed = (this.tourElapsed + delta) % 90;
    const tour = [
      { name: "Vesperhold · Cathedral Ward", x: 0, z: 250 },
      { name: "Greyhaven · Salt Piers", x: -760, z: 455 },
      { name: "Dunmere · Fever Market", x: -300, z: -165 },
      { name: "Saint Orla's Reach · Quarantine Chain", x: 760, z: 450 },
      { name: "Blackthorn · Cliff Keep", x: 650, z: -470 },
    ];
    const segment = Math.floor(this.tourElapsed / 18) % tour.length;
    const site = tour[segment];
    this.simulation.state.cinematicLabel = site.name;
    this.simulation.state.region = "gloam-coast";
    this.simulation.state.player.x = site.x;
    this.simulation.state.player.z = site.z;
    this.simulation.state.player.y = this.world.heightAt("gloam-coast", site.x, site.z);
  }

  private updateVisuals(delta: number) {
    const state = this.simulation.state;
    const elapsed = state.elapsed + this.tourElapsed;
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
    this.simulation.setActiveCells(activeCells);

    this.playerRoot.position.set(
      state.player.x,
      state.player.y - PLAYER_VISUAL_OFFSET,
      state.player.z,
    );
    this.playerRoot.rotation.y = state.playerYaw;
    const mounted = state.travelMode === "horse";
    this.playerRoot.visible =
      !this.cinematicTour && (!mounted || state.region !== "gloam-coast");
    if (state.travelMode === "boat") {
      this.playerRoot.visible = !this.cinematicTour;
      this.playerRoot.position.y += 0.45;
    }
    animateKnight(this.knight, elapsed, this.locomotion, this.attackAnimation);

    const overworldVisible = state.region === "gloam-coast";
    for (const actor of state.actors) {
      const visual = this.actorMeshes.get(actor.id);
      if (!visual) continue;
      visual.visible = overworldVisible && actor.active;
      if (!visual.visible) continue;
      const height = this.world.heightAt("gloam-coast", actor.position.x, actor.position.z);
      visual.position.set(actor.position.x, height - PLAYER_VISUAL_OFFSET, actor.position.z);
      visual.rotation.y = actor.yaw;
      if (actor.navigationState === "walking") {
        visual.position.y += Math.abs(Math.sin(elapsed * 5 + actor.yaw)) * 0.035;
      }
    }
    for (const animal of state.animals) {
      const visual = this.animalMeshes.get(animal.id);
      if (!visual) continue;
      visual.visible = overworldVisible && animal.active;
      if (!visual.visible) continue;
      let height = this.world.heightAt("gloam-coast", animal.position.x, animal.position.z) - 1.05;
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
      visual.position.set(vehicle.position.x, vehicle.position.y, vehicle.position.z);
      visual.rotation.y = vehicle.yaw;
      if (vehicle.mode === "horse") {
        visual.position.y =
          this.world.heightAt("gloam-coast", vehicle.position.x, vehicle.position.z) - 1.05;
        visual.position.y += Math.abs(Math.sin(elapsed * 5.5)) * (vehicle.mounted ? 0.08 : 0.015);
      } else {
        visual.position.y = 0.4 + Math.sin(elapsed * 1.7 + vehicle.position.x) * 0.08;
        visual.rotation.z = Math.sin(elapsed * 1.3) * 0.025;
      }
    }
    const environment = this.world.environment(state.region);
    if (this.quality.features.fog) {
      this.scene.fog = new THREE.FogExp2(environment.fog, environment.fogDensity);
    } else {
      this.scene.fog = null;
    }
    this.scene.background = new THREE.Color(environment.sky);
    this.renderer.toneMappingExposure =
      this.quality.preset === "performance" ? 0.98 : state.region === "gloam-coast" ? 1.12 : 0.9;
  }

  private syncEnemyVisuals(elapsed: number) {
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
        this.world.heightAt(enemy.region, enemy.position.x, enemy.position.z) - PLAYER_VISUAL_OFFSET,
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
      state.travelMode === "horse" ? 2.4 : state.travelMode === "boat" ? 1.9 : 1.45;
    const target = tmpTarget.set(
      state.player.x,
      state.player.y + targetHeight,
      state.player.z,
    );
    if (this.cinematicTour) {
      const local = this.tourElapsed % 18;
      const angle = local * 0.11 + Math.floor(this.tourElapsed / 18);
      const radius = 52 + Math.sin(local * 0.21) * 12;
      this.camera.position.set(
        target.x + Math.sin(angle) * radius,
        target.y + 18 + Math.sin(local * 0.18) * 6,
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
    const obstructionDistance = this.cameraObstructionDistance(target, tmpDesired);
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
    this.raycaster.set(target, tmpDirection);
    this.raycaster.near = 0.2;
    this.raycaster.far = distance;
    const candidates = this.world.collisionMeshes.filter(actuallyVisible);
    const hits = this.raycaster.intersectObjects(candidates, false);
    return hits[0]?.distance ?? distance;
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
    this.scene.background = new THREE.Color(environment.sky);
    this.scene.fog = this.quality.features.fog
      ? new THREE.FogExp2(environment.fog, environment.fogDensity)
      : null;
  }

  private applyQuality() {
    if (!this.renderer) return;
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, this.quality.renderScale),
    );
    this.renderer.shadowMap.enabled = this.quality.shadowSize > 0;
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
    if (
      typeof localStorage === "undefined" ||
      this.simulation.state.phase === "menu" ||
      this.simulation.state.phase === "cinematic"
    ) {
      return;
    }
    const state = this.simulation.state;
    const save: SavedGameV2 = {
      version: 2,
      savedAt: Date.now(),
      region: state.region,
      player: structuredClone(state.player),
      playerYaw: state.playerYaw,
      checkpoint: structuredClone(state.checkpoint),
      quest: structuredClone(state.quest),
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
    saveGame(localStorage, save);
  }

  private savePreferences() {
    if (typeof localStorage === "undefined") return;
    try {
      localStorage.setItem(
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
    if (event.button === 0 && this.simulation.requestAttack(false)) {
      this.attackAnimation = 1;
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
    this.renderer.setAnimationLoop(null);
    this.callbacks.onError(
      "GLOAM-GPU-01: Graphics context lost. Waiting for restoration; campaign simulation is preserved.",
    );
  };

  private onContextRestored = () => {
    if (this.destroyed) return;
    void this.recoverRenderer("WebGL context restored");
  };

  private onCanvasKeyDown = () => this.markInput();

  private attachEvents() {
    window.addEventListener("resize", this.resize);
    window.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointerup", this.onPointerUp);
    window.addEventListener("keydown", this.onCanvasKeyDown);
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
