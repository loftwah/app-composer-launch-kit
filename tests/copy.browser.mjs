import assert from "node:assert/strict";
export async function verifyCopy(page, origin, capture = "") {
  await page.addInitScript(() => {
    window.copies = [];
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: (text) =>
          new Promise((resolve, reject) =>
            window.copies.push({ text, resolve, reject }),
          ),
      },
    });
  });
  await page.goto(origin + "/profile.html");
  await page.click("#presets summary");
  const copy = page.locator("#copy-instructions");
  await copy.click();
  await page.evaluate(() => window.copies[0].resolve());
  const field = page.locator("#agent-instructions");
  const previous = await field.textContent();
  assert.equal(await page.evaluate(() => window.copies[0].text), previous);
  await page.locator(".preset[aria-pressed=false]").first().click();
  assert.notEqual(await field.textContent(), previous);
  await copy.scrollIntoViewIfNeeded();
  if (capture) await page.screenshot({ path: capture + "-changed.png" });
  assert.ok(
    !(await page.locator("#presets details").innerText()).includes(
      "Instructions copied",
    ),
    "New treatment reports old instructions as copied",
  );
  await copy.click();
  await copy.click();
  await page.evaluate(() => window.copies[2].resolve());
  await page.evaluate(() => window.copies[1].reject());
  const status = page.locator("#instruction-result");
  assert.equal(await status.textContent(), "Instructions copied.");
  await copy.click();
  await page.evaluate(() => window.copies[3].reject());
  assert.equal(
    await page.evaluate(() => getSelection().toString()),
    await field.textContent(),
  );
  if (capture) await page.screenshot({ path: capture + "-denied.png" });
  await page.goto(origin + "/");
  await page.waitForSelector("#export:enabled");
  await page.click("#install summary");
  await page.fill("#site-url", "https://example.com/music/");
  const html = page.locator("#site-copy");
  await html.click();
  await html.click();
  await page.evaluate(() => window.copies[1].resolve());
  await page.evaluate(() => window.copies[0].reject());
  assert.equal(await page.textContent("#site-result"), "HTML copied.");
  await html.click();
  await page.fill("#site-url", "https://example.com/blog/");
  await page.fill("#site-url", "https://example.com/music/");
  await page.evaluate(() => window.copies[2].resolve());
  assert.equal(await page.textContent("#site-result"), "");
  await html.click();
  await page.evaluate(() => window.copies[3].reject());
  assert.ok(
    await page
      .locator("#site-html")
      .evaluate(
        (el) =>
          el.selectionStart === 0 &&
          el.selectionEnd === el.value.length &&
          el.value.length > 0,
      ),
  );
  if (capture) await page.screenshot({ path: capture + "-html.png" });
}
