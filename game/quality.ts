import type {
  GraphicsFeature,
  GraphicsSettings,
  PerformanceSnapshot,
  QualityPreset,
} from "./types";

const allFeatures = (
  overrides: Partial<Record<GraphicsFeature, boolean>> = {},
): Record<GraphicsFeature, boolean> => ({
  bloom: true,
  ambientDepth: true,
  fog: true,
  particles: true,
  reflections: true,
  depthOfField: false,
  ...overrides,
});

export const QUALITY_PROFILES: Record<QualityPreset, GraphicsSettings> = {
  auto: {
    preset: "auto",
    renderScale: 1,
    shadowSize: 1024,
    particleBudget: 520,
    features: allFeatures({
      bloom: false,
      ambientDepth: false,
      reflections: false,
      depthOfField: false,
    }),
  },
  ultra: {
    preset: "ultra",
    renderScale: 1.5,
    shadowSize: 2048,
    particleBudget: 1200,
    features: allFeatures(),
  },
  high: {
    preset: "high",
    renderScale: 1,
    shadowSize: 1536,
    particleBudget: 720,
    features: allFeatures({
      ambientDepth: false,
      depthOfField: false,
    }),
  },
  performance: {
    preset: "performance",
    renderScale: 1,
    shadowSize: 768,
    particleBudget: 320,
    features: allFeatures({
      ambientDepth: false,
      reflections: false,
      depthOfField: false,
    }),
  },
};

export function createQualitySettings(
  preset: QualityPreset,
): GraphicsSettings {
  const source = QUALITY_PROFILES[preset];
  return {
    ...source,
    features: { ...source.features },
  };
}

export class AdaptiveQualityController {
  private slowFrames = 0;
  private fastFrames = 0;
  private lastChange = 0;

  update(
    settings: GraphicsSettings,
    frameTime: number,
    elapsed: number,
  ): GraphicsSettings {
    if (settings.preset !== "auto") return settings;

    if (frameTime > 19) {
      this.slowFrames += 1;
      this.fastFrames = 0;
    } else if (frameTime < 14.5) {
      this.fastFrames += 1;
      this.slowFrames = Math.max(0, this.slowFrames - 2);
    } else {
      this.slowFrames = Math.max(0, this.slowFrames - 1);
      this.fastFrames = Math.max(0, this.fastFrames - 1);
    }

    if (elapsed - this.lastChange < 2.5) return settings;

    if (this.slowFrames > 45 && settings.renderScale > 0.82) {
      this.lastChange = elapsed;
      this.slowFrames = 0;
      return {
        ...settings,
        renderScale: Math.max(0.82, settings.renderScale - 0.12),
      };
    }

    if (this.fastFrames > 300 && settings.renderScale < 1.5) {
      this.lastChange = elapsed;
      this.fastFrames = 0;
      return {
        ...settings,
        renderScale: Math.min(1.5, settings.renderScale + 0.08),
      };
    }

    return settings;
  }
}

export function emptyPerformance(): PerformanceSnapshot {
  return {
    backend: "initializing",
    fps: 0,
    frameTime: 0,
    p95FrameTime: 0,
    drawCalls: 0,
    triangles: 0,
    renderScale: 1,
    activeCells: 0,
    rendererState: "initializing",
  };
}
