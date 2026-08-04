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
    renderScale: 0.85,
    shadowSize: 0,
    particleBudget: 240,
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
    shadowSize: 1024,
    particleBudget: 520,
    features: allFeatures({
      ambientDepth: false,
      depthOfField: false,
    }),
  },
  performance: {
    preset: "performance",
    renderScale: 0.72,
    shadowSize: 0,
    particleBudget: 120,
    features: allFeatures({
      bloom: false,
      ambientDepth: false,
      particles: false,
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

export function shadowUpdateIntervalForPreset(preset: QualityPreset) {
  if (preset === "ultra") return 0.125;
  if (preset === "high") return 0.2;
  return Number.POSITIVE_INFINITY;
}

export function shadowCasterCellRadiusForPreset(preset: QualityPreset) {
  if (preset === "ultra") return 1.5;
  if (preset === "high") return 0.75;
  return 0;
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

    if (
      this.slowFrames >= 6 &&
      (settings.renderScale > 0.65 ||
        settings.shadowSize > 0 ||
        settings.particleBudget > 120 ||
        settings.features.bloom ||
        settings.features.ambientDepth ||
        settings.features.reflections)
    ) {
      this.lastChange = elapsed;
      this.slowFrames = 0;
      return {
        ...settings,
        renderScale: Math.max(0.65, settings.renderScale - 0.1),
        shadowSize: 0,
        particleBudget: Math.max(120, Math.floor(settings.particleBudget * 0.65)),
        features: {
          ...settings.features,
          bloom: false,
          ambientDepth: false,
          reflections: false,
          depthOfField: false,
        },
      };
    }

    if (
      this.fastFrames >= 12 &&
      (settings.renderScale < 1 ||
        settings.shadowSize < 768 ||
        settings.particleBudget < 360)
    ) {
      this.lastChange = elapsed;
      this.fastFrames = 0;
      return {
        ...settings,
        renderScale: Math.min(1, settings.renderScale + 0.05),
        shadowSize:
          settings.renderScale >= 0.95 ? Math.min(768, settings.shadowSize + 256) : 0,
        particleBudget: Math.min(360, settings.particleBudget + 40),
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
