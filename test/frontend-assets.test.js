import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("frontend assets use paths that resolve from Electron's file URL", async () => {
  const html = await readFile(new URL("../frontend/index.html", import.meta.url), "utf8");

  assert.match(html, /href=["']\.\/styles\.css["']/);
  assert.match(html, /src=["']\.\/app\.js["']/);
  assert.match(html, /data-tab=["']activity["']/);
  assert.doesNotMatch(html, /(?:href|src)=["']\/(?:styles\.css|app\.js)["']/);
});
