import esbuild from "esbuild";
import fs from "node:fs/promises";
import path from "node:path";
import { buildPreviewWorker, pdfDecoderLicenses, pdfDecoders } from "./pdf-preview-assets.mjs";

const watch = process.argv.includes("--watch");
const inGithubActions = process.env.GITHUB_ACTIONS === "true";
const storeBuild = process.env.STORE_BUILD === "true";
const reactEnvironment = (
  process.env.REACT_ENV === "development" && !storeBuild
)
  ? "development"
  : "production";
const sourcemap = watch || (!storeBuild && !inGithubActions);

const root = process.cwd();
const srcDir = path.join(root, "src");
const distDir = path.join(root, "dist");

// Load the source manifest. Release builds may provide EXT_VERSION, but the
// source version remains canonical and must already match the requested tag.
const manifestPath = path.join(srcDir, "manifest.json");
const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
const packageJson = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8"));
const versionSource = await fs.readFile(path.join(srcDir, "version.ts"), "utf8");
const appVersion = versionSource.match(
  /^\s*export const APP_VERSION = ["']([^"']+)["'];?\s*$/m,
)?.[1];
const localesDir = path.join(srcDir, "_locales");
const LOCAL_DEVELOPMENT_MATCHES = new Set([
  "http://127.0.0.1/*",
  "http://localhost/*",
]);

function assertChromeExtensionVersion(version) {
  const parts = String(version).split(".");
  const valid =
    parts.length >= 1 &&
    parts.length <= 4 &&
    parts.every((part) => /^(0|[1-9]\d*)$/.test(part) && Number(part) <= 65_535) &&
    parts.some((part) => Number(part) !== 0);
  if (!valid) {
    throw new Error(
      `Invalid Chrome extension version "${version}". Use 1-4 numeric components between 0 and 65535.`,
    );
  }
}

assertChromeExtensionVersion(manifest.version);
if (packageJson.version !== manifest.version) {
  throw new Error(
    `package.json version "${String(packageJson.version)}" does not match src/manifest.json version "${manifest.version}".`,
  );
}
if (appVersion !== manifest.version) {
  throw new Error(
    `src/version.ts APP_VERSION "${String(appVersion)}" does not match src/manifest.json version "${manifest.version}".`,
  );
}
if (process.env.EXT_VERSION) {
  const requestedVersion = process.env.EXT_VERSION.replace(/^v/, "");
  assertChromeExtensionVersion(requestedVersion);
  if (requestedVersion !== manifest.version) {
    throw new Error(
      `EXT_VERSION "${process.env.EXT_VERSION}" does not match src/manifest.json version "${manifest.version}".`,
    );
  }
}

for (const localeEntry of await fs.readdir(localesDir, { withFileTypes: true })) {
  if (!localeEntry.isDirectory()) continue;
  const messagesPath = path.join(localesDir, localeEntry.name, "messages.json");
  const messages = JSON.parse(await fs.readFile(messagesPath, "utf8"));
  const description = messages?.appDescription?.message;
  if (typeof description !== "string" || description.length === 0 || description.length > 132) {
    throw new Error(
      `Locale ${localeEntry.name} appDescription must contain 1-132 characters; found ${String(description ?? "").length}.`,
    );
  }
}

await fs.rm(distDir, { recursive: true, force: true });
await fs.mkdir(distDir, { recursive: true });

if (storeBuild && Array.isArray(manifest.content_scripts)) {
  manifest.content_scripts = manifest.content_scripts
    .map((entry) => {
      if (!Array.isArray(entry.matches)) return entry;

      const filteredMatches = entry.matches.filter((match) => !LOCAL_DEVELOPMENT_MATCHES.has(match));

      return {
        ...entry,
        matches: filteredMatches,
      };
    })
    .filter((entry) => Array.isArray(entry.matches) && entry.matches.length > 0);

  if (manifest.content_scripts.length === 0) {
    delete manifest.content_scripts;
  }
}

if (storeBuild && Array.isArray(manifest.host_permissions)) {
  manifest.host_permissions = manifest.host_permissions.filter(
    (match) => !LOCAL_DEVELOPMENT_MATCHES.has(match),
  );
  if (manifest.host_permissions.length === 0) {
    delete manifest.host_permissions;
  }
}

await fs.writeFile(
  path.join(distDir, "manifest.json"),
  JSON.stringify(manifest, null, 2),
  "utf8"
);

await fs.copyFile(
  path.join(srcDir, "options", "index.html"),
  path.join(distDir, "options.html")
);
await fs.copyFile(
  path.join(srcDir, "popup", "index.html"),
  path.join(distDir, "popup.html")
);
await fs.cp(path.join(srcDir, "assets"), path.join(distDir, "assets"), {
  recursive: true,
});
await fs.cp(localesDir, path.join(distDir, "_locales"), {
  recursive: true,
});
await fs.cp(path.join(root, "licenses"), path.join(distDir, "licenses"), { recursive: true });

// Keep the PDF renderer local and outside the startup bundles. Fonts and CMaps
// are extension assets too; viewing an attachment never reaches a third party.
const pdfjs = path.join(root, "node_modules", "pdfjs-dist");
const pdfAssets = path.join(distDir, "pdf");
await fs.mkdir(pdfAssets, { recursive: true });
await fs.copyFile(path.join(srcDir, "pdf", "offscreen.html"), path.join(distDir, "pdf-renderer.html"));
const pdfBuild = path.join(pdfjs, "legacy", "build");
await fs.copyFile(path.join(pdfBuild, "pdf.min.mjs"), path.join(pdfAssets, "pdf.min.mjs"));
const workerSource = await fs.readFile(path.join(pdfBuild, "pdf.worker.mjs"), "utf8");
await fs.writeFile(path.join(pdfAssets, "pdf.worker.min.mjs"), await buildPreviewWorker(workerSource));
// The wasmUrl option is also how PDF.js resolves its local pure-JS decoders.
await fs.mkdir(path.join(pdfAssets, "decoders"), { recursive: true });
for (const name of pdfDecoders) {
  await fs.copyFile(path.join(pdfjs, "wasm", name), path.join(pdfAssets, "decoders", name));
}
for (const name of pdfDecoderLicenses) {
  await fs.copyFile(path.join(pdfjs, "wasm", name), path.join(distDir, "licenses", "PDF.js-" + name));
}
for (const directory of ["cmaps", "standard_fonts"]) {
  await fs.cp(path.join(pdfjs, directory), path.join(pdfAssets, directory), { recursive: true });
}
await fs.copyFile(path.join(pdfjs, "LICENSE"), path.join(distDir, "licenses", "PDF.js-LICENSE"));

const ctx = await esbuild.context({
  entryPoints: {
    background: path.join(srcDir, "background.ts"),
    "pdf-renderer": path.join(srcDir, "pdf", "offscreen.ts"),
    content: path.join(srcDir, "content", "index.tsx"),
    options: path.join(srcDir, "options", "index.tsx"),
    popup: path.join(srcDir, "popup", "index.ts"),
    "pwa-install-config": path.join(srcDir, "pwa-install", "config.ts"),
    "pwa-install": path.join(srcDir, "pwa-install", "index.ts"),
  },
  bundle: true,
  outdir: distDir,
  format: "iife",
  target: "chrome120",
  sourcemap,
  minifySyntax: storeBuild,
  define: {
    __MATTERMOST_DECK_E2E_DEBUG__: JSON.stringify(!storeBuild),
    "process.env.NODE_ENV": JSON.stringify(reactEnvironment),
  },
  loader: {
    ".ts": "ts",
    ".tsx": "tsx",
    ".json": "json",
    ".png": "binary",
  },
});

if (watch) {
  await ctx.watch();
  console.log("Watching extension sources...");
} else {
  await ctx.rebuild();
  await ctx.dispose();

  const contentBundle = await fs.readFile(path.join(distDir, "content.js"), "utf8");
  const debugBridgeMarkers = [
    "mattermost-deck-debug-request",
    "mattermost-deck-debug-response",
    "mattermost-deck-debug-open-thread",
    "__mattermostDeckDebug",
  ];
  const includedDebugMarkers = debugBridgeMarkers.filter((marker) => contentBundle.includes(marker));
  if (storeBuild && includedDebugMarkers.length > 0) {
    throw new Error(`Store build contains E2E debug bridge markers: ${includedDebugMarkers.join(", ")}`);
  }
  if (!storeBuild && !contentBundle.includes("mattermost-deck-debug-request")) {
    throw new Error("Development build is missing the E2E debug bridge");
  }

  if (reactEnvironment === "production") {
    const reactDevelopmentMarkers = [
      "react.development.js",
      "react-stack-top-frame",
    ];
    const javascriptBundles = (await fs.readdir(distDir))
      .filter((name) => name.endsWith(".js"));
    const affectedBundles = [];
    for (const bundleName of javascriptBundles) {
      const source = await fs.readFile(path.join(distDir, bundleName), "utf8");
      const includedMarkers = reactDevelopmentMarkers.filter((marker) => (
        source.includes(marker)
      ));
      if (includedMarkers.length > 0) {
        affectedBundles.push(
          `${bundleName} (${includedMarkers.join(", ")})`,
        );
      }
    }
    if (affectedBundles.length > 0) {
      throw new Error(
        `Production build contains React development runtime markers: ${affectedBundles.join("; ")}`,
      );
    }
  }
}
