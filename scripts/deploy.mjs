// MIT. Local-only release from reviewed clean pushed main to the declared static target.
// Qualification runs once: `pnpm check` already builds inside `pnpm test`, so the
// release reuses that exact tree only while its recorded manifest still matches.
// The monotonic release clock spans qualification, upload and exact live identity.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { verifyStaticAssets } from "./verify-static-assets.mjs";
import {
  createGitHubAdapter,
  createReleaseRun,
} from "./lib/release-timing.mjs";
import { accountId, verifyUpload } from "./lib/cf-static.mjs";
import { verifyBuildArtifacts } from "./lib/build-identity.mjs";

const REPO = "loftwah/app-composer-launch-kit";
const run = (command, args, options = {}) =>
  execFileSync(command, args, { encoding: "utf8", ...options });
const git = (args) => run("git", args).trim(),
  sha = git(["rev-parse", "HEAD"]);
function guard() {
  if (
    git(["branch", "--show-current"]) !== "main" ||
    git(["rev-parse", "origin/main"]) !== sha ||
    git(["rev-parse", "HEAD"]) !== sha ||
    git(["status", "--porcelain"])
  )
    throw Error("Release requires clean reviewed pushed main.");
  if (
    process.env.CLOUDFLARE_ACCOUNT_ID &&
    process.env.CLOUDFLARE_ACCOUNT_ID !== accountId
  )
    throw Error("Unexpected Cloudflare account.");
}
guard();

let github = null;
try {
  github = createGitHubAdapter({ repo: REPO });
} catch (error) {
  console.error(
    "Delivery SLA alert reporting is unavailable; a redacted pending event will be queued. " +
      error.message,
  );
}
const release = createReleaseRun({
  repo: REPO,
  project: "app-composer-launch-kit",
  sha,
  releasePath: "scripts/deploy.mjs",
  kind: "worker-static-assets",
  receiptDir: ".release/timing",
  firstEditAt: process.env.LAUNCH_KIT_FIRST_EDIT_AT,
  github,
});
await release.flushPending();

const stage = async (name, work) => {
  const started = performance.now();
  const result = await release.stage(name, work);
  console.log(
    `Release gate passed: ${name} (${((performance.now() - started) / 1000).toFixed(1)}s)`,
  );
  return result;
};

const paths = [
  "/brand/launcher.js",
  "/brand/maestro-ink.svg",
  "/brand/launcher.css",
  "/brand/space-latin-20261018.woff2",
  "/brand/composer-icon-20261022b-96.png",
  ...["linkarooie", "herethere", "linkcheck", "hello", "carryforward"].map(
    (name) => `/brand/apps/${name}-small-20261018.webp`,
  ),
  "/brand/apps/ldraw-tile-c9c2339a1296-d2e0dc4b-r2-96.webp",
  "/brand/apps/ldraw-tile-fa7a2ab6171c-010cfbd2-r2-96.webp",
  "/brand/apps/media-studio-launcher-20261118.webp",
  "/release.json",
  "/build.json",
  "/",
  "/modules/client.js",
  "/modules/processing.js",
  "/profile.html",
  "/style.css",
  "/profile.css",
  "/modules/profile.js",
  "/modules/profile-client.js",
  "/modules/profile-import.js",
  "/modules/font-coverage.js",
  "/presets.json",
  "/brand/night-signal-icon-32.png",
  "/brand/night-signal-icon-180.png",
  ...[
    "river-typography",
    "night-signal-music",
    "field-notes-editorial",
    "night-signal-artwork",
  ].flatMap((name) => [`/examples/${name}.png`, `/examples/${name}.json`]),
  "/examples/field-landscape.png",
  "/examples/night-signal-art.png",
  "/examples/night-signal-optional-art.png",
];

let target = null;
try {
  console.log(`checking ${sha.slice(0, 12)}…`);
  await stage("dependency audit", () =>
    run("pnpm", ["audit", "--audit-level", "low"], { stdio: "inherit" }),
  );
  await stage("required checks and build", () =>
    run("pnpm", ["check"], { stdio: "inherit" }),
  );
  guard();
  const checkedAssets = await stage("checked build identity", () => {
    const manifest = verifyBuildArtifacts({ expectedSha: sha });
    release.note("checkedDist", `reused ${manifest.files} checked files`);
    return paths.map((path) => ({
      path,
      bytes: readFileSync(path === "/" ? "dist/index.html" : "dist" + path),
      ...(path.endsWith(".svg") ? { type: "image/svg+xml" } : {}),
      ...(path.endsWith(".png") ? { type: "image/png" } : {}),
      ...(path.endsWith(".webp") ? { type: "image/webp" } : {}),
      ...(path.endsWith(".css") ? { type: "text/css" } : {}),
      ...(path.endsWith(".json") ? { type: "application/json" } : {}),
      ...(path === "/" || path === "/profile.html"
        ? { csp: true, type: "text/html" }
        : {}),
    }));
  });

  verifyUpload(sha);
  await stage("static-assets upload", () =>
    run(
      "pnpm",
      [
        "exec",
        "cf",
        "deploy",
        "--prebuilt",
        "--no-provision",
        "--mode",
        "production",
        "--message",
        "Launch Kit " + sha,
      ],
      {
        stdio: "inherit",
        env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: accountId },
      },
    ),
  );
  // cf writes progress to stderr. Verify the fixed public origin independently.
  target = "https://composer-launch-kit.loftwah.workers.dev";

  // The checked /build.json already names sha. Its identical bytes in the
  // bounded readback establish live identity without a second edge lookup.
  const verified = await stage("served identity and bytes", () =>
    verifyStaticAssets({ origin: target, assets: checkedAssets }),
  );

  const receipt = await release.finish({
    status: "passed",
    target,
    liveRevision: sha,
  });
  console.log(
    JSON.stringify({
      sourceSha: sha,
      origin: target,
      liveRevision: sha,
      processing: "browser-local",
      verifiedAssets: verified,
      timing: {
        status: receipt.status,
        totalMs: receipt.totalMs,
        receipt: `.release/timing/receipt-${receipt.runId}.json`,
      },
      verified: new Date().toISOString(),
    }),
  );
  console.log(
    `release ${receipt.status}: ${(receipt.totalMs / 1000).toFixed(1)}s (target ${(receipt.targetMs / 1000).toFixed(0)}s, limit ${(receipt.limitMs / 1000).toFixed(0)}s)`,
  );
} catch (error) {
  await release.fail(error, { target });
  throw error;
}
