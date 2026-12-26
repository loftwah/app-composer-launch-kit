import { crc32 as referenceCRC, deflateSync } from "node:zlib";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PNG } from "pngjs";
import {
  DEFAULTS,
  validateSettings,
  inspectRaster,
  manifest,
  contrast,
  escapeHTML,
} from "../dist/modules/contract.js";
import { zip, unzip, crc32 } from "../dist/modules/archive.js";
import { validatePackage, validatePNG } from "../dist/modules/package.js";
import { encodeRaster } from "../dist/modules/processing.js";
test("settings are bounded plain data and retain exact Unicode copy", () => {
  const title = "夜の信号 📻 <signal>";
  assert.equal(validateSettings({ ...DEFAULTS, title }).title, title);
  for (const patch of [
    { version: 2 },
    { maskSpacing: 20 },
    { x: NaN },
    { background: "red" },
    { layout: "eval" },
    { transparent: "true" },
    { title: "" },
    { subtitle: "\0" },
  ])
    assert.throws(() => validateSettings({ ...DEFAULTS, ...patch }));
  assert.equal(escapeHTML('<"&'), "&lt;&quot;&amp;");
});
test("maskable whole-square treatment fits the safe circle at minimum spacing", () => {
  const s = validateSettings({ ...DEFAULTS, maskSpacing: 22 });
  assert.ok(Math.SQRT2 * (0.5 - s.maskSpacing / 100) < 0.4);
});
test("raster signature and dimensions rather than filename or MIME", () => {
  const sample = readFileSync("public/brand/night-signal-20261023.png");
  const h = inspectRaster(sample);
  assert.equal(h.format, "PNG");
  assert.ok(h.width * h.height <= 16e6);
  for (const bytes of [
    new Uint8Array(),
    new TextEncoder().encode("<svg/>"),
    sample.slice(0, 20),
  ])
    assert.throws(() => inspectRaster(bytes));
  const bomb = sample.slice();
  bomb.writeUInt32BE(100000, 16);
  assert.throws(() => inspectRaster(bomb));
});
test("ordinary and maskable entries remain independent and relative", () => {
  const m = manifest(DEFAULTS);
  assert.equal(m.icons.length, 4);
  assert.deepEqual(
    m.icons.map((i) => i.purpose),
    ["any", "any", "maskable", "maskable"],
  );
  assert.ok(
    m.icons.every((i) => i.src.startsWith("./") && i.type === "image/png"),
  );
  assert.equal(m.scope, "./");
  assert.ok(contrast("#fc5b05", "#17181b") > 4.5);
  assert.ok(contrast("#c74400", "#faf9f7") > 4.5);
});
test("ZIP checksums match zlib for unaligned views and partial words", () => {
  const data = Uint8Array.from(
    { length: 65544 },
    (_, i) => (i * 73 + (i >>> 7)) & 255,
  );
  for (let start = 0; start < 8; start++) {
    for (const length of [0, 1, 2, 3, 4, 5, 6, 7, 8, 255, 256, 65537]) {
      const view = data.subarray(start, start + length);
      assert.equal(crc32(view), referenceCRC(view));
    }
  }
});
test("ZIP round-trip is deterministic, bounded and independently recognisable", () => {
  const f = new Map([
      ["icon.png", new Uint8Array([1, 2, 3])],
      ["readme.txt", new TextEncoder().encode("hello")],
    ]),
    a = zip(f),
    b = zip(f);
  assert.deepEqual(a, b);
  assert.deepEqual(unzip(a), f);
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  for (const name of ["../a", "a/b", "A.png", "a..png", "<script>"])
    assert.throws(() => zip(new Map([[name, new Uint8Array()]])));
  for (const cut of [0, 10, a.length - 1])
    assert.throws(() => unzip(a.slice(0, cut)));
  const corrupt = a.slice();
  corrupt[38] ^= 1;
  assert.throws(() => unzip(corrupt));
});
test("package validator refuses unexpected files, versions, corrupt inventory", async () => {
  await assert.rejects(() =>
    validatePackage(
      zip(new Map([["evil.html", new TextEncoder().encode("<script>")]])),
    ),
  );
});
test("sample is a valid alpha PNG and has no existing owner identity", () => {
  const p = PNG.sync.read(
    readFileSync("public/brand/night-signal-20261023.png"),
  );
  assert.ok(p.alpha);
  assert.ok(p.width >= 512);
  assert.equal(p.data[3], 0);
});

test("actual downloaded package independently decodes all PNG outputs and preserves alpha/background semantics", async () => {
  const kit = await validatePackage(
    new Uint8Array(readFileSync("tests/fixtures/night-signal-v1.zip")),
  );
  assert.equal(kit.settings.title, "Night Signal");
  assert.equal(kit.files.size, 13);
  for (const [name, bytes] of kit.files) {
    if (!name.endsWith(".png")) continue;
    const p = PNG.sync.read(Buffer.from(bytes));
    assert.equal(
      p.width,
      name.startsWith("social") ? 1200 : Number(name.match(/\d+/)?.[0] ?? 180),
    );
    assert.equal(p.height, name.startsWith("social") ? 630 : p.width);
    const alpha = [];
    for (let i = 3; i < p.data.length; i += 4) alpha.push(p.data[i]);
    if (
      name.startsWith("maskable") ||
      name.startsWith("apple") ||
      name.startsWith("social")
    )
      assert.ok(
        alpha.every((a) => a === 255),
        name,
      );
    else
      assert.ok(
        alpha.some((a) => a === 0),
        name,
      );
  }
});
test("complete output validation rejects forged header-only and corrupt compressed PNGs even with updated inventory hash", async () => {
  const { sha256 } = await import("../dist/modules/contract.js");
  const bytes = new Uint8Array(
    readFileSync("tests/fixtures/night-signal-v1.zip"),
  );
  for (const bad of ["header", "data"]) {
    const files = unzip(bytes),
      inventory = JSON.parse(
        new TextDecoder().decode(files.get("launch-kit.json")),
      );
    let png = files.get("favicon-16.png").slice();
    if (bad === "header") png = png.slice(0, 33);
    else png[40] ^= 1;
    files.set("favicon-16.png", png);
    inventory.assets.find((a) => a.name === "favicon-16.png").sha256 =
      await sha256(png);
    files.set(
      "launch-kit.json",
      new TextEncoder().encode(JSON.stringify(inventory)),
    );
    await assert.rejects(() => validatePackage(zip(files)));
  }
});
test("invalid config version, duplicate inventory and changed manifest never become adoption candidates", async () => {
  const bytes = new Uint8Array(
    readFileSync("tests/fixtures/night-signal-v1.zip"),
  );
  for (const mutate of [
    (v) => (v.version = 100),
    (v) => (v.assets[1] = v.assets[0]),
    (v) => (v.settings.maskSpacing = 20),
  ]) {
    const files = unzip(bytes),
      v = JSON.parse(new TextDecoder().decode(files.get("launch-kit.json")));
    mutate(v);
    files.set("launch-kit.json", new TextEncoder().encode(JSON.stringify(v)));
    await assert.rejects(() => validatePackage(zip(files)));
  }
  const files = unzip(bytes);
  files.set(
    "site.webmanifest",
    new TextEncoder().encode('{"start_url":"https://evil.invalid"}'),
  );
  await assert.rejects(() => validatePackage(zip(files)));
});

test("unknown critical PNG chunks are rejected even with valid chunk CRC and asset hashes", async () => {
  const { sha256 } = await import("../dist/modules/contract.js");
  const files = unzip(
      new Uint8Array(readFileSync("tests/fixtures/night-signal-v1.zip")),
    ),
    original = files.get("favicon-16.png"),
    chunk = new Uint8Array(12),
    v = new DataView(chunk.buffer);
  chunk.set(new TextEncoder().encode("ABCD"), 4);
  v.setUint32(8, crc32(chunk.slice(4, 8)));
  const broken = new Uint8Array(original.length + 12);
  broken.set(original.slice(0, 33));
  broken.set(chunk, 33);
  broken.set(original.slice(33), 45);
  files.set("favicon-16.png", broken);
  const inventory = JSON.parse(
    new TextDecoder().decode(files.get("launch-kit.json")),
  );
  inventory.assets[0].sha256 = await sha256(broken);
  files.set(
    "launch-kit.json",
    new TextEncoder().encode(JSON.stringify(inventory)),
  );
  await assert.rejects(() => validatePackage(zip(files)), /critical/);
});
test("Composer-owned action roles consume the independently copied composer.palette/1 contract", () => {
  const tokens = readFileSync("public/brand/launcher.css", "utf8"),
    ui = readFileSync("public/style.css", "utf8");
  assert.match(tokens, /composer\.palette\/1/);
  assert.match(tokens, /--composer-brand: #fc5b05/);
  for (const role of ["action", "accent", "on-action", "focus"])
    assert.ok(ui.includes("var(--composer-" + role + ")"));
});

test("independent public contract describes static browser-local capabilities truthfully", () => {
  const c = JSON.parse(readFileSync("public/manifest.json"));
  assert.equal(c.contract, 1);
  assert.equal(c.runtime, "cloudflare-static-assets");
  assert.equal(c.processing, "browser-local");
  assert.deepEqual(c.capabilities, [
    "identity:prepare-local",
    "identity:export-local",
  ]);
  const cfg = JSON.parse(
    readFileSync(".cloudflare/output/v1/workers/default/worker.config.json"),
  );
  assert.equal(cfg.main, undefined);
  assert.equal(cfg.d1_databases, undefined);
  assert.equal(cfg.r2_buckets, undefined);
});

test("social copy is never silently replaced by an ellipsis", async () => {
  const { wrap } = await import("../dist/modules/processing.js"),
    drawn = [],
    ctx = {
      font: "",
      fillStyle: "",
      measureText: (text) => ({ width: Array.from(text).length * 10 }),
      fillText: (text) => drawn.push(text),
    };
  assert.throws(
    () => wrap(ctx, "Long exact Unicode 夜の信号", 0, 0, 30, 24, 1, "#000000"),
    /exact text is preserved/,
  );
  assert.deepEqual(drawn, []);
  wrap(ctx, "Signal", 0, 0, 300, 24, 1, "#000000");
  assert.deepEqual(drawn, ["Signal"]);
  drawn.length = 0;
  wrap(ctx, "One two three", 0, 0, 70, 24, 2, "#000000");
  assert.deepEqual(drawn, ["One two", "three"]);

  const poster = [],
    posterCtx = {
      font: "",
      fillStyle: "",
      measureText: (text) => ({ width: Array.from(text).length * 15.1 }),
      fillText: (text) => poster.push(text),
    };
  // Native poster regression: at 510px the subtitle wrapped between "a" and
  // "ssets"; 15.1px per code point reproduces that exact overflow.
  wrap(
    posterCtx,
    "Icons, profile cards and launch assets",
    0,
    0,
    510,
    32,
    3,
    "#000000",
  );
  assert.deepEqual(poster, ["Icons, profile cards and launch", "assets"]);
  assert.equal(poster.join(" "), "Icons, profile cards and launch assets");
  for (const line of poster)
    assert.ok(!line.includes("…") && !line.includes("..."));
});

test("opaque export preserves valid native PNGs and repairs translucent native encodes", async () => {
  const data = Uint8Array.of(24, 48, 96, 252, 35, 59, 110, 255);
  const image = new PNG({ width: 2, height: 1 });
  image.data.set(data);
  const translucent = PNG.sync.write(image);
  image.data[3] = 255;
  const opaque = PNG.sync.write(image);
  const existing = Object.getOwnPropertyDescriptor(
    globalThis,
    "createImageBitmap",
  );
  Object.defineProperty(globalThis, "createImageBitmap", {
    configurable: true,
    value: async () => ({ width: 2, height: 1, close() {} }),
  });
  try {
    const canvas = {
      width: 2,
      height: 1,
      toBlob(callback) {
        callback(new Blob([translucent], { type: "image/png" }));
      },
      getContext() {
        return { getImageData: () => ({ data }) };
      },
    };
    const args = [
      "social-1200x630.png",
      "Social preview",
      new AbortController().signal,
    ];
    await assert.rejects(validatePNG(translucent, true), /opaque background/);
    const repaired = await encodeRaster(canvas, ...args, true);
    await validatePNG(repaired.bytes, true);
    assert.deepEqual(
      PNG.sync.read(Buffer.from(repaired.bytes)).data,
      image.data,
    );
    const preserved = await encodeRaster(
      {
        ...canvas,
        toBlob(callback) {
          callback(new Blob([opaque], { type: "image/png" }));
        },
        getContext() {
          assert.fail("Valid native bytes must not be re-encoded");
        },
      },
      ...args,
      true,
    );
    assert.deepEqual(Buffer.from(preserved.bytes), opaque);
  } finally {
    if (existing)
      Object.defineProperty(globalThis, "createImageBitmap", existing);
    else delete globalThis.createImageBitmap;
  }
});

test("PNG opacity follows decoded alpha across filters and stream boundaries", async () => {
  const width = 1200,
    height = 9;
  const image = new PNG({ width, height });
  image.data.fill(255);
  for (const colorType of [4, 6]) {
    for (let filterType = 0; filterType <= 4; filterType++) {
      const encode = () => PNG.sync.write(image, { colorType, filterType });
      await validatePNG(encode(), true);
      for (const pixel of [0, 1, width, width + 1, width * height - 1]) {
        image.data[pixel * 4 + 3] = 254;
        const bytes = encode();
        await validatePNG(bytes);
        await assert.rejects(validatePNG(bytes, true), /opaque background/);
        image.data[pixel * 4 + 3] = 255;
      }
    }
  }
});

test("PNG scanlines without opacity checks still enforce every filter and the exact length", async () => {
  const width = 1200,
    height = 9,
    stride = width * 4 + 1;
  const png = PNG.sync.write(new PNG({ width, height }));
  function encode(raw) {
    const compressed = deflateSync(raw);
    const data = Buffer.concat([Buffer.from("IDAT"), compressed]);
    const length = Buffer.alloc(4),
      checksum = Buffer.alloc(4);
    length.writeUInt32BE(compressed.length);
    checksum.writeUInt32BE(referenceCRC(data));
    return Buffer.concat([
      png.subarray(0, 33),
      length,
      data,
      checksum,
      png.subarray(-12),
    ]);
  }
  const rows = Buffer.alloc(stride * height);
  await validatePNG(encode(rows));
  await assert.rejects(validatePNG(encode(rows.subarray(1))), /incomplete/);
  await assert.rejects(
    validatePNG(encode(Buffer.concat([rows, Buffer.alloc(1)]))),
    /exceeds/,
  );
  rows[stride * (height - 1)] = 5;
  await assert.rejects(validatePNG(encode(rows)), /filter/);
});
