import { test } from "node:test";
import assert from "node:assert/strict";
import { faviconHint } from "../dist/modules/favicon.js";

test("16px guidance compares visible pixels against each tab", () => {
  const pixels = new Uint8ClampedArray(1024);
  assert.match(faviconHint(pixels), /fully transparent/);
  pixels.set([255, 255, 255, 255]);
  pixels.set([0, 0, 0, 5], 4);
  assert.match(faviconHint(pixels), /light tab/);
  pixels.set([0, 0, 0, 255]);
  assert.match(faviconHint(pixels), /dark tab/);
  pixels.set([255, 255, 255, 255], 4);
  assert.equal(faviconHint(pixels), "");
  pixels.fill(1);
  assert.match(faviconHint(pixels), /both tabs/);
});
