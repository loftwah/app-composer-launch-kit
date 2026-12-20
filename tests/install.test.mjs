import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { withRenderer } from "../scripts/profile-render.mjs";
import { siteMarkup } from "../dist/modules/install.js";
import { PNG } from "pngjs";
import { unzip } from "../dist/modules/archive.js";

test("keep non-public addresses out of site tags", () => {
  for (const url of [
    "https://localhost/",
    "https://city..example.com/",
    "https://-news.example.com/",
    "https://" + "a".repeat(64) + ".com/",
    "https://" + "city.".repeat(51) + "com/",
    "https://owner:pass@host.com/",
    "https://host.com/?key=value",
    "https://host.com/private/",
    "http://host.com",
    "https://127.0.0.1/",
    "https://host.com/#frag",
  ])
    assert.throws(() => siteMarkup(url, ""));
});
test("site tags and inspection use the actual exported artwork", () =>
  withRenderer(async ({ page, origin }) => {
    page.setDefaultTimeout(10000);
    for (const icons of [false, true]) {
      await page.goto(origin + (icons ? "/?operation=icons" : "/"));
      await page.waitForSelector("#export:enabled");
      await page.click("#install summary");
      await page.fill(
        "#site-url",
        "https://composer.loftwah.com/music/index.html",
      );
      const html = await page.inputValue("#site-html");
      assert.match(
        html,
        /https:\/\/composer.loftwah.com\/music\/site.webmanifest/,
      );
      assert(!html.includes("REPLACE_WITH"));
      assert.equal(await page.isVisible("#site-check"), !icons);
      if (!icons) {
        const link = new URL(await page.getAttribute("#site-check", "href"));
        const params = new URLSearchParams(link.hash.slice(9));
        const [download] = await Promise.all([
          page.waitForEvent("download"),
          page.click("#export"),
        ]);
        const files = unzip(
          new Uint8Array(await readFile(await download.path())),
        );
        const png = files.get("social-1200x630.png");
        assert.equal(PNG.sync.read(Buffer.from(png)).width, 1200);
        assert.equal(
          params.get("sha256"),
          createHash("sha256").update(png).digest("hex"),
        );
        assert.equal(
          params.get("image"),
          "https://composer.loftwah.com/music/social-1200x630.png",
        );
        assert(html.includes(params.get("image")));
        assert(
          !new TextDecoder()
            .decode(files.get("head.html"))
            .includes("composer.loftwah.com/music"),
        );
      }
      await page.fill("#site-url", "https://example.com/?secret");
      assert.equal(await page.getAttribute("#site-check", "href"), null);
      assert.equal(await page.inputValue("#site-html"), "");
    }
  }));

test("a new treatment and newer copy attempts retire older clipboard results", () =>
  withRenderer(async ({ page, origin }) => {
    const { verifyCopy } = await import("./copy.browser.mjs");
    await verifyCopy(page, origin);
  }));
