import type { EnemyState, GamePhase, GameState, RealmId } from "./types";

const REALMS: RealmId[] = ["verdant", "ashen", "neon"];

const STARTS: Record<RealmId, { x: number; y: number; z: number }> = {
  hub: { x: 0, y: 1.1, z: 12 },
  verdant: { x: 0, y: 1.1, z: 26 },
  ashen: { x: 0, y: 1.1, z: 22 },
  neon: { x: 0, y: 1.1, z: 12 },
  finale: { x: 0, y: 1.1, z: 12 },
};

export const PORTAL_POSITIONS: Record<
  "verdant" | "ashen" | "neon",
  { x: number; z: number }
> = {
  verdant: { x: -14, z: -3 },
  ashen: { x: 0, z: -14 },
  neon: { x: 14, z: -3 },
};

export const VERDANT_TARGETS = [
  { id: "root-song", x: -22, z: -14 },
  { id: "sky-bloom", x: 20, z: -24 },
  { id: "river-heart", x: 4, z: -45 },
];

export const NEON_GATES = [
  { id: "gate-1", x: 0, z: -24 },
  { id: "gate-2", x: -6, z: -58 },
  { id: "gate-3", x: 7, z: -92 },
  { id: "gate-4", x: -4, z: -128 },
  { id: "gate-5", x: 5, z: -164 },
];

function makeEnemy(
  id: string,
  x: number,
  z: number,
  health = 35,
  isBoss = false,
): EnemyState {
  return {
    id,
    position: { x, y: isBoss ? 2.2 : 1.2, z },
    health,
    maxHealth: health,
    active: true,
    isBoss,
  };
}

function initialEnemies(): EnemyState[] {
  return [
    makeEnemy("wraith-1", -8, -5),
    makeEnemy("wraith-2", 7, -9),
    makeEnemy("wraith-3", 0, -18),
  ];
}

export function createInitialState(): GameState {
  return {
    phase: "menu",
    realm: "hub",
    player: { ...STARTS.hub },
    playerYaw: Math.PI,
    health: 100,
    energy: 100,
    score: 0,
    elapsed: 0,
    objective: "Awaken the Dreamforge",
    prompt: "Begin the expedition",
    completedRealms: [],
    realmProgress: 0,
    totalProgress: 0,
    activatedTargets: [],
    enemies: [],
    bossHealth: 0,
    bossMaxHealth: 0,
    inVehicle: false,
    vehicleSpeed: 0,
    cinematicLabel: "The Dreamforge waits",
  };
}

export class GameSimulation {
  state = createInitialState();
  private attackCooldown = 0;
  private pulseCooldown = 0;
  private damageCooldown = 0;
  private completionTimer = 0;

  begin() {
    if (this.state.phase === "results") this.resetCampaign();
    this.state.phase = "playing";
    this.state.prompt = "Move with WASD · look with the mouse";
    this.state.objective =
      "Choose a portal and restore the three fractured realms";
  }

  setPhase(phase: GamePhase) {
    this.state.phase = phase;
  }

  resetCampaign() {
    this.state = createInitialState();
    this.state.phase = "playing";
    this.state.objective =
      "Choose a portal and restore the three fractured realms";
    this.state.prompt = "Verdant · Ashen · Neon";
  }

  resetRealm() {
    const realm = this.state.realm;
    this.enterRealm(realm === "finale" ? "hub" : realm, true);
  }

  enterRealm(realm: RealmId, force = false) {
    if (!force && this.state.phase !== "playing") return;
    this.state.realm = realm;
    this.state.player = { ...STARTS[realm] };
    this.state.playerYaw = Math.PI;
    this.state.realmProgress = 0;
    this.state.activatedTargets = [];
    this.state.inVehicle = false;
    this.state.vehicleSpeed = 0;
    this.state.health = 100;
    this.completionTimer = 0;

    if (realm === "hub") {
      this.state.enemies = [];
      this.state.objective =
        this.state.completedRealms.length === 3
          ? "Enter the awakened convergence"
          : "Choose the next fractured realm";
      this.state.prompt = "Approach a portal and press E";
      this.state.cinematicLabel = "Dreamforge Hub";
    } else if (realm === "verdant") {
      this.state.enemies = [];
      this.state.objective = "Synchronize the three memory beacons";
      this.state.prompt = "Follow the sunlit motes";
      this.state.cinematicLabel = "Lucid Earth · Realism World";
    } else if (realm === "ashen") {
      this.state.enemies = initialEnemies();
      this.state.objective = "Defeat the three citadel wraiths";
      this.state.prompt = "J / click: strike · Q: pulse";
      this.state.cinematicLabel = "Ashen Crown";
    } else if (realm === "neon") {
      this.state.enemies = [];
      this.state.objective = "Mount the Riftstrider";
      this.state.prompt = "Press F beside the hovercraft";
      this.state.cinematicLabel = "Neon Rift";
    } else {
      this.state.enemies = [];
      this.state.objective = "Witness the convergence";
      this.state.prompt = "The realms are whole";
      this.state.cinematicLabel = "Fractured no longer";
      this.state.phase = "cinematic";
    }
  }

  update(delta: number) {
    if (this.state.phase !== "playing") return;
    this.state.elapsed += delta;
    this.attackCooldown = Math.max(0, this.attackCooldown - delta);
    this.pulseCooldown = Math.max(0, this.pulseCooldown - delta);
    this.damageCooldown = Math.max(0, this.damageCooldown - delta);

    if (this.state.realm === "ashen") this.updateEnemies(delta);

    if (this.completionTimer > 0) {
      this.completionTimer -= delta;
      if (this.completionTimer <= 0) this.returnFromCompletedRealm();
    }
  }

  move(dx: number, dz: number, delta: number, sprint: boolean) {
    if (this.state.phase !== "playing" || this.state.inVehicle) return;
    const speed = sprint ? 11.5 : 7.2;
    this.state.player.x += dx * speed * delta;
    this.state.player.z += dz * speed * delta;

    const radius = this.state.realm === "hub" ? 25 : 52;
    const length = Math.hypot(this.state.player.x, this.state.player.z);
    if (this.state.realm !== "neon" && length > radius) {
      this.state.player.x = (this.state.player.x / length) * radius;
      this.state.player.z = (this.state.player.z / length) * radius;
    }

    this.updateContextPrompt();
  }

  rotatePlayer(yaw: number) {
    this.state.playerYaw = yaw;
  }

  interact() {
    if (this.state.phase !== "playing") return;

    if (this.state.realm === "hub") {
      const nearest = REALMS.map((id) => ({
        id,
        distance: this.distanceTo(PORTAL_POSITIONS[id as keyof typeof PORTAL_POSITIONS]),
      })).sort((a, b) => a.distance - b.distance)[0];

      if (nearest && nearest.distance < 5.5) {
        this.enterRealm(nearest.id);
      }
      return;
    }

    if (this.state.realm === "verdant") {
      const target = VERDANT_TARGETS.find(
        ({ id, x, z }) =>
          !this.state.activatedTargets.includes(id) &&
          this.distanceTo({ x, z }) < 4.5,
      );
      if (!target) return;
      this.state.activatedTargets.push(target.id);
      this.state.realmProgress = this.state.activatedTargets.length / 3;
      this.state.score += 750;
      this.state.energy = Math.min(100, this.state.energy + 20);
      if (this.state.activatedTargets.length === 3) {
        this.completeRealm("verdant");
      } else {
        this.state.objective = `Synchronize the memory beacons · ${this.state.activatedTargets.length}/3`;
        this.state.prompt = "The remembered world stabilizes";
      }
    }
  }

  toggleVehicle() {
    if (this.state.realm !== "neon" || this.state.phase !== "playing") return;
    if (!this.state.inVehicle && this.state.player.z > 4) {
      this.state.inVehicle = true;
      this.state.objective = "Ride the storm · pass through five energy gates";
      this.state.prompt = "A/D steer · Shift boost · F dismount";
      this.state.vehicleSpeed = 18;
    } else if (this.state.inVehicle && this.state.vehicleSpeed < 24) {
      this.state.inVehicle = false;
      this.state.vehicleSpeed = 0;
      this.state.prompt = "Press F to remount";
    }
  }

  drive(steer: number, boost: boolean, delta: number) {
    if (!this.state.inVehicle || this.state.realm !== "neon") return;
    const targetSpeed = boost && this.state.energy > 0 ? 42 : 27;
    this.state.vehicleSpeed +=
      (targetSpeed - this.state.vehicleSpeed) * Math.min(1, delta * 2.2);
    this.state.player.z -= this.state.vehicleSpeed * delta;
    this.state.player.x += steer * 17 * delta;
    this.state.player.x = Math.max(-10, Math.min(10, this.state.player.x));
    if (boost) this.state.energy = Math.max(0, this.state.energy - 17 * delta);
    else this.state.energy = Math.min(100, this.state.energy + 8 * delta);

    for (const gate of NEON_GATES) {
      if (
        !this.state.activatedTargets.includes(gate.id) &&
        Math.abs(this.state.player.z - gate.z) < 3.5 &&
        Math.abs(this.state.player.x - gate.x) < 5.5
      ) {
        this.state.activatedTargets.push(gate.id);
        this.state.realmProgress = this.state.activatedTargets.length / 5;
        this.state.score += 900;
        this.state.energy = Math.min(100, this.state.energy + 25);
        this.state.prompt = `Gate linked · ${this.state.activatedTargets.length}/5`;
      }
    }

    if (this.state.player.z < -180) {
      if (this.state.activatedTargets.length >= 3) {
        this.completeRealm("neon");
      } else {
        this.state.player.z = -150;
        this.state.prompt = "Link at least three gates to open the exit";
      }
    }
  }

  attack(pulse = false) {
    if (this.state.realm !== "ashen" || this.state.phase !== "playing") return;
    if (pulse ? this.pulseCooldown > 0 : this.attackCooldown > 0) return;

    const radius = pulse ? 9 : 4.3;
    const damage = pulse ? 18 : 22;
    if (pulse) {
      if (this.state.energy < 25) return;
      this.state.energy -= 25;
      this.pulseCooldown = 1.8;
    } else {
      this.attackCooldown = 0.42;
    }

    let hit = false;
    for (const enemy of this.state.enemies) {
      if (!enemy.active) continue;
      const distance = this.distanceTo(enemy.position);
      if (distance > radius) continue;
      enemy.health = Math.max(0, enemy.health - damage);
      hit = true;
      if (enemy.health <= 0) {
        enemy.active = false;
        this.state.score += enemy.isBoss ? 4500 : 850;
      }
    }
    if (hit) this.state.prompt = pulse ? "Rift pulse released" : "Strike landed";

    const minionsAlive = this.state.enemies.some(
      (enemy) => enemy.active && !enemy.isBoss,
    );
    const bossExists = this.state.enemies.some((enemy) => enemy.isBoss);
    if (!minionsAlive && !bossExists) {
      const boss = makeEnemy("warden", 0, -13, 150, true);
      this.state.enemies.push(boss);
      this.state.bossHealth = boss.health;
      this.state.bossMaxHealth = boss.maxHealth;
      this.state.objective = "Defeat the Crownless Warden";
      this.state.prompt = "Its core opens after every charge";
    }

    const boss = this.state.enemies.find((enemy) => enemy.isBoss);
    if (boss) {
      this.state.bossHealth = boss.health;
      if (!boss.active) this.completeRealm("ashen");
    }
  }

  private updateEnemies(delta: number) {
    for (const enemy of this.state.enemies) {
      if (!enemy.active) continue;
      const dx = this.state.player.x - enemy.position.x;
      const dz = this.state.player.z - enemy.position.z;
      const distance = Math.hypot(dx, dz);
      if (distance > 2.5) {
        const speed = enemy.isBoss ? 2.3 : 1.9;
        enemy.position.x += (dx / Math.max(distance, 0.001)) * speed * delta;
        enemy.position.z += (dz / Math.max(distance, 0.001)) * speed * delta;
      } else if (this.damageCooldown <= 0) {
        this.state.health = Math.max(
          0,
          this.state.health - (enemy.isBoss ? 18 : 9),
        );
        this.damageCooldown = 1;
        this.state.prompt = "The citadel bites back";
        if (this.state.health <= 0) {
          this.state.score = Math.max(0, this.state.score - 500);
          this.resetRealm();
          return;
        }
      }
    }
  }

  private completeRealm(realm: RealmId) {
    if (!this.state.completedRealms.includes(realm)) {
      this.state.completedRealms.push(realm);
    }
    this.state.totalProgress = this.state.completedRealms.length / 3;
    this.state.realmProgress = 1;
    this.state.objective = `${this.realmName(realm)} restored`;
    this.state.prompt = "Returning to the Dreamforge";
    this.state.score += 2000;
    this.completionTimer = 2.6;
  }

  private returnFromCompletedRealm() {
    if (this.state.completedRealms.length === 3) {
      this.enterRealm("finale", true);
    } else {
      this.enterRealm("hub", true);
    }
  }

  private updateContextPrompt() {
    if (this.state.realm === "hub") {
      const nearby = REALMS.find(
        (id) =>
          this.distanceTo(
            PORTAL_POSITIONS[id as keyof typeof PORTAL_POSITIONS],
          ) < 5.5,
      );
      this.state.prompt = nearby
        ? `Press E · enter ${this.realmName(nearby)}`
        : "Approach a portal and press E";
    }

    if (this.state.realm === "verdant") {
      const nearby = VERDANT_TARGETS.find(
        ({ id, x, z }) =>
          !this.state.activatedTargets.includes(id) &&
          this.distanceTo({ x, z }) < 4.5,
      );
      this.state.prompt = nearby
        ? "Press E · awaken life beacon"
        : "Follow the floating spores";
    }
  }

  private distanceTo(target: { x: number; z: number }) {
    return Math.hypot(
      this.state.player.x - target.x,
      this.state.player.z - target.z,
    );
  }

  private realmName(realm: RealmId) {
    return (
      {
        hub: "Dreamforge",
        verdant: "Verdant Pulse",
        ashen: "Ashen Crown",
        neon: "Neon Rift",
        finale: "Convergence",
      } as const
    )[realm];
  }
}
