interface NetlifyEdgeContext {
  next: (options?: { sendConditionalRequest?: boolean }) => Promise<Response>;
}

const SOCIAL_CRAWLER_UA_REGEX =
  /(facebookexternalhit|facebot|facebookcatalog|meta-externalagent|meta-externalfetcher|twitterbot|linkedinbot|whatsapp|viber|telegrambot|discordbot|slackbot|pinterest|skypeuripreview|redditbot|snapchat|applebot|embedly|vkshare)/i;

const SEARCH_ENGINE_CRAWLER_REGEX =
  /(googlebot|google-inspectiontool|googleother|google-read-aloud|storebot-google|google-amphtml|apis-google|feedfetcher-google|adsbot-google|mediapartners-google|bingbot|msnbot|slurp|duckduckbot|yandexbot|seznambot|baiduspider|ia_archiver|sogou|exabot|oai-searchbot|chatgpt-user|perplexitybot|perplexity-user|claude-searchbot|claude-user|mistralai-user|yeti|qwantify|mojeekbot)/i;

const PRIVATE_ROUTE_PREFIX_REGEX =
  /^\/(admin|nadzorna-plosca|profil|profile|shranjeno|zaznamki|saved|verify-email|potrdi-racun|potrditev-racuna|confirm-email|reset-password|ponastavi-geslo)(\/|$)/i;

const STATIC_ASSET_EXT_REGEX =
  /\.(js|mjs|cjs|css|png|jpe?g|gif|svg|ico|json|woff2?|ttf|eot|webp|avif|map|xml|txt|pdf|mp4|webm)$/i;

const EDGE_CSP_VALUE =
  "default-src 'self'; script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://www.google-analytics.com https://pagead2.googlesyndication.com https://partner.googleadservices.com https://adservice.google.com https://tpc.googlesyndication.com https://ep1.adtrafficquality.google https://ep2.adtrafficquality.google https://accounts.google.com https://apis.google.com https://www.gstatic.com https://cdn.ampproject.org https://cdn.iprom.net https://*.iprom.net https://*.ipromcloud.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; connect-src 'self' https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://firebasestorage.googleapis.com https://accounts.google.com https://www.google-analytics.com https://analytics.google.com https://region1.google-analytics.com https://www.googletagmanager.com https://pagead2.googlesyndication.com https://ep1.adtrafficquality.google https://csi.gstatic.com https://api.open-meteo.com https://api.bigdatacloud.net https://meteo.arso.gov.si https://cdn.iprom.net https://*.iprom.net https://*.ipromcloud.com https://cdn.ampproject.org; frame-src 'self' https://accounts.google.com https://*.firebaseapp.com https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com https://www.instagram.com https://instagram.com https://www.facebook.com https://web.facebook.com https://www.tiktok.com https://platform.twitter.com https://x.com https://googleads.g.doubleclick.net https://tpc.googlesyndication.com https://www.google.com https://ep2.adtrafficquality.google https://*.iprom.net https://*.ipromcloud.com; worker-src 'self' blob:; manifest-src 'self'; form-action 'self' https://accounts.google.com; base-uri 'self'; object-src 'none'; frame-ancestors 'self'; upgrade-insecure-requests";

function applySecurityHeaders(headers: Headers, isHttps: boolean): void {
  if (isHttps) {
    headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  }
  headers.set("Content-Security-Policy", EDGE_CSP_VALUE);
  headers.set("X-Frame-Options", "SAMEORIGIN");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(self), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=(), browsing-topics=()"
  );
  headers.set("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
}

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

  // Never intercept API endpoints, Netlify internal function routes, RSS feeds, or static assets
  const isRssFeedPath =
    pathLower === "/rss" ||
    pathLower === "/feed" ||
    pathLower.endsWith("/rss") ||
    pathLower.endsWith("/feed") ||
    pathLower.endsWith("/rss.xml") ||
    pathLower.endsWith("/feed.xml");
  if (
    pathLower.startsWith("/api/") ||
    pathLower === "/api" ||
    pathLower.startsWith("/.netlify/") ||
    pathLower.startsWith("/assets/") ||
    pathLower.startsWith("/@") ||
    pathLower.startsWith("/src/") ||
    isRssFeedPath ||
    STATIC_ASSET_EXT_REGEX.test(pathLower)
  ) {
    return context.next();
  }

  const isHttps = url.protocol === "https:";
  const isPrivateRoute = PRIVATE_ROUTE_PREFIX_REGEX.test(pathLower);

  // Allow internal directory index.html fetches to pass straight through without redirect/recursion
  if (pathLower.endsWith("/index.html") && !isPrivateRoute) {
    return context.next();
  }

  // Canonicalize non-root trailing slashes (e.g. /blog/ -> /blog) with 301 redirect
  // and preserve full HSTS & security headers on the redirect response.
  if (pathname.length > 1 && pathname.endsWith("/")) {
    const cleanPath = pathname.replace(/\/+$/, "") || "/";
    const redirectHeaders = new Headers();
    applySecurityHeaders(redirectHeaders, isHttps);
    redirectHeaders.set("Location", `${url.origin}${cleanPath}${url.search || ""}`);
    redirectHeaders.set("Cache-Control", "public, max-age=300");
    return new Response(null, {
      status: 301,
      headers: redirectHeaders,
    });
  }

  const userAgent = request.headers.get("user-agent") || "";
  const forcePrerender = url.searchParams.get("_prerender") === "1";
  const ampParam = (url.searchParams.get("amp") || "").toLowerCase();
  const isAmpRequest =
    ampParam === "1" ||
    ampParam === "true" ||
    pathLower === "/amp" ||
    pathLower.startsWith("/amp/");

  const isCrawler =
    !isPrivateRoute &&
    (SOCIAL_CRAWLER_UA_REGEX.test(userAgent) || SEARCH_ENGINE_CRAWLER_REGEX.test(userAgent));

  const isDeployPreviewStaging = url.hostname.toLowerCase().startsWith("deploy-preview-");

  if (!isAmpRequest && !forcePrerender && !isCrawler) {
    let response = await context.next();

    // Prevent infinite 301 loop between Netlify's static directory trailing-slash redirect
    // (e.g. /mali-oglasi -> /mali-oglasi/) and our canonical trailing-slash strip (/mali-oglasi/ -> /mali-oglasi).
    if (response.status >= 300 && response.status < 400 && pathname !== "/") {
      const locationHeader = response.headers.get("location");
      if (locationHeader) {
        try {
          const resolvedLoc = new URL(locationHeader, url.origin);
          if (
            resolvedLoc.origin === url.origin &&
            resolvedLoc.pathname === `${pathname}/`
          ) {
            const indexFetchUrl = `${url.origin}${pathname}/index.html${url.search || ""}`;
            const indexResp = await fetch(indexFetchUrl, {
              method: "GET",
              headers: {
                accept: "text/html,application/xhtml+xml",
                "user-agent": userAgent,
              },
            });
            if (
              indexResp.ok &&
              (indexResp.headers.get("content-type") || "").includes("text/html")
            ) {
              response = indexResp;
            }
          }
        } catch {
          // Fall through to original response if URL parsing or internal fetch fails
        }
      }
    }

    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("text/html")) {
      const headers = new Headers(response.headers);
      applySecurityHeaders(headers, isHttps);
      const existingVary = headers.get("vary");
      if (!existingVary) {
        headers.set("Vary", "User-Agent");
      } else if (!existingVary.toLowerCase().includes("user-agent")) {
        headers.set("Vary", `${existingVary}, User-Agent`);
      }

      if (isPrivateRoute || isDeployPreviewStaging) {
        headers.set("X-Robots-Tag", "noindex, nofollow");
        if (isPrivateRoute) {
          headers.set("Cache-Control", "private, no-store, max-age=0");
        }
        if (method === "HEAD") {
          return new Response(null, {
            status: response.status,
            statusText: response.statusText,
            headers,
          });
        }
        const rawHtml = await response.text();
        const patchedHtml = rawHtml
          .replace(
            /<meta\b[^>]*\bname=["']robots["'][^>]*\/?>/i,
            '<meta name="robots" content="noindex, nofollow" />'
          )
          .replace(
            /<link\b[^>]*\brel=["']canonical["'][^>]*\/?>/i,
            `<link rel="canonical" href="${url.origin}${pathname}" />`
          );
        return new Response(patchedHtml, {
          status: response.status,
          statusText: response.statusText,
          headers,
        });
      }

      if (!headers.get("x-robots-tag")) {
        headers.set("X-Robots-Tag", "index, follow");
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
    applySecurityHeaders(headers, isHttps);
    headers.set("Content-Type", "text/html; charset=utf-8");
    const shouldNoindex = isPrivateRoute || isDeployPreviewStaging;
    headers.set("Cache-Control", isPrivateRoute ? "private, no-store, max-age=0" : "public, max-age=300");
    headers.set("X-Robots-Tag", shouldNoindex ? "noindex, nofollow" : "index, follow");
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
