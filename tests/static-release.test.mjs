import test from "node:test";
import assert from "node:assert/strict";
import { verifyStaticAssets } from "../scripts/verify-static-assets.mjs";
const bytes = new TextEncoder().encode("reviewed exact bytes");
test("propagating assets retry missing and stale bytes while already verified files stay checked", async () => {
  const calls = new Map(),
    delays = [];
  const assets = [
    { path: "/profile.html", bytes },
    { path: "/modules/profile.js", bytes },
  ];
  const receipt = await verifyStaticAssets({
    origin: "https://example.test",
    assets,
    wait: async (ms) => delays.push(ms),
    fetchImpl: async (url, options) => {
      assert.equal(options.headers["Cache-Control"], "no-cache");
      const path = new URL(url).pathname,
        n = (calls.get(path) ?? 0) + 1;
      calls.set(path, n);
      if (path === "/modules/profile.js" && n === 1)
        return new Response("missing", { status: 404 });
      if (path === "/modules/profile.js" && n === 2)
        return new Response("old bytes");
      return new Response(bytes);
    },
  });
  assert.equal(calls.get("/profile.html"), 1);
  assert.equal(calls.get("/modules/profile.js"), 3);
  assert.deepEqual(delays, [3000, 3000]);
  assert.equal(
    receipt.find((r) => r.path === "/modules/profile.js").attempt,
    3,
  );
});
test("permanent byte, MIME or CSP mismatch never passes bounded propagation checks", async () => {
  for (const [asset, response, reason] of [
    [
      { path: "/profile.js", bytes },
      () => new Response("wrong"),
      /SHA-256 differs/,
    ],
    [
      { path: "/profile.png", bytes, type: "image/png" },
      () => new Response(bytes, { headers: { "content-type": "image/jpeg" } }),
      /content type differs/,
    ],
    [
      { path: "/", bytes, csp: true },
      () => new Response(bytes),
      /CSP boundary missing/,
    ],
  ]) {
    let calls = 0;
    await assert.rejects(
      verifyStaticAssets({
        origin: "https://example.test",
        assets: [asset],
        attempts: 2,
        wait: async () => {},
        fetchImpl: async () => {
          calls++;
          return response();
        },
      }),
      reason,
    );
    assert.equal(calls, 2);
  }
});

test("profile accepts its canonical route and refuses other destinations before fetching", async () => {
  const origin = "https://example.test";
  for (const location of [
    "/profile",
    "/other",
    "https://elsewhere.test/profile",
  ]) {
    const urls = [];
    const check = verifyStaticAssets({
      origin,
      assets: [{ path: "/profile.html", bytes }],
      attempts: 1,
      fetchImpl: async (url, options) => {
        assert.equal(options.redirect, "manual");
        urls.push(url.href);
        if (urls.length === 1)
          return new Response(null, { status: 307, headers: { location } });
        return new Response(bytes);
      },
    });
    if (location === "/profile") {
      await check;
      assert.deepEqual(urls, [origin + "/profile.html", origin + "/profile"]);
    } else {
      await assert.rejects(check, /Unexpected profile redirect/);
      assert.deepEqual(urls, [origin + "/profile.html"]);
    }
  }
});
test("profile refuses a policy with additional network destinations", async () => {
  await assert.rejects(
    verifyStaticAssets({
      origin: "https://example.test",
      assets: [{ path: "/profile.html", bytes, csp: true }],
      attempts: 1,
      fetchImpl: async () =>
        new Response(bytes, {
          headers: {
            "content-security-policy":
              "default-src 'none'; connect-src 'self' https://elsewhere.test",
          },
        }),
    }),
    /CSP boundary missing/,
  );
});
import { checkTarget } from "../scripts/lib/cf-static.mjs";
import { readFileSync } from "node:fs";
test("only the reviewed cf production output can replace Launch Kit", () => {
  const root = ".cloudflare/output/v1/";
  const output = JSON.parse(readFileSync(root + "config.json"));
  const worker = JSON.parse(
    readFileSync(root + "workers/default/worker.config.json"),
  );
  checkTarget(output, worker);
  for (const change of [
    { previewUrls: true },
    { bindings: [{ type: "d1" }] },
    { name: "test" },
    { assets: {} },
    { routes: ["example.com/*"] },
    { main: "worker.js" },
  ]) {
    assert.throws(() => checkTarget(output, { ...worker, ...change }));
  }
  assert.throws(() =>
    checkTarget({ ...output, settings: { accountId: "other" } }, worker),
  );
  assert.throws(() =>
    checkTarget({ ...output, buildContext: { mode: "development" } }, worker),
  );
});
