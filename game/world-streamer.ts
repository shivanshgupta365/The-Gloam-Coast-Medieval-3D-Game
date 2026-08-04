import type {
  QualityPreset,
  RegionId,
  Vec3State,
  WorldCellId,
  WorldCellManifest,
} from "./types";
import {
  buildCellManifest,
  cellKey,
  WORLD_BOUNDS,
  WORLD_CELL_SIZE,
  worldToCell,
} from "./world-data";

export interface StreamingDecision {
  active: WorldCellId[];
  preload: WorldCellId[];
  unload: WorldCellId[];
}

export function streamingRadiusForPreset(preset: QualityPreset) {
  if (preset === "ultra") return 2;
  if (preset === "high") return 2;
  return 1;
}

export function streamingSignature(
  region: RegionId,
  position: Vec3State,
  radius: number,
) {
  if (region !== "gloam-coast") return `${region}:${radius}`;
  const cell = worldToCell(position.x, position.z);
  return `${region}:${cell.x}:${cell.z}:${radius}`;
}

export function selectActiveCells(
  region: RegionId,
  position: Vec3State,
  radius = 2,
): WorldCellId[] {
  if (region !== "gloam-coast") return [cellKey(region, 0, 0)];
  const center = worldToCell(position.x, position.z);
  const maximumX =
    Math.ceil((WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX) / WORLD_CELL_SIZE) - 1;
  const maximumZ =
    Math.ceil((WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ) / WORLD_CELL_SIZE) - 1;
  const cells: WorldCellId[] = [];
  for (let dz = -radius; dz <= radius; dz += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      const cellX = center.x + dx;
      const cellZ = center.z + dz;
      if (
        cellX < 0 ||
        cellZ < 0 ||
        cellX > maximumX ||
        cellZ > maximumZ
      ) {
        continue;
      }
      cells.push(cellKey(region, cellX, cellZ));
    }
  }
  return cells;
}

function parseCellId(id: WorldCellId) {
  const [region, x, z] = id.split(":");
  return {
    region: region as RegionId,
    x: Number(x),
    z: Number(z),
  };
}

export class WorldStreamer {
  private manifests = new Map<WorldCellId, WorldCellManifest>();
  private active = new Set<WorldCellId>();

  decide(region: RegionId, position: Vec3State, radius: number): StreamingDecision {
    const wanted = new Set(selectActiveCells(region, position, radius));
    const preload = [...wanted].filter(
      (id) => !this.active.has(id) && !this.manifests.has(id),
    );
    const unload = [...this.active].filter((id) => !wanted.has(id));
    return { active: [...wanted], preload, unload };
  }

  preload(ids: WorldCellId[]) {
    for (const id of ids) {
      if (this.manifests.has(id)) continue;
      const parsed = parseCellId(id);
      this.manifests.set(
        id,
        buildCellManifest(parsed.region, parsed.x, parsed.z),
      );
    }
  }

  activate(ids: WorldCellId[]) {
    this.preload(ids);
    this.active = new Set(ids);
  }

  deactivate(ids: WorldCellId[]) {
    for (const id of ids) this.active.delete(id);
  }

  trimBeyondBudget(maximumManifests = 81) {
    if (this.manifests.size <= maximumManifests) return;
    for (const id of this.manifests.keys()) {
      if (this.active.has(id)) continue;
      this.manifests.delete(id);
      if (this.manifests.size <= maximumManifests) break;
    }
  }

  update(region: RegionId, position: Vec3State, radius: number) {
    const decision = this.decide(region, position, radius);
    this.preload(decision.preload);
    this.deactivate(decision.unload);
    this.activate(decision.active);
    this.trimBeyondBudget();
    return decision;
  }

  getManifest(id: WorldCellId) {
    return this.manifests.get(id);
  }

  get activeCells() {
    return [...this.active];
  }

  dispose() {
    this.active.clear();
    this.manifests.clear();
  }
}
