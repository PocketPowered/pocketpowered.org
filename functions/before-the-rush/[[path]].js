const READER = "https://before-the-rush.wongislandd.chatgpt.site";
const SITE = "https://pocketpowered.org";
const PREFIX = "/before-the-rush";
const PAGE = /^\/(new-york|london|bay-area)(?:\/\d{4}-\d\d-\d\d(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)?)?\/?$/;
const ASSET = /^\/reader\/(?:reader\.css|sun\.svg|(?:new-york|london|bay-area)\.jpg|(?:BarlowCondensed-ExtraBold|Barlow-Medium|Barlow-Bold|IBMPlexMono-Medium)\.ttf|(?:barlow|barlowcondensed|ibmplexmono)-OFL\.txt)$/;

function readerPath(path) {
  if (path === PREFIX || path === PREFIX + "/") return "/new-york/";
  if (!path.startsWith(PREFIX + "/")) return null;
  const route = path.slice(PREFIX.length);
  if (route === "/cities" || route === "/cities/") return "/";
  if (PAGE.test(route)) return route.replace(/\/?$/, "/");
  return ASSET.test(route) ? route : null;
}

// Resolve relative links against the real reader page, including for the two aliases above.
function localLink(value, base) {
  if (!value || value.startsWith("#")) return value;
  const link = new URL(value, base);
  if (link.origin !== READER) return value;
  const path = link.pathname === "/" ? "/cities/" : link.pathname;
  return (value.startsWith(READER) ? SITE : "") + PREFIX + path + link.search + link.hash;
}

export async function onRequest({ request }) {
  const { method } = request;
  const headers = new Headers({
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  });
  const error = (status, message) => new Response(method === "HEAD" ? null : message, { status, headers });
  const path = readerPath(new URL(request.url).pathname);
  if (!path) return error(404, "Not found");
  if (method !== "GET" && method !== "HEAD") {
    headers.set("Allow", "GET, HEAD");
    return error(405, "Method not allowed");
  }

  const target = new URL(path, READER);
  try {
    // No request headers, credentials, query strings, redirects or upstream cookies.
    const upstream = await fetch(target, { method, redirect: "manual" });
    if (upstream.status === 404) return error(404, "Report unavailable");
    if (upstream.status !== 200) return error(502, "Reader unavailable");
    const type = path.endsWith("/") ? "text/html" : {
      css: "text/css", jpg: "image/jpeg", svg: "image/svg+xml", ttf: "font/ttf", txt: "text/plain",
    }[path.split(".").pop()];
    const mime = upstream.headers.get("content-type")?.split(";")[0];
    if (mime !== type && !(type === "font/ttf" && mime === "application/octet-stream")) {
      return error(502, "Unexpected reader response");
    }
    let body = method === "HEAD" ? null : upstream.body;
    if (method === "GET" && type === "text/html") {
      const html = await upstream.text();
      if (!html.includes('<meta property="og:site_name" content="Before the Rush">')) {
        return error(502, "Reader unavailable");
      }
      body = html.replace(/(\s(?:href|src)|<meta property="og:(?:url|image)" content)="([^"]*)"/g,
        (_, attr, value) => `${attr}="${localLink(value, target)}"`);
    } else if (method === "GET" && type === "text/css") {
      body = (await upstream.text()).replace(/url\((["']?)([^"')]+)\1\)/g,
        (_, quote, value) => `url(${quote}${localLink(value, target)}${quote})`);
    }
    headers.set("Content-Type", type.startsWith("text/") ? type + "; charset=utf-8" : type);
    if (type !== "text/html") headers.set("Cache-Control", "public, max-age=3600");
    return new Response(body, { headers });
  } catch {
    return error(502, "Reader unavailable");
  }
}
