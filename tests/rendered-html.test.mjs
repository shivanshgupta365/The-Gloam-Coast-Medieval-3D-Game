import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const templateRoot = new URL("../", import.meta.url);

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request("http://localhost/", {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

test("server-renders the renamed Gloam Coast game shell", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("cross-origin-opener-policy"), "same-origin");
  assert.equal(
    response.headers.get("cross-origin-resource-policy"),
    "same-origin",
  );
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  assert.match(
    response.headers.get("permissions-policy") ?? "",
    /camera=\(\), microphone=\(\), geolocation=\(\)/,
  );
  const contentSecurityPolicy =
    response.headers.get("content-security-policy") ?? "";
  assert.match(contentSecurityPolicy, /frame-ancestors 'none'/);
  assert.match(contentSecurityPolicy, /wasm-unsafe-eval/);
  assert.match(contentSecurityPolicy, /connect-src 'self'/);
  assert.match(contentSecurityPolicy, /worker-src 'self' blob:/);

  const html = await response.text();
  assert.match(html, /<title>The Gloam Coast<\/title>/i);
  assert.match(html, /data-testid="game-shell"/i);
  assert.match(html, /The Gloam Coast/);
  assert.doesNotMatch(html, /Dreamer: The Gloam Coast/i);
  assert.doesNotMatch(html, /codex-preview|Your site is taking shape/i);
});

test("keeps the Gloam Coast rename while preserving legacy local saves", async () => {
  const [page, layout, packageJson, saveSource] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
    readFile(new URL("../game/save.ts", import.meta.url), "utf8"),
  ]);

  assert.match(page, /<GameExperience \/>/);
  assert.match(page, /title: "The Gloam Coast"/);
  assert.match(layout, /title: "The Gloam Coast"/);
  assert.equal(JSON.parse(packageJson).name, "the-gloam-coast");
  assert.doesNotMatch(packageJson, /react-loading-skeleton/);
  assert.match(
    saveSource,
    /SAVE_KEY = "dreamer-gloam-coast-save-v2"/,
  );
  assert.match(
    saveSource,
    /LEGACY_PREFERENCES_KEY = "dreamer-preferences"/,
  );
  await assert.rejects(
    access(new URL("../app/_sites-preview", templateRoot)),
  );
});

test("renderer lifecycle suspends hidden pages and resumes without stale deltas", async () => {
  const engine = await readFile(
    new URL("../game/engine.ts", import.meta.url),
    "utf8",
  );

  const between = (start, end) => {
    const startIndex = engine.indexOf(start);
    const endIndex = engine.indexOf(end, startIndex + start.length);
    assert.ok(startIndex >= 0, `missing lifecycle section: ${start}`);
    assert.ok(endIndex > startIndex, `missing lifecycle boundary: ${end}`);
    return engine.slice(startIndex, endIndex);
  };

  const suspend = between(
    "private suspendAnimationLoop()",
    "private resumeAnimationLoop()",
  );
  assert.match(suspend, /setAnimationLoop\(null\)/);
  assert.match(suspend, /animationLoopActive = false/);

  const resume = between(
    "private resumeAnimationLoop()",
    "private fixedUpdate(",
  );
  assert.match(resume, /lifecycle !== "ready"/);
  assert.match(resume, /document\.hidden/);
  assert.match(resume, /timer\.reset\(\)/);
  assert.match(resume, /fixedAccumulator = 0/);
  assert.match(resume, /frameSamples\.length = 0/);
  assert.match(resume, /setAnimationLoop\(this\.animate\)/);
  assert.match(resume, /animationLoopActive = true/);

  const visibility = between(
    "private onVisibilityChange = () =>",
    "private onPageHide = () =>",
  );
  assert.match(visibility, /if \(document\.hidden\)/);
  assert.match(visibility, /suspendAnimationLoop\(\)/);
  assert.match(visibility, /input\.reset\(\)/);
  assert.match(visibility, /simulation\.setBlocking\(false\)/);
  assert.match(visibility, /lastInputAt = performance\.now\(\)/);
  assert.match(visibility, /resumeAnimationLoop\(\)/);

  const blur = between(
    "private onWindowBlur = () =>",
    "private onWindowFocus = () =>",
  );
  assert.match(blur, /suspendAnimationLoop\(\)/);
  assert.match(blur, /input\.reset\(\)/);
  assert.match(blur, /simulation\.setBlocking\(false\)/);

  const focus = between(
    "private onWindowFocus = () =>",
    "private onVisibilityChange = () =>",
  );
  assert.match(focus, /document\.hidden/);
  assert.match(focus, /lastInputAt = performance\.now\(\)/);
  assert.match(focus, /resumeAnimationLoop\(\)/);

  const pageHide = between(
    "private onPageHide = () =>",
    "private onPageShow = () =>",
  );
  assert.match(pageHide, /suspendAnimationLoop\(\)/);
  assert.match(pageHide, /input\.reset\(\)/);
  assert.match(pageHide, /simulation\.setBlocking\(false\)/);
  assert.match(pageHide, /persistSave\(\)/);

  for (const event of [
    "blur",
    "focus",
    "visibilitychange",
    "pagehide",
    "pageshow",
  ]) {
    assert.match(engine, new RegExp(`addEventListener\\("${event}"`));
    assert.match(engine, new RegExp(`removeEventListener\\("${event}"`));
  }
  assert.match(
    engine,
    /isHeld\("sprint"\) \|\| this\.input\.isHeld\("boost"\)/,
  );
});

test("mounted visibility and camera presentation preserve smooth follow behavior", async () => {
  const engine = await readFile(
    new URL("../game/engine.ts", import.meta.url),
    "utf8",
  );
  const visualStart = engine.indexOf("private updateVisuals(");
  const visualEnd = engine.indexOf("private syncEnemyVisuals(", visualStart);
  assert.ok(visualStart >= 0 && visualEnd > visualStart);
  const visuals = engine.slice(visualStart, visualEnd);
  assert.match(visuals, /this\.fixedAccumulator \/ this\.fixedStep/);
  assert.match(visuals, /this\.renderedPlayerPosition\.set/);
  assert.match(visuals, /THREE\.MathUtils\.lerp/);
  assert.match(visuals, /shortestAngleDifference/);
  assert.match(visuals, /state\.travelMode === "horse"/);
  assert.match(visuals, /vehicle\.mounted/);
  assert.match(visuals, /this\.playerRoot\.visible/);
  assert.match(visuals, /rider\.visible = riderVisible/);

  const cameraStart = engine.indexOf("private updateCamera(");
  const cameraEnd = engine.indexOf(
    "private cameraObstructionDistance(",
    cameraStart,
  );
  assert.ok(cameraStart >= 0 && cameraEnd > cameraStart);
  const camera = engine.slice(cameraStart, cameraEnd);
  assert.match(camera, /1 - Math\.exp\(-delta \*/);
  assert.match(camera, /camera\.position\.lerp\(tmpDesired, smoothing\)/);
  assert.match(
    camera,
    /THREE\.MathUtils\.lerp\(this\.camera\.fov, targetFov, smoothing\)/,
  );
  assert.match(engine, /CAMERA_PROBE_OFFSETS/);
  assert.match(engine, /approximate a 0\.28 m camera sphere/);
});

test("world runtime uses the terrain HLOD while activating one detailed cell per frame", async () => {
  const world = await readFile(
    new URL("../game/gloam-world.ts", import.meta.url),
    "utf8",
  );
  const runtimeStart = world.indexOf("class WorldRuntime");
  const updateStart = world.indexOf("  update(\n", runtimeStart);
  const updateEnd = world.indexOf("    this.rain.visible", updateStart);
  assert.ok(updateStart >= 0 && updateEnd > updateStart);
  const streaming = world.slice(updateStart, updateEnd);

  assert.match(streaming, /this\.streamer\.update\(region, player, radius\)/);
  assert.match(streaming, /for \(const id of decision\.active\)/);
  assert.match(streaming, /missingActiveCells\.push\(id\)/);
  assert.match(
    streaming,
    /selectActiveCells\(region, player, radius \+ 1\)/,
  );
  assert.match(
    streaming,
    /retainedIds\.filter\(\(id\) => !decision\.active\.includes\(id\)\)/,
  );
  assert.match(streaming, /this\.pendingCellPreloads\.shift\(\)/);
  assert.match(
    streaming,
    /runtime\.group\.visible = this\.activeCellIds\.includes\(preloadId\)/,
  );
  assert.match(world, /prewarmLandmarkCells\(\)/);
  assert.match(
    world,
    /\[\.\.\.SETTLEMENTS, \.\.\.DUNGEONS, \.\.\.LAKES\]/,
  );
  assert.match(world, /this\.streamer\.preload\(landmarkIds\)/);
  assert.doesNotMatch(
    world.slice(
      world.indexOf("  prewarmLandmarkCells()"),
      world.indexOf("  warmDestination(", world.indexOf("  prewarmLandmarkCells()")),
    ),
    /this\.createCell\(id\)/,
  );
  assert.match(world, /warmDestination\(/);
  assert.match(world, /Materialize only the destination's center cell synchronously/);
  assert.match(world, /continuous-world-terrain-hlod/);
  assert.match(world, /continuous-world-landmark-hlod/);
  assert.match(world, /WORLD_HLOD_SEGMENTS = \{ x: 40, z: 30 \}/);
  assert.match(world, /this\.sun\.shadow\.autoUpdate = false/);
  assert.match(world, /refreshShadowCasters/);
  assert.match(world, /collisionBoxesNear/);
  assert.match(world, /collisionMeshesNear/);
});

test("living-world interaction and travel avoid the previous main-thread hitch paths", async () => {
  const [engine, simulation, experience] = await Promise.all([
    readFile(new URL("../game/engine.ts", import.meta.url), "utf8"),
    readFile(new URL("../game/simulation.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/GameExperience.tsx", import.meta.url), "utf8"),
  ]);
  const travelStart = engine.indexOf("  travelToLocation(");
  const travelEnd = engine.indexOf("  captureFrame(", travelStart);
  const travel = engine.slice(travelStart, travelEnd);
  assert.match(travel, /this\.world\.warmDestination/);
  assert.match(travel, /this\.teleportPhysicsBody/);
  assert.doesNotMatch(travel, /this\.resetPhysics\("gloam-coast"\)/);
  assert.match(engine, /Same-region fast travel must retain the Rapier world/);
  assert.match(engine, /this\.simulation\.facePlayer\(this\.yaw\)/);
  assert.match(engine, /visualGroundHeight/);
  assert.match(simulation, /updateContextPrompt/);
  assert.doesNotMatch(
    simulation.slice(
      simulation.indexOf("  interact()"),
      simulation.indexOf("  private speak(", simulation.indexOf("  interact()")),
    ),
    /toggleNearestVehicle/,
  );
  assert.match(experience, /snapshot\.contextPrompt \|\| snapshot\.prompt/);
  assert.match(experience, /setMobile/);
});

test("streaming snapshots are event-driven and the live tour is eight deterministic 15-second shots", async () => {
  const [engine, world] = await Promise.all([
    readFile(new URL("../game/engine.ts", import.meta.url), "utf8"),
    readFile(new URL("../game/gloam-world.ts", import.meta.url), "utf8"),
  ]);
  assert.match(engine, /export const CINEMATIC_TOUR_SHOT_SECONDS = 15/);
  assert.match(
    engine,
    /CINEMATIC_TOUR_SHOT_SECONDS \* CINEMATIC_TOUR_SHOTS\.length/,
  );
  const shotBlock = engine.slice(
    engine.indexOf("export const CINEMATIC_TOUR_SHOTS"),
    engine.indexOf("] as const satisfies", engine.indexOf("export const CINEMATIC_TOUR_SHOTS")),
  );
  assert.equal((shotBlock.match(/name: /g) ?? []).length, 8);
  assert.match(engine, /CINEMATIC_TOUR_DURATION_SECONDS/);
  assert.match(engine, /CINEMATIC_TOUR_SHOT_SECONDS - 4/);
  assert.match(engine, /this\.world\.warmDestination/);
  assert.match(engine, /if \(activeCells\) this\.simulation\.setActiveCells/);
  assert.match(world, /let activeCellsChanged: WorldCellId\[\] \| null = null/);
  assert.match(world, /return activeCellsChanged/);
});

test("mobile tour and destructive campaign controls use safe runtime policies", async () => {
  const [experience, engine, input] = await Promise.all([
    readFile(new URL("../app/GameExperience.tsx", import.meta.url), "utf8"),
    readFile(new URL("../game/engine.ts", import.meta.url), "utf8"),
    readFile(new URL("../game/input.ts", import.meta.url), "utf8"),
  ]);

  assert.match(experience, /engine\.setQuality\("performance", false\)/);
  assert.match(experience, /engine\.startCinematicTour\(\)/);
  assert.ok(
    experience.match(/window\.confirm\(/g)?.length === 2,
    "both menu and pause resets must require confirmation",
  );
  assert.doesNotMatch(input, /KeyR:\s*"reset"/);
  assert.match(input, /isEditableControl\(event\.target\)/);
  assert.match(engine, /setQuality\(preset: QualityPreset, persist = true\)/);
  assert.match(engine, /the-gloam-coast-\$\{Date\.now\(\)\}\.png/);
});
