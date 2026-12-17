interface NetlifyEdgeContext {
  next: (options?: { sendConditionalRequest?: boolean }) => Promise<Response>;
}

const SOCIAL_CRAWLER_UA_REGEX =
  /(facebookexternalhit|facebot|facebookcatalog|meta-externalagent|meta-externalfetcher|twitterbot|linkedinbot|whatsapp|viber|telegrambot|discordbot|slackbot|pinterest|skypeuripreview|redditbot|snapchat|applebot|embedly|vkshare)/i;

const SEARCH_ENGINE_CRAWLER_REGEX =
  /(googlebot|google-inspectiontool|googleother|google-read-aloud|storebot-google|google-amphtml|apis-google|feedfetcher-google|adsbot-google|mediapartners-google|bingbot|msnbot|slurp|duckduckbot|yandexbot|seznambot|baiduspider|ia_archiver|sogou|exabot)/i;

const PRIVATE_ROUTE_PREFIX_REGEX =
  /^\/(admin|nadzorna-plosca|profil|profile|shranjeno|zaznamki|saved|verify-email|potrdi-racun|potrditev-racuna|confirm-email|reset-password|ponastavi-geslo)(\/|$)/i;

const STATIC_ASSET_EXT_REGEX =
  /\.(js|mjs|cjs|css|png|jpe?g|gif|svg|ico|json|woff2?|ttf|eot|webp|avif|map|xml|txt|pdf|mp4|webm)$/i;

export default async function handler(
  request: Request,
  context: NetlifyEdgeContext
): Promise<Response> {
  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    return context.next();
  }

  const url = new URL(request.url);
  const pathname = url.pathname || "/";
  const pathLower = pathname.toLowerCase();

  // Never intercept API endpoints, Netlify internal function routes, or static assets
  if (
    pathLower.startsWith("/api/") ||
    pathLower === "/api" ||
    pathLower.startsWith("/.netlify/") ||
    pathLower.startsWith("/assets/") ||
    pathLower.startsWith("/@") ||
    pathLower.startsWith("/src/") ||
    STATIC_ASSET_EXT_REGEX.test(pathLower)
  ) {
    return context.next();
  }

  // Canonicalize non-root trailing slashes (e.g. /blog/ -> /blog) with 301 redirect
  if (pathname.length > 1 && pathname.endsWith("/")) {
    const cleanPath = pathname.replace(/\/+$/, "") || "/";
    return Response.redirect(`${url.origin}${cleanPath}${url.search || ""}`, 301);
  }

  const userAgent = request.headers.get("user-agent") || "";
  const forcePrerender = url.searchParams.get("_prerender") === "1";
  const isPrivateRoute = PRIVATE_ROUTE_PREFIX_REGEX.test(pathLower);
  const ampParam = (url.searchParams.get("amp") || "").toLowerCase();
  const isAmpRequest =
    ampParam === "1" ||
    ampParam === "true" ||
    pathLower === "/amp" ||
    pathLower.startsWith("/amp/");

  const isCrawler =
    !isPrivateRoute &&
    (SOCIAL_CRAWLER_UA_REGEX.test(userAgent) || SEARCH_ENGINE_CRAWLER_REGEX.test(userAgent));

  if (!isAmpRequest && !forcePrerender && !isCrawler) {
    const response = await context.next();
    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("text/html")) {
      const headers = new Headers(response.headers);
      const existingVary = headers.get("vary");
      if (!existingVary) {
        headers.set("Vary", "User-Agent");
      } else if (!existingVary.toLowerCase().includes("user-agent")) {
        headers.set("Vary", `${existingVary}, User-Agent`);
      }
      return new Response(method === "HEAD" ? null : response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    }
    return response;
  }

  try {
    const targetParam = `${pathname}${url.search || ""}`;
    const functionUrl = `${url.origin}/.netlify/functions/og-prerender?url=${encodeURIComponent(
      targetParam
    )}${isAmpRequest ? "&amp=1" : ""}`;

    const upstream = await fetch(functionUrl, {
      method: "GET",
      headers: {
        "user-agent": userAgent,
        "x-forwarded-host": url.host,
        "x-forwarded-proto": url.protocol.replace(":", "") || "https",
        "x-nf-original-path": targetParam,
        ...(isAmpRequest ? { "x-amp-request": "1" } : {}),
        accept: "text/html,application/xhtml+xml",
      },
    });

    if (!upstream.ok) {
      return context.next();
    }

    const html = await upstream.text();
    const headers = new Headers();
    headers.set("Content-Type", "text/html; charset=utf-8");
    headers.set("Cache-Control", "public, max-age=300");
    if (isAmpRequest) {
      headers.set("X-AMP-Page", "1");
    } else {
      headers.set("Vary", "User-Agent");
      headers.set("X-OG-Prerender", "1");
    }

    return new Response(method === "HEAD" ? null : html, {
      status: 200,
      headers,
    });
  } catch {
    return context.next();
  }
}
