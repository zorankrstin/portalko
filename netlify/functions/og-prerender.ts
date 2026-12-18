import type { Handler, HandlerEvent } from "@netlify/functions";
import firebaseConfig from "../../firebase-applet-config.json";
import {
  OgCollectionName,
  CachedOgDoc,
  buildPreRenderedCrawlerHtml,
  extractFirstDataImageUri,
  resolveBestOgImageUrl,
  resolveOgMetadataFromLookup,
  resolveAmpPageHtmlFromLookup,
} from "../../src/services/ogMetaGeneratorService";
import { resolvePrerenderedPublicPage } from "../../src/services/ssrPrerenderService";
import { isAmpRequested } from "../../src/services/ampService";
import { fetchExternalEmbedMetadata } from "../../src/services/externalEmbedFetcher";

const PROJECT_ID = firebaseConfig.projectId;
const DATABASE_ID = firebaseConfig.firestoreDatabaseId || "(default)";
const FIRESTORE_REST_BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/${encodeURIComponent(DATABASE_ID)}/documents`;
const SITE_URL = "https://portalko.net";

function decodeFirestoreValue(val: any): any {
  if (!val || typeof val !== "object") return undefined;
  if ("stringValue" in val) return String(val.stringValue);
  if ("booleanValue" in val) return Boolean(val.booleanValue);
  if ("integerValue" in val) return Number(val.integerValue);
  if ("doubleValue" in val) return Number(val.doubleValue);
  if ("timestampValue" in val) return String(val.timestampValue);
  if ("nullValue" in val) return null;
  if ("arrayValue" in val) {
    const values = Array.isArray(val.arrayValue?.values) ? val.arrayValue.values : [];
    return values.map(decodeFirestoreValue);
  }
  if ("mapValue" in val) {
    return decodeFirestoreFields(val.mapValue?.fields);
  }
  return undefined;
}

function decodeFirestoreFields(fields: Record<string, any> | undefined): Record<string, any> {
  const out: Record<string, any> = {};
  if (!fields || typeof fields !== "object") return out;
  for (const [key, rawVal] of Object.entries(fields)) {
    const decoded = decodeFirestoreValue(rawVal);
    if (decoded !== undefined) {
      out[key] = decoded;
    }
  }
  return out;
}

const API_KEY = firebaseConfig.apiKey;

function toFirestoreCollectionId(colName: OgCollectionName | string): string {
  return colName === "directory" ? "directory_entries" : colName;
}

async function fetchCollectionDocsRest(colName: OgCollectionName | string): Promise<CachedOgDoc[]> {
  try {
    const firestoreCollection = toFirestoreCollectionId(colName);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(`${FIRESTORE_REST_BASE}:runQuery?key=${encodeURIComponent(API_KEY)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: firestoreCollection }],
          limit: 1000,
        },
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const rows: any[] = await res.json();
    if (!Array.isArray(rows)) return [];
    return rows
      .filter((r) => r?.document?.name)
      .map((r) => {
        const fullName = String(r.document.name || "");
        const id = fullName.split("/").pop() || "";
        return {
          id,
          data: decodeFirestoreFields(r.document.fields),
        };
      });
  } catch {
    return [];
  }
}

async function fetchSingleDocRest(colName: OgCollectionName | string, docId: string): Promise<Record<string, any> | null> {
  try {
    const firestoreCollection = toFirestoreCollectionId(colName);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(
      `${FIRESTORE_REST_BASE}/${encodeURIComponent(firestoreCollection)}/${encodeURIComponent(docId)}?key=${encodeURIComponent(API_KEY)}`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const json: any = await res.json();
    return json?.fields ? decodeFirestoreFields(json.fields) : null;
  } catch {
    return null;
  }
}

async function rehydrateShardedDocRest(
  colName: OgCollectionName,
  docId: string,
  data: Record<string, any>
): Promise<Record<string, any>> {
  if (!data?.hasChunkedContent || colName === "directory") return data;
  try {
    const firestoreCollection = toFirestoreCollectionId(colName);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(
      `${FIRESTORE_REST_BASE}/${encodeURIComponent(firestoreCollection)}/${encodeURIComponent(docId)}:runQuery?key=${encodeURIComponent(API_KEY)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: "chunks" }],
            limit: 50,
          },
        }),
        signal: controller.signal,
      }
    );
    clearTimeout(timer);
    if (!res.ok) return data;
    const rows: any[] = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) return data;
    const pieces = rows
      .filter((r) => r?.document?.fields)
      .map((r) => decodeFirestoreFields(r.document.fields))
      .sort((a: any, b: any) => (a.index ?? 0) - (b.index ?? 0))
      .map((c: any) => String(c.data || ""))
      .join("");
    if (!pieces) return data;
    return { ...data, ...JSON.parse(pieces) };
  } catch {
    return data;
  }
}

async function getPortalFallbackImageRest(): Promise<string> {
  const settings = await fetchSingleDocRest("settings", "portal");
  if (settings?.useFallbackForMissingImages && typeof settings?.fallbackImageUrl === "string") {
    return settings.fallbackImageUrl.trim();
  }
  return "";
}

function resolveNetlifyOrigin(event: HandlerEvent): string {
  const host = (event.headers["x-forwarded-host"] || event.headers.host || "").split(",")[0].trim();
  if (!host) return SITE_URL;
  const proto = (event.headers["x-forwarded-proto"] || "https").split(",")[0].trim();
  return `${proto}://${host}`;
}

export const handler: Handler = async (event) => {
  const origin = resolveNetlifyOrigin(event);
  const pathLower = (event.path || "").toLowerCase();
  const isHead = event.httpMethod?.toUpperCase() === "HEAD";

  // Dynamic OG image serving for data-URI cover/inline images
  const ogImgMatch = pathLower.match(/\/api\/og-image\/(posts|ads|events|directory)\/([^/?#]+)/i);
  if (ogImgMatch) {
    const colName = ogImgMatch[1] as OgCollectionName;
    const docId = decodeURIComponent(ogImgMatch[2]);
    let data = await fetchSingleDocRest(colName, docId);
    if (data?.hasChunkedContent && !extractFirstDataImageUri(data)) {
      data = await rehydrateShardedDocRest(colName, docId, data);
    }
    const dataUri = data ? extractFirstDataImageUri(data) : null;
    if (dataUri) {
      const m = dataUri.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/);
      if (m) {
        return {
          statusCode: 200,
          isBase64Encoded: !isHead,
          headers: {
            "Content-Type": m[1],
            "Cache-Control": "public, max-age=3600",
            "Access-Control-Allow-Origin": "*",
          },
          body: isHead ? "" : m[2],
        };
      }
    }
    const fallbackUrl = data ? resolveBestOgImageUrl(colName, docId, data, origin) : null;
    if (fallbackUrl && !fallbackUrl.includes("/api/og-image/")) {
      return {
        statusCode: 302,
        headers: { Location: fallbackUrl },
        body: "",
      };
    }
    return {
      statusCode: 302,
      headers: { Location: `${origin}/favicon.png` },
      body: "",
    };
  }

  const rawHeaderPath = event.headers["x-nf-original-path"] || "";
  const fallbackEventPath =
    pathLower && !pathLower.includes("/.netlify/functions/") && !pathLower.includes("/api/meta/")
      ? `${event.path}${event.rawQuery ? `?${event.rawQuery}` : ""}`
      : "/";
  const targetUrl = String(
    event.queryStringParameters?.url ||
      event.queryStringParameters?.path ||
      rawHeaderPath ||
      fallbackEventPath ||
      "/"
  ).trim();

  const portalFallbackImage = await getPortalFallbackImageRest();
  const seoDoc = await fetchSingleDocRest("settings", "seo");
  const pageSeoMap = seoDoc?.pages && typeof seoDoc.pages === "object" ? seoDoc.pages : undefined;
  const tagSeoMap = seoDoc?.tags && typeof seoDoc.tags === "object" ? seoDoc.tags : undefined;
  const needsDirectoryCats = targetUrl.toLowerCase().includes("imenik");
  const dirCatDocs = needsDirectoryCats ? await fetchCollectionDocsRest("directory_categories") : [];
  const directoryCategories = dirCatDocs.map((d) => ({
    id: d.id,
    name: typeof d.data?.name === "string" ? d.data.name : undefined,
    slug: typeof d.data?.slug === "string" ? d.data.slug : undefined,
  }));

  const lookupDeps = {
    siteUrl: SITE_URL,
    portalFallbackImage,
    pageSeoMap,
    tagSeoMap,
    directoryCategories,
    getCollectionDocs: fetchCollectionDocsRest,
    rehydrateShardedDoc: rehydrateShardedDocRest,
    resolveExternalEmbedImage: async (extUrl: string) => {
      try {
        const fetched = await Promise.race([
          fetchExternalEmbedMetadata(extUrl).catch(() => null),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 7500)),
        ]);
        return fetched?.imageUrl || null;
      } catch {
        return null;
      }
    },
  };

  let isAmpRequest =
    event.queryStringParameters?.amp === "1" ||
    event.queryStringParameters?.amp === "true" ||
    event.headers["x-amp-request"] === "1";

  if (!isAmpRequest) {
    try {
      const parsedTarget = new URL(targetUrl, origin);
      isAmpRequest = isAmpRequested(parsedTarget.pathname, parsedTarget.search);
    } catch {
      isAmpRequest = targetUrl.includes("amp=1") || targetUrl.startsWith("/amp");
    }
  }

  const baseHtmlSecurityHeaders: Record<string, string> = {
    "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
    "X-Frame-Options": "SAMEORIGIN",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(self), payment=(), usb=()",
    "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
  };

  if (isAmpRequest && !pathLower.includes("/api/meta/og")) {
    const ampHtml = await resolveAmpPageHtmlFromLookup(targetUrl, origin, lookupDeps);
    return {
      statusCode: 200,
      headers: {
        ...baseHtmlSecurityHeaders,
        "Content-Security-Policy":
          "default-src 'self'; script-src https://cdn.ampproject.org; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data: https://fonts.gstatic.com; object-src 'none'; base-uri 'self'; frame-ancestors 'self'; upgrade-insecure-requests",
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "public, max-age=300",
        "X-Robots-Tag": "index, follow",
        "X-AMP-Page": "1",
      },
      body: isHead ? "" : ampHtml,
    };
  }

  if (pathLower.includes("/api/meta/og")) {
    const meta = await resolveOgMetadataFromLookup(targetUrl, origin, lookupDeps);
    return {
      statusCode: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=300",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex, nofollow",
        "Access-Control-Allow-Origin": "*",
      },
      body: isHead ? "" : JSON.stringify({ ok: true, meta }),
    };
  }

  const prerendered = await resolvePrerenderedPublicPage(targetUrl, origin, lookupDeps);
  const html = buildPreRenderedCrawlerHtml(
    prerendered.meta,
    origin,
    prerendered.isPublicRoute ? prerendered.bodyHtml : undefined
  );
  const isPrivate = !prerendered.isPublicRoute;
  return {
    statusCode: 200,
    headers: {
      ...baseHtmlSecurityHeaders,
      "Content-Security-Policy":
        "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; object-src 'none'; base-uri 'self'; frame-ancestors 'self'; upgrade-insecure-requests",
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": isPrivate ? "private, no-store, max-age=0" : "public, max-age=300",
      "X-Robots-Tag": isPrivate ? "noindex, nofollow" : "index, follow",
      "Vary": "User-Agent",
      "X-OG-Prerender": "1",
    },
    body: isHead ? "" : html,
  };
};
