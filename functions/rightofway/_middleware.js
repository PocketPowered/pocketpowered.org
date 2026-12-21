// The game loads its bundle and tracks relative to the document directory.
export async function onRequest({ request, next }) {
  const url = new URL(request.url);
  if (url.pathname === "/rightofway" || url.pathname === "/rightofway/index.html") {
    url.pathname = "/rightofway/";
    return Response.redirect(url, 308);
  }
  if (url.pathname !== "/rightofway/") return next();

  const response = await next();
  if (!response.ok && response.status !== 304) return response;

  // Only this document uses embedded HUD styles and dynamic table layouts.
  // Keep scripts, media and requests on this origin. Assets remain static.
  const headers = new Headers(response.headers);
  headers.set("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Cache-Control", "no-cache");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
