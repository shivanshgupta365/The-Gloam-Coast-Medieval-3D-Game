"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createInitialState } from "@/game/simulation";
import { createQualitySettings, emptyPerformance } from "@/game/quality";
import type {
  FracturedRealmsEngine,
} from "@/game/engine";
import type {
  GameSnapshot,
  GraphicsFeature,
  QualityPreset,
  RealmId,
} from "@/game/types";

const initialSnapshot: GameSnapshot = {
  ...createInitialState(),
  quality: createQualitySettings("auto"),
  performance: emptyPerformance(),
};

const realmNames: Record<RealmId, string> = {
  hub: "Dreamforge",
  verdant: "Lucid Earth",
  ashen: "Ashen Crown",
  neon: "Neon Rift",
  finale: "Convergence",
};

const featureLabels: Record<GraphicsFeature, string> = {
  bloom: "TSL bloom",
  ambientDepth: "Ambient depth",
  fog: "Atmospheric fog",
  particles: "GPU particles",
  reflections: "Material reflections",
  depthOfField: "Photo depth",
};

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = Math.floor(seconds % 60);
  return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

export function GameExperience() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<FracturedRealmsEngine | null>(null);
  const controlsPausedGameRef = useRef(false);
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [loading, setLoading] = useState(true);
  const [loadProgress, setLoadProgress] = useState(8);
  const [error, setError] = useState("");
  const [labOpen, setLabOpen] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [mobile] = useState(
    () =>
      typeof window !== "undefined" &&
      (window.matchMedia("(pointer: coarse)").matches ||
        window.innerWidth < 820),
  );
  const [backendLabel, setBackendLabel] = useState("Negotiating renderer");

  useEffect(() => {
    const isMobile =
      window.matchMedia("(pointer: coarse)").matches ||
      window.innerWidth < 820;
    let cancelled = false;
    let progressTimer: ReturnType<typeof setInterval> | undefined;

    async function boot() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      progressTimer = setInterval(() => {
        setLoadProgress((current) => Math.min(92, current + 4 + Math.random() * 5));
      }, 180);
      try {
        const { FracturedRealmsEngine } = await import("@/game/engine");
        const engine = await FracturedRealmsEngine.create(canvas, {
          onSnapshot: (next) => {
            if (!cancelled) setSnapshot(next);
          },
          onReady: (backend) => {
            if (cancelled) return;
            setBackendLabel(`${backend} · Rapier WASM · TSL`);
            setLoadProgress(100);
            window.setTimeout(() => setLoading(false), 360);
          },
          onError: (message) => {
            if (!cancelled) setError(message);
          },
        });
        if (cancelled) {
          engine.destroy();
          return;
        }
        engineRef.current = engine;
        if (isMobile) engine.startCinematicTour();
      } catch (cause) {
        const message =
          cause instanceof Error ? cause.message : "Unknown graphics error";
        if (!cancelled) {
          setError(
            `Graphics initialization failed: ${message}. Reload the page or use a current Chrome/Safari desktop browser.`,
          );
          setLoading(false);
        }
      } finally {
        if (progressTimer) clearInterval(progressTimer);
      }
    }

    void boot();
    return () => {
      cancelled = true;
      if (progressTimer) clearInterval(progressTimer);
      engineRef.current?.destroy();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setInputBlocked(labOpen || controlsOpen);
  }, [labOpen, controlsOpen]);

  const completed = useMemo(
    () =>
      ["verdant", "ashen", "neon"].filter((realm) =>
        snapshot.completedRealms.includes(realm as RealmId),
      ),
    [snapshot.completedRealms],
  );

  const setPreset = (value: QualityPreset) => {
    engineRef.current?.setQuality(value);
  };

  const setFeature = (feature: GraphicsFeature, enabled: boolean) => {
    engineRef.current?.setFeature(feature, enabled);
  };

  const startGame = () => {
    engineRef.current?.beginCampaign();
  };

  const openControls = () => {
    controlsPausedGameRef.current = snapshot.phase === "playing";
    if (controlsPausedGameRef.current) engineRef.current?.togglePause();
    setControlsOpen(true);
  };

  const closeControls = () => {
    setControlsOpen(false);
    if (controlsPausedGameRef.current) engineRef.current?.togglePause();
    controlsPausedGameRef.current = false;
  };

  const isMenu = snapshot.phase === "menu";
  const isPlaying =
    snapshot.phase === "playing" ||
    snapshot.phase === "photo" ||
    snapshot.phase === "cinematic";
  const showHud =
    isPlaying && !isMenu && snapshot.phase !== "results" && !mobile;

  return (
    <main
      className={`game-shell realm-${snapshot.realm}`}
      data-testid="game-shell"
    >
      <canvas
        ref={canvasRef}
        className="game-canvas"
        tabIndex={0}
        aria-label="Dreamer Fractured Realms 3D game world"
        data-testid="game-canvas"
      />

      <div className="scanlines" aria-hidden="true" />
      <div className="vignette" aria-hidden="true" />

      <header className="brand-lockup">
        <div className="brand-glyph" aria-hidden="true">
          <span />
        </div>
        <div>
          <p>Dreamer</p>
          <strong>Fractured Realms</strong>
        </div>
      </header>

      <div className="backend-chip" aria-label="Active rendering technology">
        <span className="status-dot" />
        {backendLabel}
      </div>

      {loading && (
        <section className="loading-screen" role="status" aria-live="polite">
          <div className="loading-orbit" aria-hidden="true">
            <i />
            <i />
            <i />
            <b />
          </div>
          <p className="eyebrow">Calibrating the Dreamforge</p>
          <h1>Fractured Realms</h1>
          <p className="loading-copy">
            Building procedural worlds, waking physics and selecting the
            strongest graphics backend.
          </p>
          <div className="loading-track">
            <span style={{ width: `${loadProgress}%` }} />
          </div>
          <small>{Math.round(loadProgress)}%</small>
        </section>
      )}

      {!loading && isMenu && !mobile && (
        <section className="menu-panel" data-testid="main-menu">
          <p className="eyebrow">A playable graphics showcase</p>
          <h1>
            Three worlds.
            <br />
            One <em>fracture.</em>
          </h1>
          <p className="menu-copy">
            Cross a physically lit living frontier, survive a cursed citadel
            and ride a storm through a neon megastructure.
          </p>
          <div className="menu-actions">
            <button
              className="primary-button"
              onClick={startGame}
              data-testid="begin-expedition"
            >
              <span>Begin expedition</span>
              <b aria-hidden="true">↗</b>
            </button>
            <button
              className="secondary-button"
              onClick={() => engineRef.current?.startCinematicTour()}
              data-testid="cinematic-tour"
            >
              Watch director tour
            </button>
          </div>
          <div className="realm-preview-row">
            <article>
              <span className="realm-swatch verdant-swatch" />
              <div>
                <small>01</small>
                <strong>Lucid Earth</strong>
              </div>
            </article>
            <article>
              <span className="realm-swatch ashen-swatch" />
              <div>
                <small>02</small>
                <strong>Ashen Crown</strong>
              </div>
            </article>
            <article>
              <span className="realm-swatch neon-swatch" />
              <div>
                <small>03</small>
                <strong>Neon Rift</strong>
              </div>
            </article>
          </div>
          <p className="menu-footnote">
            Desktop · keyboard + mouse · gamepad-ready architecture
          </p>
        </section>
      )}

      {!loading && mobile && (
        <section className="mobile-preview" data-testid="mobile-preview">
          <p className="eyebrow">Cinematic preview mode</p>
          <h1>Built for a bigger canvas.</h1>
          <p>
            You are viewing the adaptive mobile tour. Open this link on a
            desktop or laptop for the full playable campaign.
          </p>
          <div className="mobile-tech">
            <span>WebGPU / WebGL 2</span>
            <span>Realism world + two fractured realms</span>
            <span>Adaptive graphics</span>
          </div>
        </section>
      )}

      {showHud && (
        <>
          <section className="objective-card" data-testid="objective-card">
            <div className="objective-index">
              {String(Math.min(4, completed.length + 1)).padStart(2, "0")}
            </div>
            <div>
              <small>{realmNames[snapshot.realm]}</small>
              <strong>{snapshot.objective}</strong>
            </div>
            <div className="objective-progress">
              <span
                style={{
                  width: `${Math.max(
                    snapshot.realmProgress,
                    snapshot.totalProgress * 0.2,
                  ) * 100}%`,
                }}
              />
            </div>
          </section>

          <section className="status-cluster" aria-label="Player status">
            <div>
              <small>Integrity</small>
              <span className="meter">
                <i
                  className="health-fill"
                  style={{ width: `${snapshot.health}%` }}
                />
              </span>
              <b>{Math.round(snapshot.health)}</b>
            </div>
            <div>
              <small>Rift energy</small>
              <span className="meter">
                <i
                  className="energy-fill"
                  style={{ width: `${snapshot.energy}%` }}
                />
              </span>
              <b>{Math.round(snapshot.energy)}</b>
            </div>
            <footer>
              <span>{snapshot.score.toLocaleString()} pts</span>
              <span>{formatTime(snapshot.elapsed)}</span>
            </footer>
          </section>

          {snapshot.bossMaxHealth > 0 && snapshot.bossHealth > 0 && (
            <section className="boss-bar" data-testid="boss-bar">
              <div>
                <small>The Crownless</small>
                <strong>Warden</strong>
              </div>
              <span>
                <i
                  style={{
                    width: `${
                      (snapshot.bossHealth / snapshot.bossMaxHealth) * 100
                    }%`,
                  }}
                />
              </span>
            </section>
          )}

          <div className="interaction-prompt" data-testid="interaction-prompt">
            <span>{snapshot.prompt}</span>
          </div>

          <div className="control-ribbon" aria-label="Quick controls">
            <span>
              <kbd>WASD</kbd> move
            </span>
            <span>
              <kbd>Mouse</kbd> look
            </span>
            <span>
              <kbd>E</kbd> interact
            </span>
            <span>
              <kbd>P</kbd> photo
            </span>
            <button onClick={openControls}>All controls</button>
          </div>
        </>
      )}

      {!loading && snapshot.phase === "cinematic" && !mobile && (
        <div className="cinematic-strip" data-testid="cinematic-strip">
          <small>Director camera</small>
          <strong>{snapshot.cinematicLabel}</strong>
          <button onClick={() => engineRef.current?.stopCinematicTour()}>
            Exit tour
          </button>
        </div>
      )}

      {!loading && snapshot.phase === "photo" && (
        <section className="photo-toolbar" data-testid="photo-toolbar">
          <div>
            <small>Photo mode</small>
            <strong>Frame the impossible</strong>
          </div>
          <button onClick={() => engineRef.current?.captureFrame()}>
            Capture PNG
          </button>
          <button onClick={() => engineRef.current?.togglePhotoMode()}>
            Return to game
          </button>
        </section>
      )}

      {!loading && snapshot.phase === "paused" && (
        <section className="pause-panel" data-testid="pause-menu">
          <p className="eyebrow">Expedition suspended</p>
          <h2>Pause is a quiet portal.</h2>
          <p>
            Your current realm remains loaded. Resume instantly or restart the
            campaign from the Dreamforge.
          </p>
          <button
            className="primary-button"
            onClick={() => engineRef.current?.togglePause()}
          >
            Resume
          </button>
          <button
            className="secondary-button"
            onClick={() => engineRef.current?.restart()}
          >
            Restart campaign
          </button>
        </section>
      )}

      {!loading && snapshot.phase === "results" && (
        <section className="results-panel" data-testid="results-panel">
          <p className="eyebrow">Convergence complete</p>
          <h2>The realms remember you.</h2>
          <div className="result-score">
            <small>Final resonance</small>
            <strong>{snapshot.score.toLocaleString()}</strong>
            <span>points</span>
          </div>
          <div className="result-stats">
            <span>
              <small>Run time</small>
              <b>{formatTime(snapshot.elapsed)}</b>
            </span>
            <span>
              <small>Realms restored</small>
              <b>{snapshot.completedRealms.length} / 3</b>
            </span>
            <span>
              <small>Renderer</small>
              <b>{snapshot.performance.backend}</b>
            </span>
          </div>
          <button
            className="primary-button"
            onClick={() => engineRef.current?.restart()}
          >
            Re-enter the Dreamforge
          </button>
        </section>
      )}

      {!loading && !mobile && (
        <button
          className={`lab-toggle ${labOpen ? "active" : ""}`}
          onClick={() => setLabOpen((current) => !current)}
          aria-expanded={labOpen}
          data-testid="graphics-lab-toggle"
        >
          <span className="lab-icon" aria-hidden="true">
            ◫
          </span>
          Graphics lab
          <b>{snapshot.performance.fps || "—"} FPS</b>
        </button>
      )}

      {labOpen && !mobile && (
        <aside className="graphics-lab" data-testid="graphics-lab">
          <header>
            <div>
              <small>Live diagnostics</small>
              <h2>Graphics lab</h2>
            </div>
            <button
              aria-label="Close graphics lab"
              onClick={() => setLabOpen(false)}
            >
              ×
            </button>
          </header>

          <div className="lab-metrics">
            <div>
              <small>Renderer</small>
              <strong>{snapshot.performance.backend}</strong>
            </div>
            <div>
              <small>Frame rate</small>
              <strong>{snapshot.performance.fps || "—"} FPS</strong>
            </div>
            <div>
              <small>Frame time</small>
              <strong>{snapshot.performance.frameTime || "—"} ms</strong>
            </div>
            <div>
              <small>Draw calls</small>
              <strong>{snapshot.performance.drawCalls}</strong>
            </div>
            <div>
              <small>Triangles</small>
              <strong>
                {(snapshot.performance.triangles / 1000).toFixed(0)}k
              </strong>
            </div>
            <div>
              <small>Render scale</small>
              <strong>{snapshot.quality.renderScale.toFixed(2)}×</strong>
            </div>
          </div>

          <label className="preset-select">
            <span>Quality profile</span>
            <select
              value={snapshot.quality.preset}
              onChange={(event) =>
                setPreset(event.target.value as QualityPreset)
              }
              data-testid="quality-select"
            >
              <option value="auto">Adaptive</option>
              <option value="ultra">Ultra</option>
              <option value="high">High</option>
              <option value="performance">Performance</option>
            </select>
          </label>

          <div className="feature-list">
            {(Object.keys(featureLabels) as GraphicsFeature[]).map((feature) => (
              <label key={feature}>
                <span>
                  <i />
                  {featureLabels[feature]}
                </span>
                <input
                  type="checkbox"
                  checked={snapshot.quality.features[feature]}
                  onChange={(event) =>
                    setFeature(feature, event.target.checked)
                  }
                  aria-label={featureLabels[feature]}
                />
              </label>
            ))}
          </div>

          <div className="realm-jump">
            <small>Showcase jump</small>
            <div>
              {(["hub", "verdant", "ashen", "neon"] as RealmId[]).map(
                (realm) => (
                  <button
                    key={realm}
                    className={snapshot.realm === realm ? "active" : ""}
                    onClick={() => engineRef.current?.jumpToRealm(realm)}
                  >
                    {realmNames[realm]}
                  </button>
                ),
              )}
            </div>
          </div>

          <footer>
            <span>THREE r185</span>
            <span>RAPIER 3D</span>
            <span>FIXED 60 HZ</span>
          </footer>
        </aside>
      )}

      {controlsOpen && (
        <section className="controls-modal" role="dialog" aria-modal="true">
          <div className="controls-card">
            <header>
              <div>
                <small>Input map</small>
                <h2>Controls</h2>
              </div>
              <button
                onClick={closeControls}
                aria-label="Close controls"
              >
                ×
              </button>
            </header>
            <div className="controls-grid">
              <span><kbd>W A S D</kbd><b>Move / steer</b></span>
              <span><kbd>Mouse</kbd><b>Look / strike</b></span>
              <span><kbd>Shift</kbd><b>Sprint / boost</b></span>
              <span><kbd>E</kbd><b>Interact</b></span>
              <span><kbd>F</kbd><b>Vehicle</b></span>
              <span><kbd>J</kbd><b>Strike</b></span>
              <span><kbd>Q</kbd><b>Rift pulse</b></span>
              <span><kbd>P</kbd><b>Photo mode</b></span>
              <span><kbd>R</kbd><b>Restart</b></span>
              <span><kbd>Esc</kbd><b>Pause</b></span>
            </div>
          </div>
        </section>
      )}

      {error && (
        <section className="error-overlay" role="alert" data-testid="error-overlay">
          <span>Graphics runtime report</span>
          <strong>We hit a rendering fault.</strong>
          <p>{error}</p>
          <button onClick={() => window.location.reload()}>Reload safely</button>
        </section>
      )}
    </main>
  );
}
