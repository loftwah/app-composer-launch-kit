import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { verifyBuildArtifacts } from "./build-identity.mjs";

export const accountId = "1003dc1d93af0ebea56b2f1252f89627";
export function checkTarget(output, worker) {
  assert.deepEqual(output, {
    producer: { name: "cf", version: "1.1.0" },
    settings: { accountId },
    buildContext: { isPreview: false, mode: "production" },
  });
  assert.deepEqual(worker, {
    name: "composer-launch-kit",
    compatibilityDate: "2026-10-13",
    assets: { notFoundHandling: "404-page" },
    workersDev: true,
    previewUrls: false,
  });
}

export function verifyUpload(expectedSha) {
  const root = ".cloudflare/output/v1";
  const worker = root + "/workers/default";
  const json = (path) => JSON.parse(readFileSync(path, "utf8"));
  assert.deepEqual(readdirSync(root + "/workers"), ["default"]);
  assert.deepEqual(readdirSync(worker).sort(), [
    "assets",
    "worker.config.json",
  ]);
  checkTarget(
    json(root + "/config.json"),
    json(worker + "/worker.config.json"),
  );
  return verifyBuildArtifacts({ expectedSha, root: worker + "/assets" });
}
