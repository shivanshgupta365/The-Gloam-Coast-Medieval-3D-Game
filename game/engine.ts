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
import {
  NEON_GATES,
  PORTAL_POSITIONS,
  VERDANT_TARGETS,
  GameSimulation,
} from "./simulation";
import { InputController } from "./input";
import {
  buildRealismWorld,
  realismTerrainHeight,
  type RealismWorldRuntime,
} from "./realism-world";
import {
  animateEnemy,
  animatePlayer,
  animateWildlife,
  buildEnemy as buildEnemyCharacter,
  buildPlayer as buildPlayerCharacter,
  buildWildlife as buildWildlifeCharacter,
} from "./character-models";
import {
  AdaptiveQualityController,
  createQualitySettings,
  emptyPerformance,
} from "./quality";
import type {
  EngineCallbacks,
  GameSnapshot,
  GraphicsFeature,
  GraphicsSettings,
  PerformanceSnapshot,
  QualityPreset,
  RealmId,
} from "./types";

type RapierModule = typeof import("@dimforge/rapier3d-compat");
type RapierWorld = import("@dimforge/rapier3d-compat").World;
type RapierRigidBody = import("@dimforge/rapier3d-compat").RigidBody;

interface AnimatedMesh {
  object: THREE.Object3D;
  kind: "float" | "spin" | "pulse" | "orbit" | "drone" | "wildlife";
  baseY: number;
  speed: number;
  offset: number;
}

interface QualityStorage {
  preset?: QualityPreset;
}

const REALM_LABELS: Record<RealmId, string> = {
  hub: "DREAMFORGE",
  verdant: "LUCID EARTH · REALISM",
  ashen: "ASHEN CROWN",
  neon: "NEON RIFT",
  finale: "CONVERGENCE",
};

const tmpVector = new THREE.Vector3();
const PLAYER_VISUAL_FLOOR_OFFSET = 0.95;

function seededRandom(seed: number) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function disposeObject(root: THREE.Object3D) {
  const textures = new Set<THREE.Texture>();
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const material = mesh.material as
      | THREE.Material
      | THREE.Material[]
      | undefined;
    const materials = Array.isArray(material) ? material : material ? [material] : [];
    for (const entry of materials) {
      for (const value of Object.values(entry)) {
        if (value instanceof THREE.Texture) textures.add(value);
      }
      entry.dispose();
    }
  });
  textures.forEach((texture) => texture.dispose());
}

function standardMaterial(
  color: THREE.ColorRepresentation,
  options: {
    emissive?: THREE.ColorRepresentation;
    emissiveIntensity?: number;
    metalness?: number;
    roughness?: number;
    transparent?: boolean;
    opacity?: number;
    side?: THREE.Side;
  } = {},
) {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 0,
    metalness: options.metalness ?? 0.1,
    roughness: options.roughness ?? 0.65,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
    ...(options.side === undefined ? {} : { side: options.side }),
  });
}

export class FracturedRealmsEngine {
  private canvas: HTMLCanvasElement;
  private callbacks: EngineCallbacks;
  private renderer!: THREE.WebGPURenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(58, 1, 0.08, 500);
  private timer = new THREE.Timer();
  private pipeline: THREE.RenderPipeline | null = null;
  private photoPipeline: THREE.RenderPipeline | null = null;
  private bloomNode: ReturnType<typeof bloom> | null = null;
  private photoBloomNode: ReturnType<typeof bloom> | null = null;
  private ambientDepthStrength: { value: number } | null = null;
  private ambientOcclusion: {
    resolutionScale: number;
    radius: { value: number };
    distanceFallOff: { value: number };
    thickness: { value: number };
    samples: { value: number };
  } | null = null;
  private simulation = new GameSimulation();
  private input = new InputController();
  private quality: GraphicsSettings;
  private performance: PerformanceSnapshot = emptyPerformance();
  private adaptive = new AdaptiveQualityController();
  private worldRoot = new THREE.Group();
  private player = new THREE.Group();
  private playerCharacter!: THREE.Group;
  private vehicle = new THREE.Group();
  private realismWorld: RealismWorldRuntime | null = null;
  private enemyMeshes = new Map<string, THREE.Group>();
  private animated: AnimatedMesh[] = [];
  private currentRealm: RealmId | null = null;
  private fixedAccumulator = 0;
  private readonly fixedStep = 1 / 60;
  private yaw = 0;
  private pitch = -0.24;
  private cameraDistance = 8.5;
  private pointerDown = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private frameSamples: number[] = [];
  private sampleElapsed = 0;
  private snapshotElapsed = 0;
  private finaleElapsed = 0;
  private cinematicTour = false;
  private tourElapsed = 0;
  private idleElapsed = 0;
  private lastInputAt = performance.now();
  private rapier: RapierModule | null = null;
  private physicsWorld: RapierWorld | null = null;
  private physicsBody: RapierRigidBody | null = null;
  private attackAnimation = 0;
  private inputBlocked = false;
  private destroyed = false;

  private constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    const saved = this.loadPreferences();
    this.quality = createQualitySettings(saved.preset ?? "auto");
    this.scene.add(this.worldRoot, this.player, this.vehicle);
    this.playerCharacter = this.buildPlayer();
    this.player.add(this.playerCharacter);
    this.vehicle.add(this.buildVehicle());
    this.vehicle.visible = false;
  }

  static async create(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    const engine = new FracturedRealmsEngine(canvas, callbacks);
    await engine.initialize();
    return engine;
  }

  private async initialize() {
    try {
      this.timer.connect(document);
      const [backend] = await Promise.all([
        this.initializeRenderer(),
        this.initializePhysics(),
      ]);
      this.performance.backend = backend;
      this.input.attach(window);
      this.attachEvents();
      this.buildRealm("hub");
      this.resize();
      this.renderer.setAnimationLoop(this.animate);
      this.callbacks.onReady(backend);
      this.emitSnapshot(true);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown initialization error";
      this.callbacks.onError(
        `The Dreamforge could not initialize: ${message}. Try Performance mode or reload the page.`,
      );
      throw error;
    }
  }

  private async initializeRenderer(): Promise<PerformanceSnapshot["backend"]> {
    let renderer = new THREE.WebGPURenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    try {
      await renderer.init();
    } catch {
      renderer.dispose();
      renderer = new THREE.WebGPURenderer({
        canvas: this.canvas,
        antialias: true,
        forceWebGL: true,
      });
      await renderer.init();
    }
    this.renderer = renderer;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x02030a, 1);

    const backendName =
      (this.renderer as unknown as { backend?: { constructor?: { name?: string } } })
        .backend?.constructor?.name ?? "";
    const backend: PerformanceSnapshot["backend"] =
      backendName.toLowerCase().includes("webgpu") ? "WebGPU" : "WebGL 2";
    const device = (
      this.renderer as unknown as {
        backend?: { device?: { lost?: Promise<{ message?: string }> } };
      }
    ).backend?.device;
    void device?.lost?.then((info) => {
      if (this.destroyed) return;
      this.renderer.setAnimationLoop(null);
      this.callbacks.onError(
        `The ${backend} graphics device was lost${info.message ? `: ${info.message}` : ""}. Reload safely to rebuild the realm.`,
      );
    });

    try {
      const scenePass = pass(this.scene, this.camera);
      scenePass.setMRT(
        mrt({
          output,
          normal: normalView,
        }),
      );
      const sceneColor = scenePass.getTextureNode("output");
      const sceneNormal = scenePass.getTextureNode("normal");
      const sceneDepth = scenePass.getTextureNode("depth");
      const ambientOcclusion = ao(sceneDepth, sceneNormal, this.camera);
      ambientOcclusion.resolutionScale = 0.5;
      ambientOcclusion.radius.value = 0.34;
      ambientOcclusion.distanceFallOff.value = 0.82;
      ambientOcclusion.thickness.value = 1.25;
      ambientOcclusion.samples.value = 12;
      const ambientDepthStrength = uniform(1);
      const ambientFactor = float(1)
        .sub(ambientDepthStrength)
        .add(ambientOcclusion.getTextureNode().r.mul(ambientDepthStrength));
      const shadedColor = sceneColor.mul(vec4(vec3(ambientFactor), 1));
      this.bloomNode = bloom(shadedColor, 0.48, 0.22, 0.84);
      this.pipeline = new THREE.RenderPipeline(this.renderer);
      this.pipeline.outputNode = shadedColor.add(this.bloomNode);
      const viewZ = perspectiveDepthToViewZ(
        sceneDepth,
        float(this.camera.near),
        float(this.camera.far),
      );
      const photoDepth = nodeObject(
        dof(shadedColor, viewZ, 8.5, 4.2, 1.25),
      ) as unknown as typeof shadedColor;
      this.photoBloomNode = bloom(photoDepth, 0.34, 0.18, 0.82);
      this.photoPipeline = new THREE.RenderPipeline(this.renderer);
      this.photoPipeline.outputNode = photoDepth.add(this.photoBloomNode);
      this.ambientDepthStrength = ambientDepthStrength as unknown as {
        value: number;
      };
      this.ambientOcclusion = ambientOcclusion as unknown as {
        resolutionScale: number;
        radius: { value: number };
        distanceFallOff: { value: number };
        thickness: { value: number };
        samples: { value: number };
      };
    } catch {
      this.pipeline = null;
      this.photoPipeline = null;
      this.bloomNode = null;
      this.photoBloomNode = null;
      this.ambientDepthStrength = null;
      this.ambientOcclusion = null;
    }

    this.applyQuality();
    return backend;
  }

  private async initializePhysics() {
    try {
      const rapier = await import("@dimforge/rapier3d-compat");
      await rapier.init();
      this.rapier = rapier;
      this.resetPhysics();
    } catch (error) {
      console.warn("Rapier physics fallback active", error);
    }
  }

  private resetPhysics() {
    if (!this.rapier) return;
    this.physicsWorld?.free();
    this.physicsWorld = new this.rapier.World({ x: 0, y: -9.81, z: 0 });
    const ground = this.physicsWorld.createRigidBody(
      this.rapier.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0),
    );
    this.physicsWorld.createCollider(
      this.rapier.ColliderDesc.cuboid(80, 0.5, 130)
        .setFriction(0.9)
        .setRestitution(0),
      ground,
    );
    this.physicsBody = this.physicsWorld.createRigidBody(
      this.rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(
        this.simulation.state.player.x,
        this.simulation.state.player.y,
        this.simulation.state.player.z,
      ),
    );
    this.physicsWorld.createCollider(
      this.rapier.ColliderDesc.capsule(0.65, 0.38),
      this.physicsBody,
    );
  }

  beginCampaign() {
    this.input.reset();
    this.simulation.begin();
    this.cinematicTour = false;
    this.idleElapsed = 0;
    this.canvas.focus();
    this.emitSnapshot(true);
  }

  togglePause() {
    this.input.reset();
    const phase = this.simulation.state.phase;
    if (phase === "playing") {
      this.simulation.setPhase("paused");
      if (document.pointerLockElement === this.canvas) {
        document.exitPointerLock();
      }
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
      if (document.pointerLockElement === this.canvas) {
        document.exitPointerLock();
      }
    } else if (phase === "photo") {
      this.simulation.setPhase("playing");
    }
    this.emitSnapshot(true);
  }

  startCinematicTour() {
    this.cinematicTour = true;
    this.tourElapsed = 0;
    this.simulation.setPhase("cinematic");
    this.simulation.state.cinematicLabel = "Director tour";
    this.emitSnapshot(true);
  }

  stopCinematicTour() {
    if (!this.cinematicTour) return;
    this.cinematicTour = false;
    this.simulation.setPhase("menu");
    this.buildRealm("hub");
    this.emitSnapshot(true);
  }

  restart() {
    this.input.reset();
    this.simulation.resetCampaign();
    this.buildRealm("hub");
    this.emitSnapshot(true);
  }

  setQuality(preset: QualityPreset) {
    this.quality = createQualitySettings(preset);
    this.savePreferences();
    this.applyQuality();
    this.rebuildParticlesIfNeeded();
    this.emitSnapshot(true);
  }

  setFeature(feature: GraphicsFeature, enabled: boolean) {
    this.quality = {
      ...this.quality,
      features: { ...this.quality.features, [feature]: enabled },
    };
    this.applyQuality();
    if (feature === "particles") this.rebuildParticlesIfNeeded();
    this.emitSnapshot(true);
  }

  jumpToRealm(realm: RealmId) {
    this.input.reset();
    this.simulation.setPhase("playing");
    this.simulation.enterRealm(realm, true);
    this.buildRealm(realm);
    this.emitSnapshot(true);
  }

  captureFrame() {
    this.renderFrame();
    this.canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `dreamer-${this.simulation.state.realm}-${Date.now()}.png`;
      link.click();
      URL.revokeObjectURL(url);
    }, "image/png");
  }

  setInputBlocked(blocked: boolean) {
    this.inputBlocked = blocked;
    this.input.reset();
    this.pointerDown = false;
    if (blocked && document.pointerLockElement === this.canvas) {
      document.exitPointerLock();
    }
  }

  destroy() {
    this.destroyed = true;
    this.renderer.setAnimationLoop(null);
    this.timer.dispose();
    this.detachEvents();
    this.input.detach();
    disposeObject(this.worldRoot);
    disposeObject(this.player);
    disposeObject(this.vehicle);
    this.physicsWorld?.free();
    this.renderer.dispose();
  }

  private animate = () => {
    if (this.destroyed) return;
    this.timer.update();
    const rawDelta = Math.min(this.timer.getDelta(), 0.05);
    this.frameSamples.push(rawDelta * 1000);
    if (this.frameSamples.length > 120) this.frameSamples.shift();
    this.sampleElapsed += rawDelta;
    this.snapshotElapsed += rawDelta;
    this.idleElapsed = (performance.now() - this.lastInputAt) / 1000;

    if (
      this.idleElapsed > 60 &&
      this.simulation.state.phase === "menu" &&
      !this.cinematicTour
    ) {
      this.startCinematicTour();
    }

    if (this.cinematicTour) this.updateTour(rawDelta);

    this.fixedAccumulator += rawDelta;
    while (this.fixedAccumulator >= this.fixedStep) {
      this.fixedUpdate(this.fixedStep);
      this.fixedAccumulator -= this.fixedStep;
    }

    this.updateVisuals(rawDelta);
    this.updateCamera(rawDelta);

    this.renderer.info.reset();
    this.renderFrame();

    if (this.sampleElapsed >= 0.5) {
      const avg =
        this.frameSamples.reduce((sum, sample) => sum + sample, 0) /
        Math.max(1, this.frameSamples.length);
      this.performance.frameTime = Math.round(avg * 10) / 10;
      this.performance.fps = Math.round(1000 / Math.max(1, avg));
      this.performance.drawCalls = this.renderer.info.render.drawCalls;
      this.performance.triangles = this.renderer.info.render.triangles;
      this.performance.renderScale = this.quality.renderScale;
      this.sampleElapsed = 0;

      const nextQuality = this.adaptive.update(
        this.quality,
        avg,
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
  };

  private renderFrame() {
    if (
      this.photoPipeline &&
      this.simulation.state.phase === "photo" &&
      this.quality.features.depthOfField
    ) {
      this.photoPipeline.render();
    } else if (
      this.pipeline &&
      (this.quality.features.bloom || this.quality.features.ambientDepth)
    ) {
      this.pipeline.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private fixedUpdate(delta: number) {
    const state = this.simulation.state;
    if (this.inputBlocked) {
      if (state.phase === "playing") this.simulation.update(delta);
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

    if (
      state.realm === "finale" &&
      state.phase === "cinematic" &&
      !this.cinematicTour
    ) {
      this.finaleElapsed += delta;
      if (this.finaleElapsed > 13) {
        state.phase = "results";
        state.objective = "The Dreamforge remembers";
        state.prompt = "Your run is complete";
        const savedBest = Number(localStorage.getItem("dreamer-best-score") ?? 0);
        if (state.score > savedBest) {
          localStorage.setItem("dreamer-best-score", String(state.score));
        }
      }
      return;
    }

    if (state.phase !== "playing") {
      this.input.reset();
      return;
    }

    if (this.currentRealm !== state.realm) this.buildRealm(state.realm);

    if (this.input.consume("interact")) this.simulation.interact();
    if (this.input.consume("vehicle")) this.simulation.toggleVehicle();
    if (this.input.consume("attack")) {
      this.simulation.attack(false);
      this.attackAnimation = 1;
    }
    if (this.input.consume("pulse")) this.simulation.attack(true);

    const horizontal =
      Number(this.input.isHeld("right")) - Number(this.input.isHeld("left"));
    const vertical =
      Number(this.input.isHeld("forward")) -
      Number(this.input.isHeld("backward"));

    if (state.inVehicle) {
      this.simulation.drive(
        horizontal,
        this.input.isHeld("sprint") || this.input.isHeld("boost"),
        delta,
      );
    } else if (horizontal !== 0 || vertical !== 0) {
      const length = Math.hypot(horizontal, vertical);
      const moveX = horizontal / length;
      const moveZ = vertical / length;
      const forwardX = -Math.sin(this.yaw);
      const forwardZ = -Math.cos(this.yaw);
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);
      const dx = rightX * moveX + forwardX * moveZ;
      const dz = rightZ * moveX + forwardZ * moveZ;
      this.simulation.move(
        dx,
        dz,
        delta,
        this.input.isHeld("sprint"),
      );
      this.simulation.rotatePlayer(Math.atan2(dx, dz));
    }

    state.player.y = this.floorHeight(
      state.realm,
      state.player.x,
      state.player.z,
    );
    this.physicsBody?.setNextKinematicTranslation(state.player);
    this.physicsWorld?.step();
    this.simulation.update(delta);

    if (this.currentRealm !== state.realm) this.buildRealm(state.realm);

  }

  private updateTour(delta: number) {
    this.tourElapsed += delta;
    const segment = Math.floor(this.tourElapsed / 15) % 4;
    const realms: RealmId[] = ["hub", "verdant", "ashen", "neon"];
    const targetRealm = realms[segment];
    if (this.currentRealm !== targetRealm) {
      this.simulation.state.realm = targetRealm;
      this.simulation.state.cinematicLabel = REALM_LABELS[targetRealm];
      this.buildRealm(targetRealm);
    }
    if (this.tourElapsed >= 60) {
      this.tourElapsed = 0;
    }
  }

  private updateVisuals(delta: number) {
    const elapsed = this.simulation.state.elapsed + this.tourElapsed;
    const state = this.simulation.state;
    this.attackAnimation = Math.max(0, this.attackAnimation - delta * 3.2);
    this.realismWorld?.update(delta, elapsed);
    this.player.position.set(
      state.player.x,
      state.player.y - PLAYER_VISUAL_FLOOR_OFFSET,
      state.player.z,
    );
    this.player.rotation.y = state.playerYaw;
    this.player.visible = state.realm !== "neon" || !state.inVehicle;
    const locomotion =
      state.phase === "playing" &&
      !state.inVehicle &&
      (this.input.isHeld("forward") ||
        this.input.isHeld("backward") ||
        this.input.isHeld("left") ||
        this.input.isHeld("right"))
        ? this.input.isHeld("sprint")
          ? 1
          : 0.64
        : 0;
    animatePlayer(this.playerCharacter, elapsed, {
      locomotion,
      attack: this.attackAnimation,
    });

    this.vehicle.visible = state.realm === "neon";
    this.vehicle.position.set(
      state.player.x,
      state.inVehicle ? state.player.y + 0.25 : 0.7,
      state.inVehicle ? state.player.z : 8,
    );
    if (state.inVehicle) {
      this.vehicle.rotation.z =
        (Number(this.input.isHeld("left")) -
          Number(this.input.isHeld("right"))) *
        0.16;
      this.vehicle.rotation.x =
        Math.sin(elapsed * 7) * 0.012 -
        Math.min(0.08, state.vehicleSpeed / 500);
    }

    for (const entry of this.animated) {
      const t = elapsed * entry.speed + entry.offset;
      if (entry.kind === "float") {
        entry.object.position.y = entry.baseY + Math.sin(t) * 0.45;
        entry.object.rotation.y += delta * entry.speed * 0.35;
      } else if (entry.kind === "spin") {
        entry.object.rotation.z += delta * entry.speed;
        entry.object.rotation.y += delta * entry.speed * 0.24;
      } else if (entry.kind === "pulse") {
        const scale = 1 + Math.sin(t) * 0.08;
        entry.object.scale.setScalar(scale);
        entry.object.rotation.y += delta * 0.4;
      } else if (entry.kind === "orbit") {
        entry.object.position.x = Math.cos(t) * 8;
        entry.object.position.z = Math.sin(t) * 8;
        entry.object.position.y = entry.baseY + Math.sin(t * 1.7) * 2;
      } else if (entry.kind === "drone") {
        entry.object.position.y = entry.baseY + Math.sin(t * 2) * 1.2;
        entry.object.position.x += Math.sin(t) * delta * 0.8;
        entry.object.rotation.y += delta * 1.8;
      } else {
        animateWildlife(entry.object, elapsed + entry.offset);
        entry.object.position.x += Math.cos(t) * delta * 1.8;
        entry.object.position.z += Math.sin(t * 0.8) * delta * 1.2;
        entry.object.rotation.y = -t;
      }
    }

    for (const enemy of state.enemies) {
      let mesh = this.enemyMeshes.get(enemy.id);
      if (!mesh && state.realm === "ashen") {
        mesh = this.buildEnemy(enemy.isBoss);
        this.enemyMeshes.set(enemy.id, mesh);
        this.worldRoot.add(mesh);
      }
      if (!mesh) continue;
      mesh.visible = enemy.active;
      mesh.position.set(enemy.position.x, enemy.position.y, enemy.position.z);
      mesh.lookAt(state.player.x, enemy.position.y, state.player.z);
      animateEnemy(mesh, elapsed);
      const core = mesh.getObjectByName("core") as THREE.Mesh | undefined;
      if (core) {
        core.scale.setScalar(
          0.88 + Math.sin(elapsed * (enemy.isBoss ? 4 : 7)) * 0.12,
        );
      }
    }

    if (state.realm === "finale") {
      this.worldRoot.rotation.y += delta * 0.035;
      this.renderer.toneMappingExposure =
        1.15 + Math.sin(this.finaleElapsed * 0.5) * 0.16;
    } else if (state.realm === "verdant") {
      this.renderer.toneMappingExposure =
        this.quality.preset === "performance" ? 1.08 : 1.24;
    } else {
      this.renderer.toneMappingExposure =
        this.quality.preset === "performance" ? 1 : 1.08;
    }
  }

  private updateCamera(delta: number) {
    const state = this.simulation.state;
    const target = tmpVector.set(
      state.player.x,
      state.player.y + (state.inVehicle ? 1.4 : 1.25),
      state.player.z,
    );

    if (this.cinematicTour || state.realm === "finale") {
      const time = this.tourElapsed + this.finaleElapsed;
      const radius = state.realm === "neon" ? 18 : 15;
      this.camera.position.set(
        target.x + Math.sin(time * 0.18) * radius,
        target.y + 7 + Math.sin(time * 0.31) * 2,
        target.z + Math.cos(time * 0.18) * radius,
      );
      this.camera.lookAt(target);
      return;
    }

    const distance = state.inVehicle ? 12 : this.cameraDistance;
    const desired = new THREE.Vector3(
      target.x + Math.sin(this.yaw) * Math.cos(this.pitch) * distance,
      target.y + 2.2 - Math.sin(this.pitch) * distance,
      target.z + Math.cos(this.yaw) * Math.cos(this.pitch) * distance,
    );
    const smoothing = 1 - Math.exp(-delta * (state.inVehicle ? 4.5 : 8));
    this.camera.position.lerp(desired, smoothing);
    this.camera.lookAt(target);
    this.camera.fov = THREE.MathUtils.lerp(
      this.camera.fov,
      state.inVehicle ? 63 + state.vehicleSpeed * 0.12 : 58,
      smoothing,
    );
    this.camera.updateProjectionMatrix();
  }

  private buildRealm(realm: RealmId) {
    this.realismWorld = null;
    disposeObject(this.worldRoot);
    this.scene.remove(this.worldRoot);
    this.worldRoot = new THREE.Group();
    this.scene.add(this.worldRoot);
    this.animated = [];
    this.enemyMeshes.clear();
    this.currentRealm = realm;
    this.finaleElapsed = 0;
    this.resetPhysics();

    if (realm === "hub" || realm === "finale") this.buildHub(realm === "finale");
    else if (realm === "verdant") this.buildVerdant();
    else if (realm === "ashen") this.buildAshen();
    else this.buildNeon();

    if (!this.quality.features.fog) this.scene.fog = null;
    this.applyQuality();
  }

  private addBaseLighting(
    sky: THREE.ColorRepresentation,
    ground: THREE.ColorRepresentation,
    intensity = 2.4,
  ) {
    const hemisphere = new THREE.HemisphereLight(sky, ground, intensity);
    this.worldRoot.add(hemisphere);
    const sun = new THREE.DirectionalLight(0xffffff, intensity * 1.65);
    sun.position.set(18, 34, 14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(
      this.quality.shadowSize,
      this.quality.shadowSize,
    );
    sun.shadow.camera.left = -44;
    sun.shadow.camera.right = 44;
    sun.shadow.camera.top = 44;
    sun.shadow.camera.bottom = -44;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 110;
    sun.shadow.bias = -0.0006;
    this.worldRoot.add(sun);
  }

  private buildHub(finale: boolean) {
    this.scene.background = new THREE.Color(finale ? 0x08031a : 0x02040d);
    this.scene.fog = new THREE.FogExp2(
      finale ? 0x17052e : 0x050817,
      finale ? 0.012 : 0.018,
    );
    this.addBaseLighting(0x737cff, 0x09051a, 2.15);
    this.worldRoot.add(this.buildSky(0x100737, 0x010208));
    this.worldRoot.add(this.buildStars(finale ? 1200 : 700, 68, 0xa8b9ff));

    const dais = new THREE.Mesh(
      new THREE.CylinderGeometry(25, 29, 1.1, 64),
      standardMaterial(0x11152d, {
        metalness: 0.72,
        roughness: 0.28,
      }),
    );
    dais.receiveShadow = true;
    dais.position.y = -0.55;
    this.worldRoot.add(dais);

    for (let index = 0; index < 6; index += 1) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(4.5 + index * 3.6, 0.045, 8, 128),
        standardMaterial(index % 2 ? 0x65d9ff : 0xa75cff, {
          emissive: index % 2 ? 0x188cff : 0x7722ff,
          emissiveIntensity: finale ? 7 : 3.2,
          metalness: 0.4,
          roughness: 0.25,
        }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.03;
      this.worldRoot.add(ring);
      this.animated.push({
        object: ring,
        kind: "spin",
        baseY: 0,
        speed: (index % 2 ? -1 : 1) * (0.05 + index * 0.015),
        offset: index,
      });
    }

    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(finale ? 3.4 : 2.4, 2),
      standardMaterial(finale ? 0xffd4ff : 0x8fdcff, {
        emissive: finale ? 0xff20d6 : 0x207cff,
        emissiveIntensity: finale ? 9 : 5.5,
        metalness: 0.35,
        roughness: 0.1,
        transparent: true,
        opacity: 0.86,
      }),
    );
    crystal.position.y = finale ? 8 : 5;
    crystal.castShadow = true;
    this.worldRoot.add(crystal);
    this.animated.push({
      object: crystal,
      kind: "float",
      baseY: crystal.position.y,
      speed: finale ? 1.3 : 0.9,
      offset: 0,
    });

    const portalData = [
      { id: "verdant" as const, color: 0x6dff9a, accent: 0x0a7f4d },
      { id: "ashen" as const, color: 0xff6a45, accent: 0x7c102d },
      { id: "neon" as const, color: 0x58d9ff, accent: 0x4522e8 },
    ];
    for (const [index, portal] of portalData.entries()) {
      const position = PORTAL_POSITIONS[portal.id];
      const portalGroup = this.buildPortal(
        portal.color,
        portal.accent,
        this.simulation.state.completedRealms.includes(portal.id) || finale,
      );
      portalGroup.position.set(position.x, 4.2, position.z);
      portalGroup.rotation.y =
        Math.atan2(-position.x, -position.z) + Math.PI;
      this.worldRoot.add(portalGroup);
      this.animated.push({
        object: portalGroup,
        kind: "pulse",
        baseY: 4.2,
        speed: 1.2,
        offset: index * 1.8,
      });
    }

    for (let index = 0; index < 12; index += 1) {
      const angle = (index / 12) * Math.PI * 2;
      const column = new THREE.Mesh(
        new THREE.CylinderGeometry(0.5, 0.9, 11, 8),
        standardMaterial(0x101534, {
          emissive: index % 3 === 0 ? 0x281665 : 0x000000,
          emissiveIntensity: 2,
          metalness: 0.65,
          roughness: 0.4,
        }),
      );
      column.position.set(Math.cos(angle) * 32, 5.1, Math.sin(angle) * 32);
      column.rotation.z = Math.sin(angle * 3) * 0.08;
      column.castShadow = true;
      this.worldRoot.add(column);
    }

    if (finale) {
      const colors = [0x6dff9a, 0xff5a58, 0x58d9ff];
      for (let index = 0; index < 3; index += 1) {
        const moon = new THREE.Mesh(
          new THREE.IcosahedronGeometry(1.2, 2),
          standardMaterial(colors[index], {
            emissive: colors[index],
            emissiveIntensity: 7,
            roughness: 0.2,
          }),
        );
        moon.position.y = 7 + index * 1.2;
        this.worldRoot.add(moon);
        this.animated.push({
          object: moon,
          kind: "orbit",
          baseY: 6 + index * 1.5,
          speed: 0.36 + index * 0.08,
          offset: (index / 3) * Math.PI * 2,
        });
      }
    }
  }

  private buildVerdant() {
    this.scene.background = new THREE.Color(0x9bc3d1);
    this.scene.fog = new THREE.FogExp2(0xc4d9d5, 0.0072);
    this.realismWorld = buildRealismWorld(this.quality);
    this.worldRoot.add(this.realismWorld.group);

    for (const [index, target] of VERDANT_TARGETS.entries()) {
      const beacon = this.buildBeacon(index);
      beacon.position.set(
        target.x,
        this.floorHeight("verdant", target.x, target.z) + 2.4,
        target.z,
      );
      this.worldRoot.add(beacon);
      this.animated.push({
        object: beacon,
        kind: "float",
        baseY: beacon.position.y,
        speed: 0.8 + index * 0.16,
        offset: index * 2,
      });
    }

    for (let index = 0; index < 11; index += 1) {
      const bird = this.buildWildlife(index % 3 === 0 ? 0xfff4d1 : 0x243532);
      bird.position.set(
        -28 + index * 5.4,
        13 + (index % 4) * 1.5,
        -12 - index * 3.1,
      );
      this.worldRoot.add(bird);
      this.animated.push({
        object: bird,
        kind: "wildlife",
        baseY: bird.position.y,
        speed: 0.22 + index * 0.018,
        offset: index,
      });
    }

    this.worldRoot.add(
      this.buildParticleField(
        Math.floor(this.quality.particleBudget * 0.72),
        58,
        0xf0ffd0,
        0.085,
      ),
    );
  }

  private buildAshen() {
    this.scene.background = new THREE.Color(0x10080c);
    this.scene.fog = new THREE.FogExp2(0x2c1114, 0.018);
    this.addBaseLighting(0xff9c78, 0x1b0a0e, 1.75);
    this.worldRoot.add(this.buildSky(0x3f1720, 0x080508));
    this.worldRoot.add(this.buildStars(260, 70, 0xffa278));

    const ground = new THREE.Mesh(
      new THREE.CylinderGeometry(48, 52, 1.4, 64),
      standardMaterial(0x241417, {
        metalness: 0.2,
        roughness: 0.95,
      }),
    );
    ground.position.y = -0.7;
    ground.receiveShadow = true;
    this.worldRoot.add(ground);

    for (let ringIndex = 0; ringIndex < 5; ringIndex += 1) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(7 + ringIndex * 7, 0.08, 8, 96),
        standardMaterial(0x59212a, {
          emissive: 0x4c0e1d,
          emissiveIntensity: 1.5,
          metalness: 0.7,
          roughness: 0.4,
        }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.02;
      this.worldRoot.add(ring);
    }

    for (let index = 0; index < 10; index += 1) {
      const angle = (index / 10) * Math.PI * 2;
      const radius = index % 2 ? 36 : 42;
      const tower = this.buildTower(index);
      tower.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
      tower.rotation.y = -angle;
      this.worldRoot.add(tower);
    }

    for (const [index, position] of [
      [-12, -2],
      [12, -2],
      [-12, -24],
      [12, -24],
    ].entries()) {
      const [x, z] = position;
      const brazier = this.buildBrazier(index);
      brazier.position.set(x, 0, z);
      this.worldRoot.add(brazier);
    }

    for (const enemy of this.simulation.state.enemies) {
      const mesh = this.buildEnemy(enemy.isBoss);
      mesh.position.set(enemy.position.x, enemy.position.y, enemy.position.z);
      this.enemyMeshes.set(enemy.id, mesh);
      this.worldRoot.add(mesh);
    }

    const embers = this.buildParticleField(
      Math.floor(this.quality.particleBudget * 0.78),
      46,
      0xff5b33,
      0.16,
    );
    embers.position.y = 5;
    this.worldRoot.add(embers);
  }

  private buildNeon() {
    this.scene.background = new THREE.Color(0x01020a);
    this.scene.fog = new THREE.FogExp2(0x07103a, 0.012);
    this.addBaseLighting(0x667bff, 0x020310, 1.9);
    this.worldRoot.add(this.buildSky(0x101d5c, 0x010106));
    this.worldRoot.add(this.buildStars(900, 95, 0x7aa8ff));

    const road = new THREE.Mesh(
      new THREE.BoxGeometry(25, 0.7, 230),
      standardMaterial(0x080b1e, {
        metalness: 0.86,
        roughness: 0.23,
      }),
    );
    road.position.set(0, -0.35, -88);
    road.receiveShadow = true;
    this.worldRoot.add(road);

    for (let index = 0; index < 46; index += 1) {
      const z = 10 - index * 5;
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(index % 4 === 0 ? 18 : 7, 0.06, 0.18),
        standardMaterial(index % 2 ? 0x17d7ff : 0x9d4dff, {
          emissive: index % 2 ? 0x17a8ff : 0x7d24ff,
          emissiveIntensity: 6,
          metalness: 0.35,
          roughness: 0.15,
        }),
      );
      panel.position.set(0, 0.05, z);
      this.worldRoot.add(panel);
    }

    const random = seededRandom(4096);
    for (let index = 0; index < 44; index += 1) {
      const z = 12 - index * 5.6;
      for (const side of [-1, 1]) {
        const column = new THREE.Mesh(
          new THREE.BoxGeometry(
            1.2 + random() * 1.4,
            7 + random() * 15,
            1.2 + random(),
          ),
          standardMaterial(0x080e2f, {
            emissive: index % 3 ? 0x06113f : 0x28115c,
            emissiveIntensity: 1.7,
            metalness: 0.78,
            roughness: 0.28,
          }),
        );
        column.position.set(
          side * (15 + random() * 14),
          column.geometry.parameters.height / 2 - 0.2,
          z,
        );
        column.castShadow = true;
        this.worldRoot.add(column);
      }
    }

    for (const [index, gate] of NEON_GATES.entries()) {
      const group = new THREE.Group();
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(4.6, 0.22, 12, 64),
        standardMaterial(index % 2 ? 0xff4dff : 0x3ee7ff, {
          emissive: index % 2 ? 0xd20aff : 0x00bfff,
          emissiveIntensity: 8,
          metalness: 0.45,
          roughness: 0.12,
        }),
      );
      group.add(ring);
      group.position.set(gate.x, 5.1, gate.z);
      this.worldRoot.add(group);
      this.animated.push({
        object: group,
        kind: "spin",
        baseY: 5.1,
        speed: index % 2 ? -0.55 : 0.55,
        offset: index,
      });
    }

    for (let index = 0; index < 9; index += 1) {
      const drone = this.buildDrone(index);
      drone.position.set(
        index % 2 ? -10 : 10,
        5 + (index % 3) * 2,
        -20 - index * 18,
      );
      this.worldRoot.add(drone);
      this.animated.push({
        object: drone,
        kind: "drone",
        baseY: drone.position.y,
        speed: 0.7 + index * 0.08,
        offset: index,
      });
    }

    const tunnel = new THREE.Mesh(
      new THREE.TorusGeometry(9, 1.2, 16, 96),
      standardMaterial(0xffffff, {
        emissive: 0xb846ff,
        emissiveIntensity: 10,
        metalness: 0.2,
        roughness: 0.08,
        transparent: true,
        opacity: 0.86,
      }),
    );
    tunnel.position.set(0, 6, -190);
    this.worldRoot.add(tunnel);
    this.animated.push({
      object: tunnel,
      kind: "pulse",
      baseY: 6,
      speed: 2.2,
      offset: 0,
    });

    this.worldRoot.add(
      this.buildParticleField(
        this.quality.particleBudget,
        74,
        0x5d8cff,
        0.1,
      ),
    );
  }

  private buildPlayer() {
    return buildPlayerCharacter();
  }

  private buildVehicle() {
    const group = new THREE.Group();
    const shell = standardMaterial(0x101633, {
      metalness: 0.85,
      roughness: 0.18,
    });
    const glow = standardMaterial(0xe7f8ff, {
      emissive: 0x1d90ff,
      emissiveIntensity: 8,
      metalness: 0.25,
      roughness: 0.08,
    });
    const hull = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.75, 2.5, 8, 18),
      shell,
    );
    hull.rotation.x = Math.PI / 2;
    hull.castShadow = true;
    const wing = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.16, 1.1), shell);
    wing.position.z = 0.3;
    wing.castShadow = true;
    const engineLeft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.23, 0.46, 1.5, 16),
      glow,
    );
    engineLeft.rotation.x = Math.PI / 2;
    engineLeft.position.set(-1.55, 0, 0.5);
    const engineRight = engineLeft.clone();
    engineRight.position.x = 1.55;
    group.add(hull, wing, engineLeft, engineRight);
    return group;
  }

  private buildPortal(
    color: THREE.ColorRepresentation,
    accent: THREE.ColorRepresentation,
    restored: boolean,
  ) {
    const group = new THREE.Group();
    const outer = new THREE.Mesh(
      new THREE.TorusGeometry(3.25, 0.28, 18, 80),
      standardMaterial(color, {
        emissive: color,
        emissiveIntensity: restored ? 7 : 3.8,
        metalness: 0.52,
        roughness: 0.16,
      }),
    );
    const inner = new THREE.Mesh(
      new THREE.CircleGeometry(2.94, 64),
      standardMaterial(accent, {
        emissive: accent,
        emissiveIntensity: restored ? 5 : 2.8,
        transparent: true,
        opacity: 0.42,
        metalness: 0.25,
        roughness: 0.2,
        side: THREE.DoubleSide,
      }),
    );
    const crown = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.52, 1),
      standardMaterial(color, {
        emissive: color,
        emissiveIntensity: 6,
        roughness: 0.18,
      }),
    );
    crown.position.y = 4.1;
    group.add(outer, inner, crown);
    return group;
  }

  private buildBeacon(index: number) {
    const group = new THREE.Group();
    const colors = [0x75ffb1, 0xe6ff7a, 0x63d9ff];
    const color = colors[index % colors.length];
    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.3, 2),
      standardMaterial(color, {
        emissive: color,
        emissiveIntensity: 5,
        metalness: 0.25,
        roughness: 0.15,
        transparent: true,
        opacity: 0.9,
      }),
    );
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(2, 0.09, 10, 64),
      standardMaterial(color, {
        emissive: color,
        emissiveIntensity: 6,
        roughness: 0.15,
      }),
    );
    ring.rotation.x = Math.PI / 2;
    group.add(crystal, ring);
    return group;
  }

  private buildWildlife(color: THREE.ColorRepresentation) {
    return buildWildlifeCharacter(color);
  }

  private buildTower(index: number) {
    const group = new THREE.Group();
    const stone = standardMaterial(index % 2 ? 0x26161d : 0x301a22, {
      metalness: 0.12,
      roughness: 0.88,
    });
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(2.2, 2.8, 12 + (index % 3) * 4, 8),
      stone,
    );
    base.position.y = 6 + (index % 3) * 2;
    base.castShadow = true;
    const crown = new THREE.Mesh(
      new THREE.ConeGeometry(3.1, 4.2, 8),
      standardMaterial(0x190c12, {
        emissive: 0x3a0714,
        emissiveIntensity: 1.6,
        roughness: 0.72,
      }),
    );
    crown.position.y = 14 + (index % 3) * 4;
    crown.castShadow = true;
    group.add(base, crown);
    return group;
  }

  private buildBrazier(index: number) {
    const group = new THREE.Group();
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 0.9, 2.4, 8),
      standardMaterial(0x2b1a1d, {
        metalness: 0.7,
        roughness: 0.32,
      }),
    );
    base.position.y = 1.2;
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.58, 1.8, 12),
      standardMaterial(0xffc56b, {
        emissive: 0xff3c0c,
        emissiveIntensity: 7,
        transparent: true,
        opacity: 0.82,
        roughness: 0.16,
      }),
    );
    flame.position.y = 3.1;
    const light = new THREE.PointLight(0xff5522, 14, 19, 2);
    light.position.y = 3.2;
    group.add(base, flame, light);
    this.animated.push({
      object: flame,
      kind: "pulse",
      baseY: 3.1,
      speed: 4.5,
      offset: index,
    });
    return group;
  }

  private buildEnemy(boss: boolean) {
    return buildEnemyCharacter(boss);
  }

  private buildDrone(index: number) {
    const group = new THREE.Group();
    const shell = standardMaterial(0x0b1230, {
      metalness: 0.9,
      roughness: 0.18,
    });
    const glow = standardMaterial(index % 2 ? 0xff5cff : 0x62e9ff, {
      emissive: index % 2 ? 0xff14cc : 0x10b8ff,
      emissiveIntensity: 7,
      roughness: 0.1,
    });
    const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.75, 1), shell);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.25, 0.1, 8, 32),
      glow,
    );
    ring.rotation.x = Math.PI / 2;
    group.add(body, ring);
    return group;
  }

  private buildSky(top: number, bottom: number) {
    const geometry = new THREE.SphereGeometry(180, 32, 18);
    const positions = geometry.attributes.position;
    const colors: number[] = [];
    const topColor = new THREE.Color(top);
    const bottomColor = new THREE.Color(bottom);
    for (let index = 0; index < positions.count; index += 1) {
      const amount = THREE.MathUtils.clamp(
        (positions.getY(index) / 180 + 1) / 2,
        0,
        1,
      );
      const color = bottomColor.clone().lerp(topColor, amount);
      colors.push(color.r, color.g, color.b);
    }
    geometry.setAttribute(
      "color",
      new THREE.Float32BufferAttribute(colors, 3),
    );
    return new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    );
  }

  private buildStars(
    count: number,
    radius: number,
    color: THREE.ColorRepresentation,
  ) {
    const random = seededRandom(count * 91 + radius);
    const positions = new Float32Array(count * 3);
    for (let index = 0; index < count; index += 1) {
      const theta = random() * Math.PI * 2;
      const phi = Math.acos(2 * random() - 1);
      const r = radius * (0.7 + random() * 0.3);
      positions[index * 3] = Math.sin(phi) * Math.cos(theta) * r;
      positions[index * 3 + 1] =
        Math.abs(Math.cos(phi) * r) * 0.75 + 2;
      positions[index * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        color,
        size: 0.17,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
        fog: false,
      }),
    );
  }

  private buildParticleField(
    count: number,
    radius: number,
    color: THREE.ColorRepresentation,
    size: number,
  ) {
    const random = seededRandom(count * 13 + Math.floor(radius));
    const positions = new Float32Array(count * 3);
    for (let index = 0; index < count; index += 1) {
      positions[index * 3] = (random() - 0.5) * radius * 2;
      positions[index * 3 + 1] = random() * 18 + 0.6;
      positions[index * 3 + 2] = (random() - 0.5) * radius * 2;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const points = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        color,
        size,
        transparent: true,
        opacity: this.quality.features.particles ? 0.78 : 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.animated.push({
      object: points,
      kind: "spin",
      baseY: 0,
      speed: 0.025,
      offset: 0,
    });
    return points;
  }

  private floorHeight(realm: RealmId, x: number, z: number) {
    if (realm === "verdant") {
      return realismTerrainHeight(x, z) + 1.05;
    }
    return realm === "neon" ? 1 : 1.05;
  }

  private applyQuality() {
    if (!this.renderer) return;
    const pixelRatio = Math.min(
      window.devicePixelRatio || 1,
      this.quality.renderScale,
    );
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.shadowMap.enabled = true;
    if (this.bloomNode) {
      this.bloomNode.strength.value = this.quality.features.bloom
        ? this.currentRealm === "verdant"
          ? this.quality.preset === "ultra"
            ? 0.38
            : 0.28
          : this.quality.preset === "ultra"
            ? 0.62
            : 0.44
        : 0;
      this.bloomNode.radius.value =
        this.quality.preset === "performance" ? 0.12 : 0.22;
    }
    if (this.photoBloomNode) {
      this.photoBloomNode.strength.value = this.quality.features.bloom
        ? this.currentRealm === "verdant"
          ? 0.2
          : 0.32
        : 0;
      this.photoBloomNode.radius.value = 0.18;
    }
    if (this.ambientDepthStrength) {
      this.ambientDepthStrength.value = this.quality.features.ambientDepth
        ? this.quality.preset === "ultra"
          ? 0.92
          : 0.74
        : 0;
    }
    if (this.ambientOcclusion) {
      this.ambientOcclusion.resolutionScale =
        this.quality.preset === "ultra" ? 0.66 : 0.5;
      this.ambientOcclusion.samples.value =
        this.quality.preset === "ultra" ? 16 : 10;
      this.ambientOcclusion.radius.value =
        this.currentRealm === "verdant" ? 0.42 : 0.3;
    }
    this.realismWorld?.setReflections(this.quality.features.reflections);
    if (this.quality.features.fog) {
      if (!this.scene.fog) {
        this.scene.fog = new THREE.FogExp2(0x050817, 0.012);
      }
    } else {
      this.scene.fog = null;
    }
    this.resize();
  }

  private rebuildParticlesIfNeeded() {
    if (this.currentRealm) this.buildRealm(this.currentRealm);
  }

  private resize = () => {
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  };

  private onPointerMove = (event: PointerEvent) => {
    const phase = this.simulation.state.phase;
    if (this.inputBlocked || (phase !== "playing" && phase !== "photo")) {
      return;
    }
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
      this.pitch = THREE.MathUtils.clamp(
        this.pitch - movementY * 0.002,
        -0.7,
        0.38,
      );
      this.markInput();
    }
  };

  private onPointerDown = (event: PointerEvent) => {
    if (this.inputBlocked || this.simulation.state.phase !== "playing") return;
    this.pointerDown = true;
    this.lastPointerX = event.clientX;
    this.lastPointerY = event.clientY;
    this.markInput();
    if (event.button === 0 && this.simulation.state.realm === "ashen") {
      this.simulation.attack(false);
      this.attackAnimation = 1;
    }
    if (
      document.pointerLockElement !== this.canvas &&
      event.pointerType !== "touch"
    ) {
      this.canvas.requestPointerLock().catch(() => undefined);
    }
  };

  private onPointerUp = () => {
    this.pointerDown = false;
  };

  private onWheel = (event: WheelEvent) => {
    event.preventDefault();
    const phase = this.simulation.state.phase;
    if (this.inputBlocked || (phase !== "playing" && phase !== "photo")) return;
    const capped = THREE.MathUtils.clamp(event.deltaY, -80, 80);
    this.cameraDistance = THREE.MathUtils.clamp(
      this.cameraDistance + capped * 0.014,
      4.8,
      13,
    );
    this.markInput();
  };

  private onContextMenu = (event: Event) => event.preventDefault();

  private onContextLost = (event: Event) => {
    event.preventDefault();
    if (this.destroyed) return;
    this.renderer.setAnimationLoop(null);
    this.callbacks.onError(
      "The graphics context was lost. Reload safely to rebuild the active realm.",
    );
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
  }

  private markInput() {
    this.lastInputAt = performance.now();
    if (this.cinematicTour) this.stopCinematicTour();
  }

  private emitSnapshot(force = false) {
    if (!force && this.destroyed) return;
    const stateCopy = structuredClone(this.simulation.state);
    const snapshot: GameSnapshot = {
      ...stateCopy,
      quality: {
        ...this.quality,
        features: { ...this.quality.features },
      },
      performance: { ...this.performance },
    };
    this.callbacks.onSnapshot(snapshot);
  }

  private loadPreferences(): QualityStorage {
    try {
      return JSON.parse(
        localStorage.getItem("dreamer-preferences") ?? "{}",
      ) as QualityStorage;
    } catch {
      return {};
    }
  }

  private savePreferences() {
    localStorage.setItem(
      "dreamer-preferences",
      JSON.stringify({ preset: this.quality.preset }),
    );
  }
}
