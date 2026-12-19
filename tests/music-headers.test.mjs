import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { onRequest } from "../functions/music/_middleware.js";

const practicePaths = ["/music/practice", "/music/practice/", "/music/practice.html"];

test("legacy collection and song links redirect before Pages Functions run", () => {
  const redirects = readFileSync(new URL("../public/_redirects", import.meta.url), "utf8").split("\n");
  assert.ok(redirects.includes("/resonance /music/ 301"));
  assert.ok(redirects.includes("/resonance/* /music/:splat 301"));
  const { include } = JSON.parse(readFileSync(new URL("../public/_routes.json", import.meta.url), "utf8"));
  assert.ok(!include.some(path => path.startsWith("/resonance")));
  for (const path of practicePaths) assert.ok(include.includes(path));
});

test("only the practice document permits same-origin microphone access", async () => {
  for (const path of [...practicePaths, "/music/practice/records.json", "/resonance/practice", "/music/", "/", "/sidequests/"]) {
    const response = await onRequest({ request: new Request(`https://pocketpowered.org${path}`), next: async () => new Response("document", { headers: { "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()", "ETag": "original-tag" } }) });
    assert.equal(response.headers.get("Permissions-Policy").includes("microphone=(self)"), practicePaths.includes(path));
    assert.equal(response.headers.get("ETag"), "original-tag");
    assert.equal(await response.text(), "document");
    if (practicePaths.includes(path)) { assert.equal(response.headers.get("X-Frame-Options"), "DENY"); assert.match(response.headers.get("Content-Security-Policy"), /script-src 'self'/); }
  }
});
