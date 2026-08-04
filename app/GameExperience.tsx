"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createQualitySettings, emptyPerformance } from "@/game/quality";
import { getBrowserStorage, loadSavedGame } from "@/game/save";
import { createInitialState } from "@/game/simulation";
import type { GloamCoastEngine } from "@/game/engine";
import type {
  GameSnapshot,
  GraphicsFeature,
  QualityPreset,
  RegionId,
} from "@/game/types";
import {
  DUNGEONS,
  GUILDS,
  GUILD_MISSIONS,
  INVENTORY_ITEMS,
  LAKES,
  MAIN_QUEST,
  SETTLEMENTS,
  VENDORS,
  WORLD_BOUNDS,
} from "@/game/world-data";

type OverlayId =
  | "graphics"
  | "journal"
  | "map"
  | "guilds"
  | "inventory"
  | "merchant"
  | "controls";

const initialSnapshot: GameSnapshot = {
  ...createInitialState(),
  quality: createQualitySettings("auto"),
  performance: emptyPerformance(),
};

const regionNames: Record<RegionId, string> = {
  "gloam-coast": "The Gloam Coast",
  "saint-varra-ossuary": "Saint Varra's Ossuary",
  "drowned-abbey": "The Drowned Abbey",
  "blackthorn-plague-vault": "Blackthorn's Plague Vault",
};

const featureLabels: Record<GraphicsFeature, string> = {
  bloom: "Lantern bloom",
  ambientDepth: "GTAO depth",
  fog: "Coastal fog",
  particles: "Rain & embers",
  reflections: "Water reflections",
  depthOfField: "Photo depth",
};

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = Math.floor(seconds % 60);
  return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

function mapPosition(position: { x: number; z: number }) {
  const width = WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX;
  const depth = WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ;
  return {
    left: `${((position.x - WORLD_BOUNDS.minX) / width) * 100}%`,
    top: `${((position.z - WORLD_BOUNDS.minZ) / depth) * 100}%`,
  };
}

const inventoryDefinitions = new Map(
  INVENTORY_ITEMS.map((item) => [item.id, item]),
);

export function GameExperience() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<GloamCoastEngine | null>(null);
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [loading, setLoading] = useState(true);
  const [loadProgress, setLoadProgress] = useState(7);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [hasSave, setHasSave] = useState(() => {
    if (typeof window === "undefined") return false;
    const storage = getBrowserStorage();
    return Boolean(storage && loadSavedGame(storage));
  });
  const [overlay, setOverlay] = useState<OverlayId | null>(null);
  const [mobile, setMobile] = useState(
    () =>
      typeof window !== "undefined" &&
      (window.matchMedia("(pointer: coarse)").matches ||
        window.innerWidth < 820),
  );
  const [backendLabel, setBackendLabel] = useState("Surveying the coast");

  useEffect(() => {
    const pointerQuery = window.matchMedia("(pointer: coarse)");
    const updateMode = () => {
      setMobile(pointerQuery.matches || window.innerWidth < 820);
    };
    updateMode();
    pointerQuery.addEventListener("change", updateMode);
    window.addEventListener("resize", updateMode, { passive: true });
    return () => {
      pointerQuery.removeEventListener("change", updateMode);
      window.removeEventListener("resize", updateMode);
    };
  }, []);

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
        setLoadProgress((current) =>
          Math.min(93, current + 3 + Math.random() * 5),
        );
      }, 170);
      try {
        const { GloamCoastEngine } = await import("@/game/engine");
        const engine = await GloamCoastEngine.create(canvas, {
          onSnapshot: (next) => {
            if (!cancelled) setSnapshot(next);
          },
          onReady: (backend) => {
            if (cancelled) return;
            setBackendLabel(`${backend} · Rapier · TSL`);
            setLoadProgress(100);
            window.setTimeout(() => setLoading(false), 280);
          },
          onError: (message) => {
            if (!cancelled) setError(message);
          },
          onErrorClear: () => {
            if (!cancelled) setError("");
          },
          onNotice: (message) => {
            if (cancelled) return;
            setNotice(message);
            window.setTimeout(() => setNotice(""), 6500);
          },
        });
        if (cancelled) {
          engine.destroy();
          return;
        }
        engineRef.current = engine;
        if (isMobile) {
          engine.setQuality("performance", false);
          engine.startCinematicTour();
        }
      } catch (cause) {
        const message =
          cause instanceof Error ? cause.message : "Unknown graphics error";
        if (!cancelled) {
          setError(
            `GLOAM-BOOT-UI: ${message}. Reload or use a current Chrome/Safari desktop browser.`,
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
    engineRef.current?.setInputBlocked(overlay !== null);
  }, [overlay]);

  useEffect(() => {
    if (!overlay) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.code !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOverlay(null);
    };
    window.addEventListener("keydown", closeOnEscape, { capture: true });
    return () =>
      window.removeEventListener("keydown", closeOnEscape, { capture: true });
  }, [overlay]);

  useEffect(() => {
    if (overlay || snapshot.phase !== "playing") return;
    const openVendor = (event: KeyboardEvent) => {
      if (event.code !== "KeyE" || snapshot.interactionFocus?.kind !== "vendor") {
        return;
      }
      event.preventDefault();
      setOverlay("merchant");
    };
    window.addEventListener("keydown", openVendor, { capture: true });
    return () =>
      window.removeEventListener("keydown", openVendor, { capture: true });
  }, [overlay, snapshot.interactionFocus, snapshot.phase]);

  useEffect(() => {
    if (loading || !engineRef.current) return;
    if (mobile) {
      engineRef.current.setQuality("performance", false);
      engineRef.current.startCinematicTour();
    } else {
      engineRef.current.stopCinematicTour();
    }
  }, [loading, mobile]);

  const completedObjectives = snapshot.quest.completedObjectives.length;
  const totalObjectives = useMemo(
    () =>
      MAIN_QUEST.reduce(
        (total, quest) => total + quest.objectives.length,
        0,
      ),
    [],
  );
  const stage = MAIN_QUEST[snapshot.quest.stageIndex];
  const activeVendor =
    snapshot.interactionFocus?.kind === "vendor"
      ? VENDORS.find((vendor) => vendor.id === snapshot.interactionFocus?.id)
      : undefined;
  const isMenu = snapshot.phase === "menu";
  const showHud =
    !mobile &&
    !loading &&
    (snapshot.phase === "playing" ||
      snapshot.phase === "photo" ||
      snapshot.phase === "cinematic");

  return (
    <main
      className={`game-shell region-${snapshot.region} weather-${snapshot.weather}`}
      data-testid="game-shell"
    >
      <canvas
        ref={canvasRef}
        className="game-canvas"
        tabIndex={0}
        aria-label="The Gloam Coast 3D medieval adventure"
        data-testid="game-canvas"
      />

      <div className="scanlines" aria-hidden="true" />
      <div className="vignette" aria-hidden="true" />

      <header className="brand-lockup">
        <div className="brand-glyph gloam-glyph" aria-hidden="true">
          <span />
        </div>
        <div>
          <p>A dark medieval investigation</p>
          <strong>The Gloam Coast</strong>
        </div>
      </header>

      <div className="backend-chip" aria-label="Active rendering technology">
        <span className="status-dot" />
        {backendLabel}
      </div>

      {loading && (
        <section className="loading-screen" role="status" aria-live="polite">
          <div className="loading-orbit gloam-loader" aria-hidden="true">
            <i />
            <i />
            <i />
            <b />
          </div>
          <p className="eyebrow">Waking the kingdom</p>
          <h1>The Gloam Coast</h1>
          <p className="loading-copy">
            Raising cathedral walls, opening guild halls and lighting the roads
            between nine settlements.
          </p>
          <div className="loading-track">
            <span style={{ width: `${loadProgress}%` }} />
          </div>
          <small>{Math.round(loadProgress)}%</small>
        </section>
      )}

      {!loading && isMenu && !mobile && (
        <section className="menu-panel gloam-menu" data-testid="main-menu">
          <p className="eyebrow">A connected medieval investigation</p>
          <h1>
            Where bells end,
            <br />
            the <em>tide remembers.</em>
          </h1>
          <p className="menu-copy">
            Ride from a cathedral city to plague markets and cliff fortresses.
            Sail the quarantine coast. Descend into three sealed histories.
          </p>
          <div className="menu-actions">
            <button
              className="primary-button"
              onClick={() => {
                engineRef.current?.beginCampaign();
                setHasSave(true);
              }}
              data-testid="begin-expedition"
            >
              <span>
                {hasSave ? "Continue investigation" : "Begin investigation"}
              </span>
              <b aria-hidden="true">↗</b>
            </button>
            {hasSave && (
              <button
                className="secondary-button"
                onClick={() => {
                  if (
                    window.confirm(
                      "Begin a new investigation and overwrite the current local checkpoint?",
                    )
                  ) {
                    engineRef.current?.startNewCampaign();
                    setHasSave(true);
                  }
                }}
                data-testid="new-campaign"
              >
                Begin new campaign
              </button>
            )}
            <button
              className="secondary-button"
              onClick={() => engineRef.current?.startCinematicTour()}
              data-testid="cinematic-tour"
            >
              Watch 120-second world tour
            </button>
          </div>
          <div className="realm-preview-row gloam-preview-row">
            <article>
              <span className="realm-swatch city-swatch" />
              <div>
                <small>03</small>
                <strong>Cities</strong>
              </div>
            </article>
            <article>
              <span className="realm-swatch port-swatch" />
              <div>
                <small>02</small>
                <strong>Ports</strong>
              </div>
            </article>
            <article>
              <span className="realm-swatch dungeon-swatch" />
              <div>
                <small>04</small>
                <strong>Villages</strong>
              </div>
            </article>
          </div>
          <p className="menu-footnote">
            Desktop · keyboard + mouse · device-local save · ten-chapter campaign
          </p>
        </section>
      )}

      {!loading && mobile && (
        <section className="mobile-preview" data-testid="mobile-preview">
          <p className="eyebrow">Adaptive cinematic tour</p>
          <h1>A kingdom built for a larger canvas.</h1>
          <p>
            This device is running the performance tour. Open the same link on
            a desktop or laptop for combat, riding, sailing and the complete
            investigation.
          </p>
          <div className="mobile-tech">
            <span>WebGPU / WebGL 2</span>
            <span>Continuous streamed world</span>
            <span>Adaptive medieval atmosphere</span>
          </div>
        </section>
      )}

      {showHud && snapshot.phase !== "cinematic" && (
        <>
          <section className="objective-card" data-testid="objective-card">
            <div className="objective-index">
              {String(Math.min(MAIN_QUEST.length, snapshot.quest.stageIndex + 1)).padStart(
                2,
                "0",
              )}
            </div>
            <div>
              <small>
                {snapshot.currentLocation} · {stage?.title ?? "Aftermath"}
              </small>
              <strong>{snapshot.objective}</strong>
            </div>
            <div className="objective-progress">
              <span
                style={{
                  width: `${(completedObjectives / totalObjectives) * 100}%`,
                }}
              />
            </div>
          </section>

          <section className="status-cluster" aria-label="Knight status">
            <div>
              <small>Vitality</small>
              <span className="meter">
                <i
                  className="health-fill"
                  style={{ width: `${snapshot.health}%` }}
                />
              </span>
              <b>{Math.round(snapshot.health)}</b>
            </div>
            <div>
              <small>Resolve</small>
              <span className="meter">
                <i
                  className="energy-fill"
                  style={{ width: `${snapshot.stamina}%` }}
                />
              </span>
              <b>{Math.round(snapshot.stamina)}</b>
            </div>
            <footer>
              <span>{snapshot.score.toLocaleString()} renown</span>
              <span>{formatTime(snapshot.elapsed)}</span>
            </footer>
          </section>

          {snapshot.bossMaxHealth > 0 && snapshot.bossHealth > 0 && (
            <section className="boss-bar" data-testid="boss-bar">
              <div>
                <small>Inheritance of ash</small>
                <strong>{snapshot.bossName}</strong>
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

          {snapshot.dialogue && (
            <section className="dialogue-bark" data-testid="dialogue-bark">
              {snapshot.dialogue}
            </section>
          )}

          <div className="interaction-prompt" data-testid="interaction-prompt">
            <span>
              {snapshot.travelMode !== "foot"
                ? `${snapshot.travelMode.toUpperCase()} · `
                : ""}
              {snapshot.contextPrompt || snapshot.prompt}
            </span>
          </div>

          <div className="control-ribbon" aria-label="Quick controls">
            <span>
              <kbd>WASD</kbd> move
            </span>
            <span>
              <kbd>E</kbd> interact
            </span>
            <span>
              <kbd>F</kbd> mount / helm
            </span>
            <span>
              <kbd>J</kbd> strike
            </span>
            <span>
              <kbd>K</kbd> heavy
            </span>
            <button onClick={() => setOverlay("map")}>Map</button>
            <button onClick={() => setOverlay("journal")}>Journal</button>
            <button onClick={() => setOverlay("guilds")}>Guilds</button>
            <button onClick={() => setOverlay("inventory")}>Pack</button>
            <button onClick={() => setOverlay("controls")}>Controls</button>
          </div>
        </>
      )}

      {!loading && snapshot.phase === "cinematic" && !mobile && (
        <div className="cinematic-strip" data-testid="cinematic-strip">
          <small>World tour · live runtime</small>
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
            <strong>Frame the coast</strong>
          </div>
          <button onClick={() => engineRef.current?.captureFrame()}>
            Capture clean PNG
          </button>
          <button onClick={() => engineRef.current?.togglePhotoMode()}>
            Return to game
          </button>
        </section>
      )}

      {!loading && snapshot.phase === "paused" && (
        <section className="pause-panel" data-testid="pause-menu">
          <p className="eyebrow">The road waits</p>
          <h2>Investigation paused.</h2>
          <p>
            Your current location, quest state, discoveries, horse and boats
            are saved on this device.
          </p>
          <button
            className="primary-button"
            onClick={() => engineRef.current?.togglePause()}
          >
            Resume
          </button>
          <button
            className="secondary-button"
            onClick={() => {
              if (
                window.confirm(
                  "Begin a new investigation and overwrite the current local checkpoint?",
                )
              ) {
                engineRef.current?.startNewCampaign();
                setHasSave(true);
              }
            }}
          >
            Start new campaign
          </button>
        </section>
      )}

      {!loading && snapshot.phase === "results" && (
        <section className="results-panel" data-testid="results-panel">
          <p className="eyebrow">The inheritance is broken</p>
          <h2>The bells answer the sea.</h2>
          <div className="result-score">
            <small>Final renown</small>
            <strong>{snapshot.score.toLocaleString()}</strong>
            <span>marks</span>
          </div>
          <div className="result-stats">
            <span>
              <small>Journey time</small>
              <b>{formatTime(snapshot.elapsed)}</b>
            </span>
            <span>
              <small>Discoveries</small>
              <b>{snapshot.discoveries.length} / 5</b>
            </span>
            <span>
              <small>Renderer</small>
              <b>{snapshot.performance.backend}</b>
            </span>
          </div>
          <button
            className="primary-button"
            onClick={() => engineRef.current?.startNewCampaign()}
          >
            Begin another investigation
          </button>
        </section>
      )}

      {!loading && !mobile && (
        <button
          className={`lab-toggle ${overlay === "graphics" ? "active" : ""}`}
          onClick={() =>
            setOverlay((current) =>
              current === "graphics" ? null : "graphics",
            )
          }
          aria-expanded={overlay === "graphics"}
          data-testid="graphics-lab-toggle"
        >
          <span className="lab-icon" aria-hidden="true">
            ◫
          </span>
          Graphics lab
          <b>{snapshot.performance.fps || "—"} FPS</b>
        </button>
      )}

      {overlay === "graphics" && !mobile && (
        <aside className="graphics-lab" data-testid="graphics-lab">
          <header>
            <div>
              <small>Live kingdom telemetry</small>
              <h2>Graphics lab</h2>
            </div>
            <button aria-label="Close graphics lab" onClick={() => setOverlay(null)}>
              ×
            </button>
          </header>
          <div className="lab-metrics">
            <div><small>Renderer</small><strong>{snapshot.performance.backend}</strong></div>
            <div><small>Lifecycle</small><strong>{snapshot.performance.rendererState}</strong></div>
            <div><small>Frame rate</small><strong>{snapshot.performance.fps || "—"} FPS</strong></div>
            <div><small>P95 frame</small><strong>{snapshot.performance.p95FrameTime || "—"} ms</strong></div>
            <div><small>Draw calls</small><strong>{snapshot.performance.drawCalls}</strong></div>
            <div><small>Triangles</small><strong>{(snapshot.performance.triangles / 1000).toFixed(0)}k</strong></div>
            <div><small>Render scale</small><strong>{snapshot.quality.renderScale.toFixed(2)}×</strong></div>
            <div><small>Active cells</small><strong>{snapshot.performance.activeCells}</strong></div>
          </div>
          <label className="preset-select">
            <span>Quality profile</span>
            <select
              value={snapshot.quality.preset}
              onChange={(event) =>
                engineRef.current?.setQuality(
                  event.target.value as QualityPreset,
                )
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
                <span><i />{featureLabels[feature]}</span>
                <input
                  type="checkbox"
                  checked={snapshot.quality.features[feature]}
                  onChange={(event) =>
                    engineRef.current?.setFeature(feature, event.target.checked)
                  }
                  aria-label={featureLabels[feature]}
                />
              </label>
            ))}
          </div>
          <div className="realm-jump">
            <small>QA travel points</small>
            <div>
              {SETTLEMENTS.map((site) => (
                <button
                  key={site.id}
                  className={snapshot.currentLocation === site.name ? "active" : ""}
                  onClick={() => engineRef.current?.travelToLocation(site.id)}
                >
                  {site.name}
                </button>
              ))}
            </div>
          </div>
          <footer>
            <span>{regionNames[snapshot.region]}</span>
            <span>RAPIER 3D</span>
            <span>FIXED 60 HZ</span>
          </footer>
        </aside>
      )}

      {overlay === "map" && (
        <section
          className="controls-modal atlas-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Kingdom map"
        >
          <div className="controls-card atlas-card">
            <header>
              <div>
                <small>Roads, ports and sworn halls</small>
                <h2>Kingdom atlas</h2>
              </div>
              <button onClick={() => setOverlay(null)} aria-label="Close map">
                ×
              </button>
            </header>
            <div className="parchment-map" data-testid="kingdom-map">
              <div className="map-coast" aria-hidden="true" />
              <div className="map-road king-road-map" aria-hidden="true" />
              <div className="map-road salt-road-map" aria-hidden="true" />
              {[...SETTLEMENTS, ...DUNGEONS, ...LAKES].map((site) => (
                <span
                  key={site.id}
                  className={`map-marker marker-${site.kind} ${
                    snapshot.currentLocation === site.name ? "current" : ""
                  }`}
                  style={mapPosition(site.position)}
                  title={site.description}
                >
                  <i aria-hidden="true" />
                  <b>{site.name}</b>
                </span>
              ))}
              <span
                className="map-player"
                style={mapPosition(snapshot.player)}
                aria-label={`Player near ${snapshot.currentLocation}`}
              >
                ◆
              </span>
            </div>
            <footer className="atlas-legend">
              <span><i className="legend-city" /> City</span>
              <span><i className="legend-port" /> Port</span>
              <span><i className="legend-village" /> Village</span>
              <span><i className="legend-dungeon" /> Dungeon</span>
              <span><i className="legend-lake" /> Lake</span>
              <b>{snapshot.currentLocation}</b>
            </footer>
          </div>
        </section>
      )}

      {overlay === "journal" && (
        <section className="controls-modal journal-modal" role="dialog" aria-modal="true">
          <div className="controls-card journal-card">
            <header>
              <div>
                <small>Coastward investigation</small>
                <h2>Coastward journal</h2>
              </div>
              <button onClick={() => setOverlay(null)} aria-label="Close journal">×</button>
            </header>
            <div className="journal-list">
              {MAIN_QUEST.map((quest, index) => (
                <article
                  key={quest.id}
                  className={
                    snapshot.quest.completedQuests.includes(quest.id)
                      ? "complete"
                      : index === snapshot.quest.stageIndex
                        ? "active"
                        : ""
                  }
                >
                  <small>{String(index + 1).padStart(2, "0")}</small>
                  <div><strong>{quest.title}</strong><p>{quest.description}</p></div>
                  <span>
                    {snapshot.quest.completedQuests.includes(quest.id)
                      ? "Complete"
                      : index === snapshot.quest.stageIndex
                        ? "Active"
                        : "Sealed"}
                  </span>
                </article>
              ))}
            </div>
            <footer>
              <span>Discoveries {snapshot.discoveries.length}/5</span>
              <span>Settlements {SETTLEMENTS.length}</span>
              <span>Travel: {snapshot.travelMode}</span>
            </footer>
          </div>
        </section>
      )}

      {overlay === "guilds" && (
        <section
          className="controls-modal guild-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Guild ledger"
        >
          <div className="controls-card guild-card">
            <header>
              <div>
                <small>Contracts and reputation</small>
                <h2>Guild ledger</h2>
              </div>
              <button onClick={() => setOverlay(null)} aria-label="Close guild ledger">×</button>
            </header>
            <div className="guild-grid">
              {GUILDS.map((guild, index) => {
                const progress = snapshot.progression.guilds[guild.id];
                const mission = GUILD_MISSIONS.find(
                  (entry) => entry.guildId === guild.id &&
                    snapshot.progression.missions[entry.id]?.status !== "completed",
                );
                const missionState = mission
                  ? snapshot.progression.missions[mission.id]
                  : undefined;
                return (
                  <article key={guild.id} className={index === 0 ? "lantern-guild" : "ledger-guild"}>
                    <span className="guild-sigil">{index === 0 ? "✦" : "◈"}</span>
                    <small>{index === 0 ? "Adventurers’ Guild" : "Merchant Guild"}</small>
                    <h3>{guild.name}</h3>
                    <p>{guild.description}</p>
                    <footer>
                      <b>{progress.rank} rank · {progress.reputation} reputation</b>
                      <span>
                        {mission
                          ? `${missionState?.status ?? "locked"} · ${mission.title}`
                          : "All available contracts complete"}
                      </span>
                    </footer>
                  </article>
                );
              })}
            </div>
            <p className="guild-note">
              Speak with a guild steward or inspect a contract board to accept work.
            </p>
          </div>
        </section>
      )}

      {overlay === "inventory" && (
        <section
          className="controls-modal inventory-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Knight inventory"
        >
          <div className="controls-card inventory-card">
            <header>
              <div><small>Field equipment</small><h2>Travel pack</h2></div>
              <button onClick={() => setOverlay(null)} aria-label="Close inventory">×</button>
            </header>
            <div className="inventory-layout">
              <article className="equipped-panel">
                <small>Equipped</small>
                <strong>Coastward longsword</strong>
                <span>Tempered steel · upgrade {snapshot.progression.weaponTier}</span>
                <div className="equipment-rune" aria-hidden="true">†</div>
              </article>
              <div className="inventory-slots">
                {snapshot.progression.inventory.map((stack) => {
                  const item = inventoryDefinitions.get(stack.itemId);
                  return (
                    <span key={stack.itemId}>
                      <i>{String(stack.quantity).padStart(2, "0")}</i>
                      <b>{item?.name ?? stack.itemId}</b>
                      <small>{item?.description ?? "Field supply"}</small>
                    </span>
                  );
                })}
                {Array.from({ length: Math.max(1, 4 - snapshot.progression.inventory.length) }, (_, index) => (
                  <span className="empty" key={`empty-${index}`}>
                    <i>—</i><b>Empty slot</b><small>Travel light</small>
                  </span>
                ))}
              </div>
            </div>
            <footer className="inventory-footer">
              <span>{snapshot.progression.currency.toLocaleString()} crowns</span>
              <b>Armour tier {snapshot.progression.armorTier}</b>
            </footer>
          </div>
        </section>
      )}

      {overlay === "merchant" && activeVendor && (
        <section
          className="controls-modal merchant-modal"
          role="dialog"
          aria-modal="true"
          aria-label={`${activeVendor.name} merchant stock`}
        >
          <div className="controls-card merchant-card">
            <header>
              <div><small>Licensed trader</small><h2>{activeVendor.name}</h2></div>
              <button onClick={() => setOverlay(null)} aria-label="Close merchant">×</button>
            </header>
            <div className="merchant-balance">
              <span>Your purse</span>
              <strong>{snapshot.progression.currency.toLocaleString()} crowns</strong>
            </div>
            <div className="merchant-stock">
              {activeVendor.stock.map((entry) => {
                const item = inventoryDefinitions.get(entry.itemId);
                const quantity = snapshot.progression.vendorStock[activeVendor.id]?.find(
                  (stock) => stock.itemId === entry.itemId,
                )?.quantity ?? 0;
                const price = Math.max(1, Math.round(entry.price * activeVendor.priceModifier));
                return (
                  <article key={entry.itemId}>
                    <div>
                      <small>{item?.category ?? "supply"} · {quantity} in stock</small>
                      <strong>{item?.name ?? entry.itemId}</strong>
                      <p>{item?.description}</p>
                    </div>
                    <button
                      disabled={quantity <= 0 || snapshot.progression.currency < price}
                      onClick={() =>
                        engineRef.current?.purchaseFromVendor(activeVendor.id, entry.itemId)
                      }
                    >
                      {quantity <= 0 ? "Sold out" : `${price} crowns`}
                    </button>
                  </article>
                );
              })}
            </div>
            <footer className="merchant-footnote">
              Stock and purchases persist in SavedGameV3.
            </footer>
          </div>
        </section>
      )}

      {overlay === "controls" && (
        <section className="controls-modal" role="dialog" aria-modal="true">
          <div className="controls-card">
            <header>
              <div><small>Input map</small><h2>Controls</h2></div>
              <button onClick={() => setOverlay(null)} aria-label="Close controls">×</button>
            </header>
            <div className="controls-grid">
              <span><kbd>W A S D</kbd><b>Move / steer / helm</b></span>
              <span><kbd>Mouse</kbd><b>Look / strike</b></span>
              <span><kbd>Shift</kbd><b>Sprint / gallop / sail</b></span>
              <span><kbd>Space</kbd><b>Jump</b></span>
              <span><kbd>Ctrl</kbd><b>Dodge</b></span>
              <span><kbd>E</kbd><b>Interact / speak</b></span>
              <span><kbd>F</kbd><b>Mount / dismount / helm</b></span>
              <span><kbd>J</kbd><b>Sword strike</b></span>
              <span><kbd>K</kbd><b>Heavy sword strike</b></span>
              <span><kbd>Right click</kbd><b>Block</b></span>
              <span><kbd>P</kbd><b>Photo mode</b></span>
              <span><kbd>Esc</kbd><b>Pause</b></span>
            </div>
          </div>
        </section>
      )}

      {error && (
        <section className="error-overlay" role="alert" data-testid="error-overlay">
          <span>Runtime resilience report</span>
          <strong>The renderer needs attention.</strong>
          <p>{error}</p>
          <button onClick={() => setError("")}>Continue if recovered</button>
          <button onClick={() => window.location.reload()}>Reload from local save</button>
        </section>
      )}
      {notice && !error && (
        <section className="runtime-notice" role="status">
          {notice}
        </section>
      )}
    </main>
  );
}
