import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { withRenderer } from "../scripts/profile-render.mjs";
import { reviewPackage, validatePackage } from "../dist/modules/package.js";
import { unzip } from "../dist/modules/archive.js";
import { PNG } from "pngjs";

async function downloaded(page, selector) {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.click(selector),
  ]);
  return readFile(await file.path());
}
for (const icons of [false, true]) {
  test(
    "Reopen a " +
      (icons ? "set of icons" : "full kit") +
      " without overwriting current work",
    async () => {
      await withRenderer(async ({ page, origin, externalRequestsBlocked }) => {
        page.setDefaultTimeout(6000);
        await page.goto(origin + (icons ? "/?operation=icons" : "/"));
        const ready = () => page.waitForSelector("#export:enabled");
        await ready();
        const buffer = await downloaded(page, "#export");
        const kit = await reviewPackage(buffer);
        if (icons) await assert.rejects(validatePackage(buffer));
        else await validatePackage(buffer);
        await page.selectOption("[name=fit]", "cover");
        await ready();
        await page.press("[name=zoom]", "ArrowRight");
        await ready();
        const current = await reviewPackage(
          new Uint8Array(await downloaded(page, "#export")),
        );
        await page.click(".reopen summary");
        const open = (bytes) =>
          page.setInputFiles("#config", {
            name: "launch-kit.zip",
            mimeType: "application/zip",
            buffer: bytes,
          });
        await open(buffer.subarray(0, 512));
        await page.waitForSelector("#config-status.error");
        assert(await page.isEnabled("#export"));
        await open(buffer);
        await page.waitForSelector("#saved-kit[open]");
        assert.equal(
          await page.locator("#saved-output option").count(),
          icons ? 8 : 9,
        );
        assert.equal(await page.isVisible("#saved-inspect"), !icons);
        if (!icons) {
          await page.fill(
            "#saved-page",
            "https://composer.loftwah.com/example/",
          );
          const href = await page.getAttribute("#saved-check", "href");
          const params = new URLSearchParams(href.split("?")[1]);
          assert.equal(
            params.get("sha256"),
            kit.imageHashes.get("social-1200x630.png"),
          );
          await page.fill("#saved-page", "https://-broken.example.com");
          assert.equal(await page.getAttribute("#saved-check", "href"), null);
        }
        const changed = unzip(
          new Uint8Array(await downloaded(page, "#editor-changes")),
        );
        const expected = new Map(
          [...current.files].filter(
            ([name, data]) =>
              name.endsWith(".png") &&
              !Buffer.from(data).equals(kit.files.get(name)),
          ),
        );
        assert(expected.size > 0);
        assert.deepEqual(changed, expected);
        await page.click("#pixel-check summary");
        await page.waitForSelector("#pixel-map");
        await page.selectOption("#saved-output", "favicon-16.png");
        await page.waitForFunction(
          () => document.querySelector("#pixel-map").width === 16,
        );
        const mask = await page
          .locator("#pixel-map")
          .evaluate((canvas) =>
            Array.from(
              canvas.getContext("2d").getImageData(0, 0, 16, 16).data,
            ).filter((_, i) => i % 4 === 0),
          );
        assert.equal(mask.length, 256);
        const different = mask.filter(Boolean).length;
        assert(different > 0);
        assert.match(
          await page.innerText("#pixel-count"),
          new RegExp("^" + different + " of 256 pixels changed"),
        );
        const backing = () =>
          page
            .locator("#saved-image")
            .evaluate((el) => getComputedStyle(el).background);
        assert.match(await backing(), /conic-gradient/);
        await page.selectOption("#saved-backdrop", "dark");
        assert.match(await backing(), /rgb\(23, 24, 27\)/);
        await page.selectOption("#saved-backdrop", "light");
        assert.match(await backing(), /rgb\(255, 255, 255\)/);
        assert.deepEqual(
          await page
            .locator("#pixel-map")
            .evaluate((canvas) =>
              Array.from(
                canvas.getContext("2d").getImageData(0, 0, 16, 16).data,
              ).filter((_, i) => i % 4 === 0),
            ),
          mask,
        );
        const saved = await downloaded(page, "#saved-download");
        assert.deepEqual(
          new Uint8Array(saved),
          Uint8Array.from(kit.files.get("favicon-16.png")),
        );
        assert.equal(PNG.sync.read(saved).width, 16);
        await page.keyboard.press("Escape");
        await page.waitForSelector("#saved-kit", { state: "hidden" });
        assert.equal(await page.inputValue("[name=fit]"), "cover");
        await open(buffer);
        await page.click("#saved-apply");
        await ready();
        assert.equal(await page.inputValue("[name=fit]"), kit.settings.fit);
        await open(buffer);
        await page.waitForSelector("#saved-kit[open]");
        assert(await page.isHidden("#editor-changes"));
        assert.equal(
          await page.locator("#pixel-map").evaluate((canvas) => canvas.width),
          0,
        );
        await page.click("#pixel-check summary");
        await page.waitForSelector('#pixel-count:text("decoded pixels match")');
        assert(await page.isHidden("#pixel-map"));
        await page.click("#saved-close");
        await page.setInputFiles(
          "#source",
          "public/brand/launch-kit-social-20261118.png",
        );
        await ready();
        await open(buffer);
        await page.waitForSelector("#saved-kit[open]");
        await page.setInputFiles(
          "#saved-original",
          "public/brand/launch-kit-social-20261118.png",
        );
        await page.waitForSelector('#original-status:text("exact original")');
        assert(await page.isDisabled("#saved-apply"));
        await page.setInputFiles(
          "#saved-original",
          "public/brand/night-signal-20261023.png",
        );
        await page.click("#saved-apply");
        await ready();
        assert.equal(
          (
            await reviewPackage(
              new Uint8Array(await downloaded(page, "#export")),
            )
          ).sourceSha256,
          kit.sourceSha256,
        );
        assert.equal(externalRequestsBlocked(), 0);
      });
    },
  );
}

for (const query of ["?operation=icons", ""]) {
  test(
    "A file chosen before the editor starts wins over the sample " + query,
    async () => {
      await withRenderer(async ({ page, origin }) => {
        const { createHash } = await import("node:crypto");
        const chosen = await readFile("public/examples/field-landscape.png");
        const start = Promise.withResolvers();
        await page.route("**/modules/client.js", async (route) => {
          await start.promise;
          await route.fallback();
        });
        page.setDefaultTimeout(8000);
        await page.goto(origin + "/" + query, { waitUntil: "commit" });
        try {
          await page.locator("#source").setInputFiles({
            name: "selected.png",
            mimeType: "image/png",
            buffer: chosen,
          });
        } finally {
          start.resolve();
        }
        await page.waitForSelector("#export:enabled");
        const exported = await reviewPackage(await downloaded(page, "#export"));
        assert.equal(
          exported.sourceSha256,
          createHash("sha256").update(chosen).digest("hex"),
        );
        assert.match(
          await page.locator("#source-info").innerText(),
          /selected.png/,
        );
      });
    },
  );
}
