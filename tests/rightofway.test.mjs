import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { Script } from "node:vm";
import { onRequest } from "../functions/rightofway/_middleware.js";

const root = new URL("../public/rightofway/", import.meta.url);
const origin = "https://pocketpowered.org";
const load = (path) => onRequest({
  request: new Request(origin + path),
  next: async () => new Response("page", { headers: { "Content-Security-Policy": "default-src 'self'", ETag: "same" } }),
});

test("Right of Way canonicalizes relative music and script URLs, preserving queries", async () => {
  for (const path of ["/rightofway", "/rightofway/index.html"]) {
    const result = await load(path + "?from=test");
    assert.equal(result.status, 308);
    assert.equal(result.headers.get("location"), origin + "/rightofway/?from=test");
  }
  const html = readFileSync(new URL("index.html", root), "utf8");
  assert.match(html, /<script src="\.\/right-of-way\.js"><\/script>/);
  // Parse the prebuilt game without asking Astro to type-check bundled Three.js.
  new Script(readFileSync(new URL("right-of-way.js", root), "utf8"));
  assert.ok(readdirSync(new URL("music/", root)).includes("first-light.mp3"));
});

test("only the game document opts into embedded styles", async () => {
  const { include } = JSON.parse(readFileSync(new URL("../public/_routes.json", import.meta.url)));
  assert.deepEqual(include.filter(path => path.startsWith("/rightofway")), ["/rightofway", "/rightofway/", "/rightofway/index.html"]);
  const response = await load("/rightofway/");
  assert.equal(await response.text(), "page");
  assert.equal(response.headers.get("ETag"), "same");
  const policy = response.headers.get("Content-Security-Policy");
  assert.match(policy, /style-src 'self' 'unsafe-inline';/);
  assert.match(policy, /script-src 'self';/);
  for (const path of ["/", "/music/", "/rightofway/right-of-way.js", "/rightofway/music/first-light.mp3"]) {
    assert.equal((await load(path)).headers.get("Content-Security-Policy"), "default-src 'self'");
  }
});
