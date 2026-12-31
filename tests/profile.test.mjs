import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import {
  recipe,
  validateRecipe,
  RENDERER,
  PRESETS,
} from "../dist/modules/profile.js";
import { withRenderer, renderFile } from "../scripts/profile-render.mjs";
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
test("profile contract binds the bundled font and rejects unknown version, scripts and poor contrast", async () => {
  assert.equal(
    digest(await readFile("public/brand/space-latin-20261018.woff2")),
    RENDERER.fontSha256,
  );
  const r = recipe();
  assert.equal(
    validateRecipe({
      ...r,
      renderer: {
        fontSha256: RENDERER.fontSha256,
        font: RENDERER.font,
        version: RENDERER.version,
        id: RENDERER.id,
      },
    }).text.name,
    r.text.name,
  );
  assert.throws(() => validateRecipe({ ...r, version: 2 }), /Unsupported/);
  assert.throws(
    () => validateRecipe({ ...r, text: { ...r.text, name: "日本語" } }),
    /font coverage/,
  );
  assert.throws(
    () =>
      validateRecipe({
        ...r,
        colors: { ...r.colors, ink: r.colors.background },
      }),
    /contrast/,
  );
  const exact = "Zoë O’Connell — public work\nCafé & co.";
  assert.equal(
    validateRecipe({ ...r, text: { ...r.text, name: exact } }).text.name,
    exact,
  );
});
test("same browser and CLI renderer preserves exact recipe, validates all image roles and rejects overflow", async () => {
  await withRenderer(async ({ page }) => {
    const art = await readFile("public/brand/night-signal-20261023.png"),
      ref = { path: "portrait.png", sha256: digest(art), included: false };
    const r = recipe("portrait");
    r.assets = { portrait: ref, banner: { ...ref, path: "banner.png" } };
    const result = await page.evaluate(
      async ({ r, base64, presets }) => {
        const { renderProfile } = await import("/modules/profile.js");
        const blob = new Blob([
          Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)),
        ]);
        const reject = async (candidate, blobs) => {
          try {
            await renderProfile(candidate, blobs);
            return "ACCEPTED";
          } catch (error) {
            return error.message;
          }
        };
        const missing = await reject(r, {}),
          bad = await reject(
            {
              ...r,
              assets: {
                portrait: { ...r.assets.portrait, sha256: "0".repeat(64) },
              },
            },
            { portrait: blob },
          );
        const good = await renderProfile(r, { portrait: blob, banner: blob });
        const duplicate = await renderProfile(r, {
          portrait: blob,
          banner: blob,
        });
        const names = [];
        for (const preset of presets) {
          const p = {
            ...r,
            preset: { id: preset.id, version: 1 },
            colors: {
              background: preset.background,
              ink: preset.ink,
              accent: preset.accent,
            },
          };
          names.push(
            (await renderProfile(p, { portrait: blob, banner: blob })).recipe
              .preset.id,
          );
        }
        const overflow = await reject(
          {
            ...r,
            text: {
              ...r.text,
              name: "W".repeat(100),
              description: "W".repeat(240),
            },
          },
          { portrait: blob, banner: blob },
        );
        const unreferenced = await reject(
          { ...r, assets: {} },
          { portrait: blob },
        );
        return {
          missing,
          bad,
          hash: good.asset.sha256,
          duplicate: duplicate.asset.sha256,
          exact: good.recipe.text,
          dimensions: [good.asset.width, good.asset.height],
          names,
          overflow,
          unreferenced,
        };
      },
      { r, base64: art.toString("base64"), presets: PRESETS },
    );
    assert.match(result.missing, /Select the original portrait/);
    assert.match(result.bad, /does not match/);
    assert.match(result.unreferenced, /reference and digest/);
    assert.equal(result.hash, result.duplicate);
    assert.deepEqual(result.exact, r.text);
    assert.deepEqual(result.dimensions, [1200, 630]);
    assert.deepEqual(
      result.names,
      PRESETS.map((p) => p.id),
    );
    assert.match(result.overflow, /readable size/);
  });
});
test("local command works without external networking and names missing assets", async () => {
  const root = await mkdtemp(join(tmpdir(), "launch-kit-profile-test-"));
  try {
    await writeFile(join(root, "recipe.json"), JSON.stringify(recipe()));
    const first = await renderFile(
      join(root, "recipe.json"),
      join(root, "first"),
    );
    const second = await renderFile(
      join(root, "recipe.json"),
      join(root, "second"),
    );
    assert.equal(first.outputs[0].sha256, second.outputs[0].sha256);
    assert.match(first.externalNetworking, /blocked before page load/);
    // Report the actual Chromium build rather than pinning one Playwright release.
    assert.match(first.browser, /^\d+\.\d+\.\d+\.\d+$/);
    const missing = recipe("editorial");
    missing.assets.banner = {
      path: "missing.png",
      sha256: "0".repeat(64),
      included: false,
    };
    await writeFile(join(root, "missing.json"), JSON.stringify(missing));
    await assert.rejects(
      renderFile(join(root, "missing.json"), join(root, "missing")),
      /Missing banner source/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("focused editor preserves exact seed text and exports only requested icons", async () => {
  await withRenderer(async ({ page, origin }) => {
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(origin + "/profile.html?example=night-signal-music");
    await page
      .getByText("Rendered locally · actual PNG decoded.", { exact: false })
      .waitFor();
    assert.equal(
      await page.getByLabel("Name", { exact: true }).inputValue(),
      "Night Signal",
    );
    const seed = {
      format: "linkarooie.profile-snapshot",
      version: 1,
      profile: {
        id: "https://showcase.loftwah.com/river",
        revision: "snapshot-proof",
      },
      text: {
        name: "River — snapshot",
        handle: "river",
        description: "Exact public words\nCafé & co.",
        alt: "Public profile card",
      },
    };
    await page.locator("#recipe").setInputFiles({
      name: "snapshot.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(seed)),
    });
    await page.waitForFunction(() =>
      document
        .getElementById("technical")
        .textContent.includes("snapshot-proof"),
    );
    assert.equal(
      await page.getByLabel("Name", { exact: true }).inputValue(),
      seed.text.name,
    );
    assert.equal(
      await page.getByLabel("Introduction", { exact: true }).inputValue(),
      seed.text.description,
    );
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    const words = "Zoë O’Connell — public work";
    await page.getByLabel("Name", { exact: true }).fill(words);
    await page
      .getByText("Rendered locally · actual PNG decoded.", { exact: false })
      .waitFor();
    assert.equal(
      await page.getByLabel("Name", { exact: true }).inputValue(),
      words,
    );
    await page.goto(origin + "/?operation=icons");
    await page
      .getByText("Generated · actual PNG files decoded", { exact: false })
      .waitFor();
    assert.equal(await page.locator(".social-preview").isVisible(), false);
    assert.equal(
      await page
        .locator("#asset-list")
        .getByText("social-1200x630.png", { exact: true })
        .count(),
      0,
    );
    assert.equal(await page.locator("#asset-list .asset-row").count(), 12);
    assert.deepEqual(errors, []);
  });
});

test("a delayed recipe read cannot overwrite newer edits or a newer recipe", async () => {
  await withRenderer(async ({ page, origin }) => {
    page.setDefaultTimeout(10000);
    await page.addInitScript(() => {
      const original = File.prototype.text;
      File.prototype.text = function () {
        if (this.name === "older.json")
          return new Promise((resolve) => {
            window.finishOlderRead = () => original.call(this).then(resolve);
          });
        return original.call(this);
      };
    });
    await page.goto(origin + "/profile.html");
    await page
      .getByText("Rendered locally · actual PNG decoded.", { exact: false })
      .waitFor();
    const older = recipe();
    older.text.name = "Obsolete imported name";
    const file = {
      name: "older.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(older)),
    };
    await page.locator("#recipe").setInputFiles(file);
    await page.waitForFunction(
      () => typeof window.finishOlderRead === "function",
    );
    await page.getByLabel("Name", { exact: true }).fill("Latest owner edit");
    await page.evaluate(() => window.finishOlderRead());
    assert.equal(
      await page.getByLabel("Name", { exact: true }).inputValue(),
      "Latest owner edit",
    );
    await page.evaluate(() => {
      window.finishOlderRead = undefined;
    });
    await page.locator("#recipe").setInputFiles(file);
    await page.waitForFunction(
      () => typeof window.finishOlderRead === "function",
    );
    const newer = recipe();
    newer.text.name = "Newest chosen recipe";
    await page.locator("#recipe").setInputFiles({
      name: "newer.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(newer)),
    });
    await page.waitForFunction(
      () =>
        document.querySelector('input[name="name"]').value ===
        "Newest chosen recipe",
    );
    await page.evaluate(() => window.finishOlderRead());
    assert.equal(
      await page.getByLabel("Name", { exact: true }).inputValue(),
      "Newest chosen recipe",
    );
  });
});

test("profile controls receive real pointer clicks and recipe picker stays inside its label", async () => {
  await withRenderer(async ({ page, origin }) => {
    page.setDefaultTimeout(2000);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(origin + "/profile.html?example=night-signal-music");
      await page
        .getByText("Rendered locally · actual PNG decoded.", { exact: false })
        .waitFor();
      const name = page.getByLabel("Name", { exact: true });
      await name.click();
      assert.equal(
        await name.evaluate((node) => node === document.activeElement),
        true,
      );
      await name.press("End");
      await name.pressSequentially(" live");
      assert.equal(await name.inputValue(), "Night Signal live");
      await page.getByRole("button", { name: /Face \/ forward/ }).click();
      assert.equal(
        await page
          .getByRole("button", { name: /Face \/ forward/ })
          .getAttribute("aria-pressed"),
        "true",
      );
      const picker = page.locator("#recipe"),
        label = page.locator("label.file-button").filter({ has: picker });
      // Read both boxes in one layout pass while the preview re-renders.
      const [inputBounds, labelBounds] = await label.evaluate((node) =>
        [node.querySelector("#recipe"), node].map((element) =>
          element.getBoundingClientRect().toJSON(),
        ),
      );
      assert.ok(inputBounds && labelBounds);
      for (const key of ["x", "y"])
        assert.ok(
          Math.abs(inputBounds[key] - labelBounds[key]) <= 2,
          `${width}px ${key} picker is inside its own label`,
        );
      assert.ok(inputBounds.width <= labelBounds.width + 2);
      assert.ok(inputBounds.height <= labelBounds.height + 2);
      const chooserPromise = page.waitForEvent("filechooser");
      await label.click();
      const chooser = await chooserPromise;
      await chooser.setFiles({
        name: "chosen.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(recipe())),
      });
      await page.waitForFunction(
        () =>
          document.querySelector('input[name="name"]').value === "River Morgan",
      );
    }
  });
});

test("profile uses the saved theme and exposes the real toggle state", async () => {
  await withRenderer(async ({ page, origin }) => {
    const state = () =>
      page.evaluate(() => {
        const button = document.getElementById("theme");
        return {
          theme: document.documentElement.dataset.theme,
          label: button?.getAttribute("aria-label"),
          pressed: button?.getAttribute("aria-pressed"),
          saved: localStorage.getItem("launch-kit:theme"),
        };
      });

    // Dark is the default, announced as a pressed dark-theme toggle.
    await page.goto(origin + "/profile.html");
    assert.deepEqual(await state(), {
      theme: "dark",
      label: "Dark theme",
      pressed: "true",
      saved: null,
    });

    // A click changes the announced state and saves the shared preference.
    await page.getByRole("button", { name: "Dark theme" }).click();
    assert.deepEqual(await state(), {
      theme: "light",
      label: "Dark theme",
      pressed: "false",
      saved: "light",
    });

    // Reopening honours the saved choice instead of returning to dark.
    await page.reload();
    assert.deepEqual(await state(), {
      theme: "light",
      label: "Dark theme",
      pressed: "false",
      saved: "light",
    });

    // The editor and Help read the very same key.
    await page.goto(origin + "/help.html");
    assert.equal(
      await page.evaluate(() => document.documentElement.dataset.theme),
      "light",
    );
    await page.goto(origin + "/");
    assert.equal(
      await page.evaluate(() => document.documentElement.dataset.theme),
      "light",
    );
    assert.equal(
      await page
        .getByRole("button", { name: "Dark theme" })
        .getAttribute("aria-pressed"),
      "false",
    );
  });
});

test("profile keeps dark and a working toggle when storage is denied", async () => {
  await withRenderer(async ({ page, origin }) => {
    await page.context().addInitScript(() => {
      Object.defineProperty(window, "localStorage", {
        configurable: true,
        get() {
          throw new DOMException("Storage denied", "SecurityError");
        },
      });
    });
    const denied = await page.context().newPage();
    await denied.goto(origin + "/profile.html");
    const theme = () =>
      denied.evaluate(() => document.documentElement.dataset.theme);
    assert.equal(await theme(), "dark");
    const toggle = denied.getByRole("button", { name: "Dark theme" });
    await toggle.click();
    assert.equal(await theme(), "light");
    assert.equal(await toggle.getAttribute("aria-pressed"), "false");
  });
});

test("choosing a comparison keeps its exact PNG, crop and keyboard position", async () => {
  await withRenderer(async ({ page, origin }) => {
    await page.goto(origin + "/profile.html?example=night-signal-artwork");
    await page.waitForSelector("#download:enabled");
    await page.click("#compare");
    const choice = page.locator(".comparison").nth(2);
    const hash = await choice.locator("img").evaluate(async (img) => {
      const bytes = await (await fetch(img.src)).arrayBuffer();
      return Array.from(
        new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
      );
    });
    await choice.press("Enter");
    await page.waitForSelector("#comparisons:empty", { state: "attached" });
    assert.equal(await page.inputValue("#banner-fit"), "contain");
    assert.equal(
      await page.evaluate(() => document.activeElement.id),
      "compare",
    );
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.click("#download"),
    ]);
    assert.equal(
      digest(await readFile(await download.path())),
      Buffer.from(hash).toString("hex"),
    );
    assert.equal(
      await page.locator("#preview img").evaluate((img) => img.naturalWidth),
      1200,
    );
  });
});

test("cancelling an artwork read keeps the previous exports and ignores the late file", async () => {
  await withRenderer(async ({ page, origin }) => {
    await page.goto(origin + "/profile.html?example=river-typography");
    await page.waitForSelector("#download:enabled");
    const initial = await page.textContent("#technical");
    await page.evaluate(() => {
      const original = File.prototype.arrayBuffer;
      File.prototype.arrayBuffer = async function () {
        await new Promise((resolve) => (window.releaseRead = resolve));
        return original.call(this);
      };
    });
    await page.setInputFiles("#banner", "public/examples/field-landscape.png");
    await page.waitForFunction(() => !!window.releaseRead);
    await page.click("#cancel");
    await page.evaluate(() => window.releaseRead());
    assert.equal(await page.isEnabled("#download"), true);
    assert.equal(await page.isEnabled("#export-profile"), true);
    assert.equal(await page.textContent("#technical"), initial);
    assert.match(await page.textContent("#banner-info"), /No banner/);
  });
});

test("crop comparisons preserve the editor, offer a standalone ZIP and apply those exact bytes", async () => {
  await withRenderer(async ({ page, origin, externalRequestsBlocked }) => {
    page.setDefaultTimeout(10000);
    const grab = async (id) => {
      const [file] = await Promise.all([
        page.waitForEvent("download"),
        page.click(id),
      ]);
      return readFile(await file.path());
    };
    await page.goto(origin + "/index.html");
    await page.click("[data-sample=field-notes]");
    await page.waitForSelector("#compare-crops:enabled");
    const original = await grab("#export");
    await page.click("#compare-crops");
    await page.keyboard.press("Escape");
    assert.equal(
      await page.evaluate(() => document.activeElement.id),
      "compare-crops",
    );
    await page.click("#compare-source");
    await page.waitForSelector("#crop-options label:nth-child(3)");
    assert.equal(await page.locator("#crop-options img").count(), 15);
    assert.equal(digest(await grab("#crop-export")), digest(original));
    await page.getByRole("radio", { name: "Whole image" }).check();
    const selected = await grab("#crop-export");
    assert.notEqual(digest(selected), digest(original));
    assert.equal(await page.inputValue("[name=fit]"), "cover");
    await page.click("#crop-apply");
    assert.equal(
      await page.evaluate(() => document.activeElement.id),
      "preview-heading",
    );
    await page.waitForSelector("#export:enabled");
    assert.equal(
      await page.evaluate(() => document.activeElement.id),
      "preview-heading",
    );
    assert.equal(await page.inputValue("[name=fit]"), "contain");
    assert.equal(digest(await grab("#export")), digest(selected));
    assert.equal(externalRequestsBlocked(), 0);
  });
});

test("editing the title while a local source decodes never exports the old artwork", async () => {
  await withRenderer(async ({ page, origin }) => {
    page.setDefaultTimeout(8000);
    await page.goto(origin + "/index.html");
    await page.waitForSelector("#export:enabled");
    await page.evaluate(() => {
      const original = File.prototype.arrayBuffer;
      File.prototype.arrayBuffer = async function () {
        await new Promise((resolve) => (window.releaseRead = resolve));
        return original.call(this);
      };
    });
    const file = "public/examples/field-landscape.png";
    await page.setInputFiles("#source", file);
    await page.waitForFunction(() => !!window.releaseRead);
    await page.fill("[name=title]", "Morning Walk");
    await page.evaluate(() => window.releaseRead());
    await page.waitForSelector("#export:enabled");
    const exported = JSON.parse(await page.textContent("#package-view"));
    assert.equal(exported.source.sha256, digest(await readFile(file)));
    assert.equal(exported.settings.title, "Morning Walk");
    await page.setInputFiles("#source", file);
    await page.fill("[name=title]", "Another edit");
    await page.click("#cancel");
    await page.evaluate(() => window.releaseRead());
    assert.equal(await page.isEnabled("#export"), false);
    assert.equal(await page.isEnabled("#compare-crops"), false);
  });
});
test("replace loaded artwork directly but require the matching original when reopening a recipe", async () => {
  await withRenderer(async ({ page, origin }) => {
    page.setDefaultTimeout(5000);
    await page.goto(origin + "/profile.html?example=night-signal-artwork");
    await page.waitForSelector("#download:enabled");
    const input = page.locator("#banner");
    await page
      .getByLabel("Replace banner", { exact: true })
      .setInputFiles("public/examples/field-landscape.png");
    await page.waitForSelector("#download:enabled");
    assert.match(await page.textContent("#banner-info"), /field-landscape.png/);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.click("#export-recipe"),
    ]);
    const saved = await readFile(await download.path());
    await page.setInputFiles("#recipe", {
      name: "saved.json",
      mimeType: "application/json",
      buffer: saved,
    });
    await page.getByText(/Choose the original banner/).waitFor();
    await input.setInputFiles("public/examples/night-signal-optional-art.png");
    await page.waitForSelector('#banner[aria-invalid="true"]');
    assert.equal(await page.isEnabled("#download"), false);
    await input.setInputFiles("public/examples/field-landscape.png");
    await page.waitForSelector("#download:enabled");
    assert.equal(await input.getAttribute("aria-invalid"), "false");
    await page.click("#remove-banner");
    assert.equal(
      await input.evaluate((el) => el === document.activeElement),
      true,
    );
  });
});
test("reopen a ZIP, recover the exact PNG offline and match renamed originals by content", async () => {
  await withRenderer(async ({ page, origin }) => {
    page.setDefaultTimeout(8000);
    await page.goto(origin + "/profile.html?example=night-signal-artwork");
    await page.waitForSelector("#download:enabled");
    await page.setInputFiles(
      "#portrait",
      "public/examples/field-landscape.png",
    );
    await page.waitForSelector("#download:enabled");
    const take = async (id) => {
      const [d] = await Promise.all([
        page.waitForEvent("download"),
        page.click("#" + id),
      ]);
      return readFile(await d.path());
    };
    const png = await take("download");
    const file = {
      name: "card.zip",
      mimeType: "application/zip",
      buffer: await take("export-profile"),
    };
    const source = async (name, path) => ({
      name,
      mimeType: "image/png",
      buffer: await readFile("public/examples/" + path + ".png"),
    });
    const portrait = await source("renamed.png", "field-landscape"),
      banner = await source("other.png", "night-signal-optional-art");
    await page.context().setOffline(true);
    await page.setInputFiles("#recipe", file);
    await page.waitForSelector("#recover:visible");
    assert.deepEqual(await take("recover"), png);
    assert.equal(await page.isEnabled("#download"), false);
    await page.setInputFiles("#recipe", [portrait, file]);
    await page.waitForSelector('#recipe[aria-invalid="true"]');
    assert.deepEqual(await take("recover"), png);
    await page.setInputFiles("#recipe", [banner, file, portrait]);
    await page.waitForSelector("#download:enabled");
    assert.deepEqual(await take("download"), png);
    assert.match(await page.textContent("#portrait-info"), /renamed.png/);
    await page.fill("[name=name]", "Reopened");
    await page.waitForSelector("#download:enabled");
    assert.notDeepEqual(await take("download"), png);
  });
});

test("reject edited ZIP receipts, unexpected members and changed PNGs even with valid ZIP checksums", async () => {
  const { openArchive, cardReceipt } =
    await import("../dist/modules/profile-import.js");
  const { zip } = await import("../dist/modules/archive.js");
  const source = await readFile("public/examples/river-typography.png");
  const settings = JSON.parse(
    await readFile("public/examples/river-typography.json", "utf8"),
  );
  const sha256 = createHash("sha256").update(source).digest("hex");
  const name = "profile-" + sha256 + ".png";
  const receipt = cardReceipt(settings, { sha256, name });
  const files = new Map([
    [name, source],
    ["share-card.json", Buffer.from(JSON.stringify(receipt))],
    ["profile-card.json", Buffer.from(JSON.stringify(settings))],
  ]);
  const read = () => openArchive(new File([zip(files)], "card.zip"));
  assert.equal((await read()).image.name, name);
  files.set("extra.json", Buffer.from("{}"));
  await assert.rejects(read(), /one saved/);
  files.delete("extra.json");
  files.set(name, source.subarray(0, 60));
  await assert.rejects(read(), /don’t match/);
  files.set(name, source);
  receipt.text.name = "Unexpected";
  files.set("share-card.json", Buffer.from(JSON.stringify(receipt)));
  await assert.rejects(read(), /don’t match/);
});

test("comparison sheet and editable ZIPs use all five exact previews without replacing the editor", async () => {
  const { PNG } = await import("pngjs");
  const { unzip } = await import("../dist/modules/archive.js");
  await withRenderer(async ({ page, origin }) => {
    await page.goto(origin + "/profile.html?example=night-signal-artwork");
    await page.waitForSelector("#download:enabled");
    const original = await page.locator("#preview img").getAttribute("src");
    await page.click("#compare");
    await page.waitForSelector("#comparisons .comparison");
    const take = async (button) => {
      const [file] = await Promise.all([
        page.waitForEvent("download"),
        button.click(),
      ]);
      return readFile(await file.path());
    };
    const sheet = PNG.sync.read(
      await take(page.locator("#comparisons button").first()),
    );
    assert.equal(sheet.width, 1320);
    assert.equal(sheet.height, 3780);
    for (const [i, preset] of PRESETS.entries()) {
      const button = page.locator(".comparison").nth(i);
      const preview = await button
        .locator("img")
        .evaluate(async (img) =>
          Array.from(
            new Uint8Array(
              await crypto.subtle.digest(
                "SHA-256",
                await (await fetch(img.src)).arrayBuffer(),
              ),
            ),
          ),
        );
      const pack = unzip(
        await take(
          page.getByRole("button", { name: "Save " + preset.name + " ZIP" }),
        ),
      );
      assert.equal(
        JSON.parse(new TextDecoder().decode(pack.get("profile-card.json")))
          .preset.id,
        preset.id,
      );
      const png = pack.get(
        "profile-" + Buffer.from(preview).toString("hex") + ".png",
      );
      assert.ok(png);
      const decoded = PNG.sync.read(Buffer.from(png));
      for (let y = 0; y < 630; y++) {
        const pos = ((i * 744 + 114 + y) * 1320 + 60) * 4;
        assert.ok(
          sheet.data
            .subarray(pos, pos + 4800)
            .equals(decoded.data.subarray(y * 4800, (y + 1) * 4800)),
        );
      }
    }
    assert.equal(
      await page.locator("#preview img").getAttribute("src"),
      original,
    );
    await page.locator('input[name="name"]').fill("Changed");
    assert.equal(await page.locator("#comparisons button").count(), 0);
  });
});

test("phone comparison shows each ZIP receipt and brings the chosen PNG back into reach", async () => {
  await withRenderer(async ({ page, origin }) => {
    await page.setViewportSize({ width: 320, height: 690 });
    await page.goto(origin + "/profile.html?example=night-signal-artwork");
    await page.waitForSelector("#download:enabled");
    await page.click("#compare");
    const pick = page.locator(".comparison").nth(4);
    const save = page.locator("#comparisons .secondary").last();
    await pick.waitFor();
    const bytes = await pick
      .locator("img")
      .evaluate(async (img) =>
        Array.from(
          new Uint8Array(
            await crypto.subtle.digest(
              "SHA-256",
              await (await fetch(img.src)).arrayBuffer(),
            ),
          ),
        ),
      );
    const original = await page.locator("#export-status").textContent();
    const [kit] = await Promise.all([
      page.waitForEvent("download"),
      save.click(),
    ]);
    const receipt = page.locator("#comparisons [role=status]").last();
    assert.ok((await receipt.innerText()).includes(kit.suggestedFilename()));
    assert.equal(await page.locator("#export-status").textContent(), original);
    const inView = (el) =>
      el.evaluate(
        (e) =>
          e.getBoundingClientRect().top >= 0 &&
          e.getBoundingClientRect().bottom <= innerHeight,
      );
    assert.ok(await inView(receipt));
    await pick.click();
    await page.waitForSelector("#comparisons:empty", { state: "attached" });
    assert.equal(
      await page.evaluate(() => document.activeElement.id),
      "preview-title",
    );
    assert.ok(await inView(page.locator("#preview img")));
    assert.ok(await inView(page.locator("#download")));
    const [png] = await Promise.all([
      page.waitForEvent("download"),
      page.click("#download"),
    ]);
    assert.equal(
      digest(await readFile(await png.path())),
      Buffer.from(bytes).toString("hex"),
    );
  });
});

test("a private project requires fresh consent and restores only verified artwork", async () => {
  const { unzip, zip } = await import("../dist/modules/archive.js");
  await withRenderer(async ({ page, origin }) => {
    page.setDefaultTimeout(15000);
    await page.goto(origin + "/profile.html?example=night-signal-artwork");
    await page.waitForSelector("#download:enabled");
    await page.setInputFiles(
      "#portrait",
      "public/examples/field-landscape.png",
    );
    await page.waitForSelector("#download:enabled");
    const panel = page.locator("#private-project"),
      consent = page.locator("#include-originals"),
      save = page.locator("#save-project");
    const take = async (id) => {
      const [d] = await Promise.all([
        page.waitForEvent("download"),
        page.click("#" + id),
      ]);
      return readFile(await d.path());
    };
    await panel.locator("summary").click();
    assert.ok(await save.isDisabled());
    await consent.check();
    await panel.locator("summary").click();
    await panel.locator("summary").click();
    assert.ok(await save.isDisabled());
    await consent.check();
    await page.fill("[name=name]", "Fictional Duo");
    await page.waitForSelector("#download:enabled");
    assert.equal(await consent.isChecked(), false);
    const normal = await take("export-profile");
    assert.equal(unzip(normal).size, 3);
    await panel.locator("summary").click();
    await consent.check();
    const project = await take("save-project");
    assert.equal(await consent.isChecked(), false);
    assert.ok(await save.isDisabled());
    const entries = unzip(project, "private-profile");
    assert.deepEqual(
      [...entries.keys()],
      ["profile-card.zip", "portrait.png", "banner.png"],
    );
    assert.deepEqual(Buffer.from(entries.get("profile-card.zip")), normal);
    for (const [role, name] of [
      ["portrait", "field-landscape"],
      ["banner", "night-signal-optional-art"],
    ]) {
      assert.deepEqual(
        Buffer.from(entries.get(role + ".png")),
        await readFile("public/examples/" + name + ".png"),
      );
    }
    const png = await take("download");
    const file = (buffer) => ({
      name: "renamed.zip",
      mimeType: "application/zip",
      buffer,
    });
    await page.goto(origin + "/profile.html");
    await page.waitForSelector("#download:enabled");
    await page.context().setOffline(true);
    await page.setInputFiles("#recipe", file(project));
    await page.waitForFunction(() =>
      document
        .querySelector("#recipe-status")
        .textContent.includes("Private project opened"),
    );
    assert.equal(await page.inputValue("[name=name]"), "Fictional Duo");
    assert.deepEqual(await take("recover"), png);
    assert.equal(unzip(await take("export-profile")).size, 3);
    assert.equal(await consent.isChecked(), false);
    assert.ok(await save.isDisabled());
    for (const variant of [
      new Map([...entries, ["extra.png", entries.get("banner.png")]]),
      new Map([...entries, ["portrait.png", entries.get("banner.png")]]),
      new Map([...entries].filter(([key]) => key !== "portrait.png")),
    ]) {
      await page.setInputFiles(
        "#recipe",
        file(Buffer.from(zip(variant, "private-profile"))),
      );
      await page.waitForSelector('#recipe[aria-invalid="true"]');
      assert.deepEqual(await take("recover"), png);
    }
    await page.fill("[name=name]", "Edited elsewhere");
    await page.waitForSelector("#download:enabled");
    assert.notDeepEqual(await take("download"), png);
  });
});
test("private project allowance does not change standard ZIP limits", async () => {
  const { zip, unzip, MAX_PACKAGE, MAX_PROJECT } =
    await import("../dist/modules/archive.js");
  const { openCard } = await import("../dist/modules/profile-import.js");
  const entries = new Map([["banner.png", new Uint8Array(MAX_PACKAGE)]]);
  assert.throws(() => zip(entries), /8 MiB/);
  const archive = zip(entries, "private-profile");
  assert.throws(() => unzip(archive), /8 MiB/);
  assert.throws(() => unzip(archive, true), /8 MiB/);
  await assert.rejects(
    openCard([
      {
        name: "project.zip",
        size: MAX_PROJECT + 1,
        slice: () => new Blob(["profile-card.zip"]),
      },
    ]),
    /29 MiB/,
  );
});

test("drag a crop, cancel or keep it, and export exactly the previewed pixels", async () => {
  const { PNG } = await import("pngjs");
  const { unzip } = await import("../dist/modules/archive.js");
  await withRenderer(async ({ page, origin, externalRequestsBlocked }) => {
    await page.goto(origin);
    await page.setInputFiles("#source", "public/examples/field-landscape.png");
    await page.click("#frame-source:enabled");
    const canvas = page.locator("#frame-art");
    await canvas.press("Shift+ArrowRight");
    await page.keyboard.press("Escape");
    assert.equal(await page.inputValue("[name=x]"), "50");
    await page.click("#frame-source");
    const box = await canvas.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const cropPixels = () => canvas.evaluate((el) => el.toDataURL());
    const original = await cropPixels();
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 4, box.y + box.height / 2, {
      steps: 8,
    });
    await page.mouse.up();
    const dragged = await cropPixels();
    assert.notEqual(dragged, original);
    await page.click("#frame-undo");
    assert.equal(await cropPixels(), original);
    await canvas.press("Control+Shift+z");
    assert.equal(await cropPixels(), dragged);
    await page.click("#frame-centre");
    await canvas.press("Control+z");
    assert.equal(await cropPixels(), dragged);
    await canvas.press("Shift+ArrowUp");
    assert(await page.isDisabled("#frame-redo"));
    const proof = await page
      .locator("#frame canvas")
      .evaluateAll((nodes) =>
        nodes.map((node) => node.toDataURL().split(",")[1]),
      );
    await page.click("#frame-apply");
    assert.equal(
      await page.evaluate(() => document.activeElement.id),
      "preview-heading",
    );
    await page.waitForSelector("#export:enabled");
    assert.equal(
      await page.evaluate(() => document.activeElement.id),
      "preview-heading",
    );
    assert(Number(await page.inputValue("[name=x]")) > 50);
    assert.equal(await page.inputValue("[name=y]"), "60");
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      page.click("#export:enabled"),
    ]);
    const bytes = await readFile(await file.path());
    const pack = unzip(bytes);
    for (const [i, name] of [
      "icon-512.png",
      "favicon-16.png",
      "favicon-16.png",
      "icon-192.png",
      "maskable-192.png",
    ].entries()) {
      const png = PNG.sync.read(Buffer.from(pack.get(name)));
      assert.deepEqual(
        digest(png.data),
        digest(PNG.sync.read(Buffer.from(proof[i], "base64")).data),
        name,
      );
    }
    await page.setInputFiles("#config", {
      name: "launch-kit.zip",
      mimeType: "application/zip",
      buffer: bytes,
    });
    await page.locator("#saved-kit").waitFor();
    assert.equal(externalRequestsBlocked(), 0);
  });
});

test("Solid follows the editor to the card, Help and back without moving the work", async () => {
  await withRenderer(async ({ page, origin }) => {
    await page.goto(origin + "/");
    await page.waitForSelector("#export:enabled");
    const top = () => page.locator("#drop").evaluate((el) => el.offsetTop);
    const before = await top();
    const solid = page.getByRole("button", { name: "Solid controls" });
    await solid.click();
    assert.equal(await top(), before);
    assert.equal(
      await page
        .locator(".workbench-jumps")
        .evaluate((el) => getComputedStyle(el).backdropFilter),
      "none",
    );
    for (const path of ["/profile.html", "/help.html", "/?operation=icons"]) {
      await page.goto(origin + path);
      assert.equal(await solid.getAttribute("aria-pressed"), "true");
      assert.equal(
        await page.evaluate(() => document.documentElement.dataset.material),
        "solid",
      );
    }
    assert.equal(
      await page.locator(".task-nav [aria-current]").innerText(),
      "App icons",
    );
    await solid.click();
    await page.goto(origin + "/");
    assert.equal(await solid.getAttribute("aria-pressed"), "false");
  });
});

test("comparison, chosen card and direct preset keep the same banner crop and PNG", async () => {
  await withRenderer(async ({ page, origin }) => {
    await page.goto(origin + "/profile.html?example=field-notes-editorial");
    await page.waitForSelector("#download:enabled");
    assert.equal(await page.inputValue("#banner-fit"), "cover");
    await page.click("#compare");
    const artwork = page
      .locator(".comparison")
      .nth(PRESETS.findIndex((p) => p.id === "artwork"));
    await artwork.click();
    await page.waitForSelector("#comparisons:empty", { state: "attached" });
    assert.equal(await page.inputValue("#banner-fit"), "contain");
    const selected = JSON.parse(await page.textContent("#technical"));
    await page.click('[data-preset="artwork"]');
    await page.waitForSelector("#download:enabled");
    const direct = JSON.parse(await page.textContent("#technical"));
    assert.equal(direct.rendered.sha256, selected.rendered.sha256);
  });
});
