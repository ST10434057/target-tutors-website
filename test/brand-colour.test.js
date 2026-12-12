import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Target Tutors brand red matches the supplied official logo", async () => {
  const css = await readFile(new URL("../public/site/assets/css/styles.css", import.meta.url), "utf8");
  assert.match(css, /--red:#e40115;/i);
  assert.match(css, /--red-rgb:228,1,21;/i);
  assert.match(css, /nav-ribbon\{background:linear-gradient\(90deg,var\(--red\)/i);
  assert.match(css, /btn-primary\{background:var\(--red\)/i);
});
