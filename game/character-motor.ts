import type {
  CharacterMotor as CharacterMotorContract,
  CharacterStepResult,
  MovementIntent,
  Vec3State,
} from "./types";

export type MovementResolver = (
  position: Vec3State,
  desired: Vec3State,
) => { movement: Vec3State; grounded: boolean; hitWall: boolean };

export function yawFromHeading(dx: number, dz: number, fallback = 0) {
  if (!Number.isFinite(dx) || !Number.isFinite(dz)) return fallback;
  if (Math.hypot(dx, dz) < 1e-6) return fallback;
  return Math.atan2(-dx, -dz);
}

export function forwardFromYaw(yaw: number) {
  return { x: -Math.sin(yaw), z: -Math.cos(yaw) };
}

export class CharacterMotor implements CharacterMotorContract {
  private position: Vec3State;
  private velocity: Vec3State = { x: 0, y: 0, z: 0 };
  private grounded = true;
  private coyoteRemaining = 0;
  private jumpBufferRemaining = 0;
  private dodgeRemaining = 0;

  constructor(
    position: Vec3State,
    private readonly resolve: MovementResolver,
  ) {
    this.position = { ...position };
  }

  teleport(position: Vec3State) {
    this.position = { ...position };
    this.velocity = { x: 0, y: 0, z: 0 };
    this.grounded = true;
    this.coyoteRemaining = 0;
    this.jumpBufferRemaining = 0;
    this.dodgeRemaining = 0;
  }

  step(intent: MovementIntent, delta: number): CharacterStepResult {
    const dt = Math.min(0.05, Math.max(0, delta));
    const length = Math.hypot(intent.headingX, intent.headingZ);
    const directionX = length > 1e-5 ? intent.headingX / length : 0;
    const directionZ = length > 1e-5 ? intent.headingZ / length : 0;

    if (intent.jump) this.jumpBufferRemaining = 0.13;
    this.jumpBufferRemaining = Math.max(0, this.jumpBufferRemaining - dt);
    this.coyoteRemaining = this.grounded
      ? 0.11
      : Math.max(0, this.coyoteRemaining - dt);
    if (intent.dodge && this.grounded && this.dodgeRemaining <= 0) {
      this.dodgeRemaining = 0.24;
    }
    this.dodgeRemaining = Math.max(0, this.dodgeRemaining - dt);

    if (this.jumpBufferRemaining > 0 && this.coyoteRemaining > 0) {
      this.velocity.y = 7.4;
      this.grounded = false;
      this.jumpBufferRemaining = 0;
      this.coyoteRemaining = 0;
    }

    const speed = this.dodgeRemaining > 0 ? 13.5 : intent.sprint ? 8.4 : 5.6;
    const hasMovementIntent = length > 1e-5;
    const acceleration = this.grounded
      ? hasMovementIntent
        ? 15
        : 21
      : 5.5;
    const blend = 1 - Math.exp(-acceleration * dt);
    this.velocity.x += (directionX * speed - this.velocity.x) * blend;
    this.velocity.z += (directionZ * speed - this.velocity.z) * blend;
    this.velocity.y += -18.5 * dt;

    const desired = {
      x: this.velocity.x * dt,
      y: this.velocity.y * dt,
      z: this.velocity.z * dt,
    };
    const resolved = this.resolve(this.position, desired);
    this.position = {
      x: this.position.x + resolved.movement.x,
      y: this.position.y + resolved.movement.y,
      z: this.position.z + resolved.movement.z,
    };
    this.grounded = resolved.grounded;
    if (this.grounded && this.velocity.y < 0) this.velocity.y = -0.35;
    if (resolved.hitWall) {
      this.velocity.x *= 0.55;
      this.velocity.z *= 0.55;
    }
    return {
      position: { ...this.position },
      velocity: { ...this.velocity },
      grounded: this.grounded,
      hitWall: resolved.hitWall,
    };
  }
}
