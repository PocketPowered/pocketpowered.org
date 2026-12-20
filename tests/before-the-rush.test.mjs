import assert from "node:assert/strict";
import test from "node:test";
import { onRequest } from "../functions/before-the-rush/[[path]].js";

const site = "https://pocketpowered.org";
const reader = "https://before-the-rush.wongislandd.chatgpt.site";
const prefix = "/before-the-rush";
const run = (path, init) => onRequest({ request: new Request(site + path, init) });
const page = `<!doctype html><meta property="og:site_name" content="Before the Rush">
  <link rel="canonical" href="${reader}/new-york/2026-12-18/">
  <meta property="og:url" content="${reader}/new-york/2026-12-18/">
  <meta property="og:image" content="${reader}/reader/new-york.jpg">
  <link rel="stylesheet" href="/reader/reader.css"><img src="/reader/sun.svg">
  <a href="/">Browse all cities</a><a href="/london/">London</a>
  <a href="2026-12-18/story-one/">Open story</a><a href="/new-york/2026-12-17/#index">Older</a>
  <a href="#story-one">Jump</a><a href="https://source.example/news?a=1&amp;b=2">Source</a>`;
const html = () => new Response(page, { headers: {
  "Content-Type": "text/html; charset=utf-8", "Set-Cookie": "session=x", "Link": "<https://other.example>",
} });

test("the landing page is the city directory and New York has its own stable address", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => html());
  for (const page of [prefix, prefix + "/", prefix + "/cities/"]) {
    const response = await run(page);
    assert.equal(response.status, 200);
    assert.equal(fetch.mock.calls.at(-1).arguments[0].href, reader + "/");
  }
});

test("New York loads without passing cookies, auth, query or forwarded headers", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => html());
  for (const path of [prefix + "/new-york", prefix + "/new-york/"]) {
    const response = await run(path + "?preview=1", {
      headers: { authorization: "Bearer secret", cookie: "private=1", "x-forwarded-host": "other.example" },
    });
    assert.equal(response.status, 200);
    const [target, options] = fetch.mock.calls.at(-1).arguments;
    assert.equal(target.href, reader + "/new-york/");
    assert.deepEqual(options, { method: "GET", redirect: "manual" });
    assert.equal(response.headers.get("set-cookie"), null);
    assert.equal(response.headers.get("link"), null);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const output = await response.text();
    assert.ok(!output.includes(reader));
    for (const expected of [
      `rel="canonical" href="${site}${prefix}/new-york/2026-12-18/"`,
      `property="og:url" content="${site}${prefix}/new-york/2026-12-18/"`,
      `property="og:image" content="${site}${prefix}/reader/new-york.jpg"`,
      `href="${prefix}/reader/reader.css"`, `src="${prefix}/reader/sun.svg"`,
      `href="${prefix}"`, `href="${prefix}/london/"`,
      `href="${prefix}/new-york/2026-12-18/story-one/"`, `href="${prefix}/new-york/2026-12-17/#index"`,
      'href="#story-one"', 'href="https://source.example/news?a=1&amp;b=2"',
    ]) assert.ok(output.includes(expected), expected);
  }
});

test("all cities, issue dates and story slugs support HEAD with or without trailing slash", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => html());
  for (const path of ["/cities", "/london", "/bay-area/2026-12-17", "/new-york/2026-12-18/story-1"]) {
    for (const slash of ["", "/"]) {
      const response = await run(prefix + path + slash, { method: "HEAD" });
      assert.equal(response.status, 200);
      assert.equal(response.body, null);
      const [target, options] = fetch.mock.calls.at(-1).arguments;
      assert.equal(target.href, reader + (path === "/cities" ? "/" : path + "/"));
      assert.equal(options.method, "HEAD");
    }
  }
});

test("reader stylesheet rewrites fonts and asset responses preserve bytes", async (t) => {
  const bytes = new Uint8Array([0, 255, 30]);
  t.mock.method(globalThis, "fetch", async (url) => {
    if (url.pathname === "/reader/reader.css") {
      return new Response('src:url(/reader/Barlow-Bold.ttf),url("IBMPlexMono-Medium.ttf")', {
        headers: { "Content-Type": "text/css" },
      });
    }
    const type = { ttf: "application/octet-stream", svg: "image/svg+xml", jpg: "image/jpeg" }[url.pathname.split(".").pop()];
    return new Response(bytes, { headers: { "Content-Type": type } });
  });
  const css = await run(prefix + "/reader/reader.css");
  assert.equal(await css.text(), `src:url(${prefix}/reader/Barlow-Bold.ttf),url("${prefix}/reader/IBMPlexMono-Medium.ttf")`);
  for (const name of ["Barlow-Bold.ttf", "sun.svg", "bay-area.jpg"]) {
    const response = await run(prefix + "/reader/" + name);
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes);
  }
});

test("never forwards private paths, other apps, unlisted assets or writes", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => html());
  for (const path of ["/api/release", "/preview/new-york/2026-12-18/", "/studio/", "/admin/",
    "/reader/config.json", "/reader/%2Fapi", "//other.example", "/new-york/latest", "/london/2026-12-18/a/b"]) {
    assert.equal((await run(prefix + path)).status, 404);
  }
  assert.equal((await run("/music/practice")).status, 404);
  for (const method of ["POST", "PUT", "DELETE", "OPTIONS", "PATCH"]) {
    assert.equal((await run(prefix, { method })).status, 405);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test("never relays redirects, sign-in pages, mismatched content or upstream error bodies", async (t) => {
  const responses = [
    Response.redirect("https://other.example", 302),
    new Response("private", { headers: { "Content-Type": "text/html" } }),
    new Response("private", { status: 404 }),
    new Response("private", { status: 503 }),
    html(),
  ];
  t.mock.method(globalThis, "fetch", async () => responses.shift());
  for (const [path, status] of [["/", 502], ["/", 502], ["/new-york/2026-12-18", 404], ["/", 502], ["/reader/sun.svg", 502]]) {
    const response = await run(prefix + path);
    assert.equal(response.status, status);
    assert.equal(response.headers.get("location"), null);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.doesNotMatch(await response.text(), /private|other\.example|<meta/);
  }
});
