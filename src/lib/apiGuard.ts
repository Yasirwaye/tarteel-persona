// src/lib/apiGuard.ts
// Guards for the API routes that spend the Groq / NVIDIA keys: only the app and
// its site may call them, each caller is rate limited, and errors stay generic.
//
// The rate limit is per server instance (memory), so it slows abuse rather than
// capping it: the hard cap is a Vercel Firewall rate-limit rule plus spending
// limits on the Groq and NVIDIA accounts.

const APP_ORIGINS = new Set([
  "https://localhost", // Android app (Capacitor)
  "capacitor://localhost", // iOS app (Capacitor)
]);

/** Origins allowed to call the API: the apps, the site, local development */
export function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  if (APP_ORIGINS.has(origin)) return true;
  // Local development only (the live server refuses it)
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return process.env.NODE_ENV !== "production";
  const site = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  if (site && origin === site) return true;
  // This deployment's own domains (production and previews)
  for (const host of [process.env.VERCEL_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL, process.env.VERCEL_BRANCH_URL]) {
    if (host && origin === `https://${host}`) return true;
  }
  return false;
}

/** CORS headers for an allowed origin (never "*": the routes spend paid API keys) */
export function corsHeaders(origin: string | null): Record<string, string> {
  const h: Record<string, string> = {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
  if (origin && isAllowedOrigin(origin)) h["Access-Control-Allow-Origin"] = origin;
  return h;
}

export function jsonResponse(body: unknown, status: number, origin: string | null, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json", ...extra },
  });
}

/** Preflight: answered only for allowed origins */
export function preflight(req: Request): Response {
  const origin = req.headers.get("origin");
  return new Response(null, { status: isAllowedOrigin(origin) ? 204 : 403, headers: corsHeaders(origin) });
}

/** The caller's IP as Vercel reports it */
export function clientIp(req: Request): string {
  return (
    req.headers.get("x-real-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    "unknown"
  );
}

// Sliding windows of request times per (route, ip). Kept on globalThis so a
// module reload (development) does not reset them.
const store = globalThis as unknown as { __apiHits?: Map<string, number[]>; __apiSweep?: number };
const hits = (store.__apiHits ??= new Map<string, number[]>());

/**
 * Record a request; returns the seconds to wait when over any limit, else 0.
 * `limits` are [max requests, window ms] pairs (e.g. per minute and per day).
 */
export function rateLimit(key: string, limits: [number, number][]): number {
  const now = Date.now();
  const longest = Math.max(...limits.map(([, w]) => w));
  // Drop idle callers now and then so the map cannot grow without bound
  if (now - (store.__apiSweep ?? 0) > 60_000) {
    store.__apiSweep = now;
    for (const [k, times] of hits) if (!times.length || now - times[times.length - 1] > longest) hits.delete(k);
  }
  const times = (hits.get(key) ?? []).filter((t) => now - t < longest);
  for (const [max, windowMs] of limits) {
    const inWindow = times.filter((t) => now - t < windowMs);
    if (inWindow.length >= max) {
      hits.set(key, times);
      return Math.ceil((inWindow[0] + windowMs - now) / 1000);
    }
  }
  times.push(now);
  hits.set(key, times);
  return 0;
}

/**
 * Common checks for a guarded route. Returns a Response to send back when the
 * request is refused, or null to go on.
 */
export function guard(req: Request, route: string, limits: [number, number][]): Response | null {
  const origin = req.headers.get("origin");
  if (!isAllowedOrigin(origin)) return jsonResponse({ error: "Not allowed" }, 403, origin);
  const wait = rateLimit(`${route}:${clientIp(req)}`, limits);
  if (wait > 0) {
    return jsonResponse({ error: "Too many requests, try again shortly", retryAfter: wait }, 429, origin, {
      "Retry-After": String(wait),
    });
  }
  return null;
}
