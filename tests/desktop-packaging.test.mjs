import assert from "node:assert/strict";
import { access, readFile, readdir, stat } from "node:fs/promises";
import test from "node:test";

const projectRoot = new URL("../", import.meta.url);

async function readJson(relativePath) {
  return JSON.parse(await readFile(new URL(relativePath, projectRoot), "utf8"));
}

async function walk(relativePath) {
  const root = new URL(relativePath, projectRoot);
  const results = [];
  async function visit(directory, prefix = "") {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const child = new URL(entry.name, `${directory.href}/`);
      const name = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await visit(child, name);
      else results.push(name);
    }
  }
  await visit(root);
  return results;
}

test("desktop wrapper has fixed commercial metadata and a static local frontend", async () => {
  const [tauri, packageJson] = await Promise.all([
    readJson("src-tauri/tauri.conf.json"),
    readJson("package.json"),
  ]);

  assert.equal(tauri.productName, "The Gloam Coast");
  assert.equal(tauri.version, "1.0.0");
  assert.equal(packageJson.version, "1.0.0");
  assert.equal(tauri.identifier, "com.shivanshgupta365.gloamcoast");
  assert.equal(tauri.build.frontendDist, "../dist-desktop");
  assert.equal(tauri.build.devUrl, "http://127.0.0.1:1420");
  assert.deepEqual(tauri.bundle.targets, ["app", "dmg"]);
  for (const document of [
    "../ASSET_LICENSES.md",
    "../CREDITS.md",
    "../THIRD_PARTY_NOTICES.md",
    "../EULA.md",
    "../PRIVACY.md",
    "../CHANGELOG.md",
    "../SUPPORT.md",
  ]) {
    assert.ok(tauri.bundle.resources.includes(document));
  }
  assert.ok(tauri.bundle.icon.includes("icons/icon.icns"));
  assert.equal(tauri.bundle.macOS.minimumSystemVersion, "14.0");
  assert.equal(tauri.bundle.macOS.hardenedRuntime, true);
  assert.equal(tauri.app.windows[0].devtools, false);
  assert.match(packageJson.scripts["desktop:web:build"], /^vite build /);
  assert.match(packageJson.scripts["desktop:package:unsigned"], /package_unsigned_dmg\.sh/);
});

test("desktop security policy blocks remote content and exposes no filesystem plugin", async () => {
  const [tauri, capability, cargo] = await Promise.all([
    readJson("src-tauri/tauri.conf.json"),
    readJson("src-tauri/capabilities/main-desktop.json"),
    readFile(new URL("src-tauri/Cargo.toml", projectRoot), "utf8"),
  ]);

  const csp = tauri.app.security.csp;
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /connect-src 'self' ipc: http:\/\/ipc\.localhost/);
  assert.doesNotMatch(csp, /https?:\/\/(?!ipc\.localhost)/);
  assert.equal(tauri.app.security.freezePrototype, true);
  assert.equal(tauri.app.security.dangerousDisableAssetCspModification, false);
  assert.deepEqual(capability.windows, ["main"]);
  assert.deepEqual(capability.permissions, ["core:default"]);
  assert.doesNotMatch(JSON.stringify(capability), /shell:|fs:|process:/);
  assert.doesNotMatch(cargo, /tauri-plugin-(fs|shell|process|http)/);
});

test("native persistence commands validate slots, JSON and bounded payloads", async () => {
  const source = await readFile(
    new URL("src-tauri/src/lib.rs", projectRoot),
    "utf8",
  );
  assert.match(source, /MAX_SAVE_BYTES: usize = 4 \* 1024 \* 1024/);
  assert.match(source, /validate_slot/);
  assert.match(source, /serde_json::from_str::<Value>/);
  assert.match(source, /create_new\(true\)/);
  assert.match(source, /file\.sync_all\(\)/);
  assert.match(source, /fs::rename\(&temporary, &path\)/);
  assert.match(source, /\.backup\.json/);
  assert.match(source, /message\.replace\(\['\\r', '\\n'\], " "\)/);
});

test("desktop Vite output is self-contained and includes game assets", async () => {
  const html = await readFile(new URL("dist-desktop/index.html", projectRoot), "utf8");
  const files = await walk("dist-desktop/");

  assert.match(html, /<title>The Gloam Coast<\/title>/);
  assert.doesNotMatch(html, /src=["']https?:\/\//i);
  assert.doesNotMatch(html, /href=["']https?:\/\//i);
  assert.ok(files.some((name) => name.endsWith(".glb")), "missing bundled GLB");
  assert.ok(
    files.some((name) => name.endsWith(".wasm") || /rapier-.*\.js$/.test(name)),
    "missing bundled Rapier runtime",
  );
  assert.ok(files.some((name) => name.endsWith(".css")), "missing bundled CSS");
  assert.ok(files.some((name) => name.endsWith(".js")), "missing bundled JavaScript");
  assert.ok(files.includes("textures/gloam/wet-slate.jpg"));
  assert.equal(files.some((name) => name.endsWith(".map")), false);

  const outputSize = (
    await Promise.all(
      files.map(async (name) => (await stat(new URL(`dist-desktop/${name}`, projectRoot))).size),
    )
  ).reduce((total, size) => total + size, 0);
  assert.ok(outputSize < 15 * 1024 * 1024, `desktop bootstrap is ${outputSize} bytes`);
  await access(new URL("dist-desktop/favicon.svg", projectRoot));
});

test("release scripts keep local packaging separate from notarized verification", async () => {
  const [packageScript, verifyScript, readinessScript] = await Promise.all([
    readFile(new URL("scripts/macos/package_unsigned_dmg.sh", projectRoot), "utf8"),
    readFile(new URL("scripts/macos/verify_dmg.sh", projectRoot), "utf8"),
    readFile(new URL("scripts/macos/check_release_readiness.sh", projectRoot), "utf8"),
  ]);

  assert.match(packageScript, /--no-sign/);
  assert.match(packageScript, /local-unsigned\.dmg/);
  assert.match(packageScript, /not Developer ID signed or notarized/);
  assert.match(verifyScript, /codesign --verify --deep --strict/);
  assert.match(verifyScript, /spctl -a -vv -t exec/);
  assert.match(verifyScript, /xcrun stapler validate/);
  assert.match(verifyScript, /hdiutil attach/);
  assert.match(readinessScript, /Developer ID Application:/);
  assert.match(readinessScript, /NOTARYTOOL_PROFILE/);
  assert.match(readinessScript, /npm audit --omit=dev --audit-level=high/);
});
