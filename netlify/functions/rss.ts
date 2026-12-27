import type { Handler } from "@netlify/functions";
import crypto from "crypto";
import firebaseConfig from "../../firebase-applet-config.json";
import {
  formatAdDocToRssItem,
  formatDirectoryDocToRssItem,
  formatEventDocToRssItem,
  formatFirestoreDocToRssItem,
  generateSiteRssXml,
  PORTAL_RSS_FEEDS,
  type SiteRssFeedType,
  type SiteRssItem,
} from "../../src/utils/rssFeedGenerator";
import { SITE_URL } from "../../src/utils/sitemapGenerator";

const PROJECT_ID = firebaseConfig.projectId;
const DATABASE_ID = firebaseConfig.firestoreDatabaseId || "(default)";
const API_KEY = firebaseConfig.apiKey;
const FIRESTORE_REST_BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/${encodeURIComponent(DATABASE_ID)}/documents`;

interface RawFirestoreDoc {
  id: string;
  data: Record<string, any>;
}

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

async function fetchCollectionDocsRest(collectionId: string): Promise<RawFirestoreDoc[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(`${FIRESTORE_REST_BASE}:runQuery?key=${encodeURIComponent(API_KEY)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId }],
          limit: 500,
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

function resolveFeedType(rawPath: string, queryType: string): SiteRssFeedType {
  const pathLower = rawPath.toLowerCase();
  const qt = queryType.toLowerCase().trim();
  if (qt === "blog" || pathLower.startsWith("/blog")) return "blog";
  if (qt === "news" || qt === "novice" || pathLower.startsWith("/novice")) return "news";
  if (
    qt === "ads" ||
    qt === "ad" ||
    qt === "mali-oglasi" ||
    pathLower.startsWith("/mali-oglasi") ||
    pathLower.startsWith("/oglasi")
  ) {
    return "ads";
  }
  if (qt === "events" || qt === "event" || qt === "dogodki" || pathLower.startsWith("/dogodki")) {
    return "events";
  }
  if (
    qt === "deals" ||
    qt === "deal" ||
    qt === "akcije" ||
    qt === "ugodnosti" ||
    pathLower.startsWith("/akcije") ||
    pathLower.startsWith("/ugodnosti")
  ) {
    return "deals";
  }
  if (qt === "directory" || qt === "imenik" || pathLower.startsWith("/imenik")) {
    return "directory";
  }
  return "all";
}

function resolveOrigin(event: Parameters<Handler>[0]): string {
  const xfHost = event.headers["x-forwarded-host"] || event.headers["X-Forwarded-Host"];
  const host = (xfHost || event.headers.host || event.headers.Host || "").split(",")[0].trim();
  if (!host) return SITE_URL;
  const xfProto = event.headers["x-forwarded-proto"] || event.headers["X-Forwarded-Proto"];
  const proto = (xfProto || (host.startsWith("localhost") ? "http" : "https")).split(",")[0].trim();
  return `${proto}://${host}`;
}

export const handler: Handler = async (event) => {
  try {
    const query = event.queryStringParameters || {};
    const mode = (query.mode || "").toLowerCase().trim();
    const originalPath =
      event.headers["x-nf-original-path"] ||
      event.path ||
      "/rss.xml";
    const origin = resolveOrigin(event);

    // JSON metadata directory endpoint (/api/rss/feeds)
    if (mode === "directory" || originalPath.toLowerCase().startsWith("/api/rss/feeds")) {
      const [postDocs, adDocs, eventDocs, dirDocs] = await Promise.all([
        fetchCollectionDocsRest("posts"),
        fetchCollectionDocsRest("ads"),
        fetchCollectionDocsRest("events"),
        fetchCollectionDocsRest("directory_entries"),
      ]);

      const blogItems = postDocs.map((e) => formatFirestoreDocToRssItem(e.data, e.id, "blog")).filter((x): x is SiteRssItem => Boolean(x));
      const newsItems = postDocs.map((e) => formatFirestoreDocToRssItem(e.data, e.id, "news")).filter((x): x is SiteRssItem => Boolean(x));
      const dealItems = postDocs.map((e) => formatFirestoreDocToRssItem(e.data, e.id, "deals")).filter((x): x is SiteRssItem => Boolean(x));
      const adItems = adDocs.map((e) => formatAdDocToRssItem(e.data, e.id)).filter((x): x is SiteRssItem => Boolean(x));
      const eventItems = eventDocs.map((e) => formatEventDocToRssItem(e.data, e.id)).filter((x): x is SiteRssItem => Boolean(x));
      const dirItems = dirDocs.map((e) => formatDirectoryDocToRssItem(e.data, e.id)).filter((x): x is SiteRssItem => Boolean(x));

      const buckets: Record<SiteRssFeedType, SiteRssItem[]> = {
        all: [...blogItems, ...newsItems, ...dealItems, ...adItems, ...eventItems, ...dirItems],
        blog: blogItems,
        news: newsItems,
        deals: dealItems,
        ads: adItems,
        events: eventItems,
        directory: dirItems,
      };

      const feeds = PORTAL_RSS_FEEDS.map((def) => {
        const list = buckets[def.id] || [];
        const newestMs = list.reduce((max, it) => (it.timestampMs > max ? it.timestampMs : max), 0);
        return {
          ...def,
          url: `${origin}${def.path}`,
          canonicalUrl: `${SITE_URL}${def.path}`,
          itemCount: list.length,
          lastUpdated: newestMs > 0 ? new Date(newestMs).toISOString() : null,
        };
      });

      return {
        statusCode: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "public, max-age=60, must-revalidate",
          "Access-Control-Allow-Origin": "*",
          "X-Content-Type-Options": "nosniff",
        },
        body: JSON.stringify({ feeds }),
      };
    }

    const feedType = resolveFeedType(originalPath, query.type || "");
    const categoryFilter = typeof query.category === "string" ? query.category.trim().slice(0, 80) : undefined;
    const parsedLimit = Number(query.limit);
    const maxItems = Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(100, Math.floor(parsedLimit)) : 60;

    const needPosts = feedType === "all" || feedType === "blog" || feedType === "news" || feedType === "deals";
    const needAds = feedType === "all" || feedType === "ads";
    const needEvents = feedType === "all" || feedType === "events";
    const needDirectory = feedType === "all" || feedType === "directory";

    const [postDocs, adDocs, eventDocs, dirDocs] = await Promise.all([
      needPosts ? fetchCollectionDocsRest("posts") : Promise.resolve([]),
      needAds ? fetchCollectionDocsRest("ads") : Promise.resolve([]),
      needEvents ? fetchCollectionDocsRest("events") : Promise.resolve([]),
      needDirectory ? fetchCollectionDocsRest("directory_entries") : Promise.resolve([]),
    ]);

    let items: SiteRssItem[] = [];
    if (needPosts) {
      for (const entry of postDocs) {
        const formatted = formatFirestoreDocToRssItem(entry.data, entry.id, feedType);
        if (formatted) items.push(formatted);
      }
    }
    if (needAds) {
      for (const entry of adDocs) {
        const formatted = formatAdDocToRssItem(entry.data, entry.id);
        if (formatted) items.push(formatted);
      }
    }
    if (needEvents) {
      for (const entry of eventDocs) {
        const formatted = formatEventDocToRssItem(entry.data, entry.id);
        if (formatted) items.push(formatted);
      }
    }
    if (needDirectory) {
      for (const entry of dirDocs) {
        const formatted = formatDirectoryDocToRssItem(entry.data, entry.id);
        if (formatted) items.push(formatted);
      }
    }

    if (categoryFilter) {
      const targetCat = categoryFilter.toLowerCase();
      items = items.filter((formatted) =>
        (formatted.categories || [formatted.category]).some((c) => c.toLowerCase().includes(targetCat))
      );
    }

    const feedDef = PORTAL_RSS_FEEDS.find((f) => f.id === feedType) || PORTAL_RSS_FEEDS[0];
    const selfPath = originalPath.startsWith("/.netlify/") ? feedDef.path : originalPath;
    const extraParams = new URLSearchParams();
    if (categoryFilter) extraParams.set("category", categoryFilter);
    if (query.limit) extraParams.set("limit", String(maxItems));
    const qs = extraParams.toString();
    const selfUrl = `${origin}${selfPath}${qs ? `?${qs}` : ""}`;

    const xml = generateSiteRssXml(items, {
      feedType,
      selfUrl,
      maxItems,
    });

    const etag = `"${crypto.createHash("sha1").update(xml).digest("hex")}"`;
    const newestMs = items.reduce((max, it) => (it.timestampMs > max ? it.timestampMs : max), 0);
    const lastModified = new Date(newestMs > 0 ? newestMs : Date.now()).toUTCString();

    const ifNoneMatch = event.headers["if-none-match"] || event.headers["If-None-Match"];
    if (ifNoneMatch && ifNoneMatch === etag) {
      return {
        statusCode: 304,
        headers: {
          ETag: etag,
          "Last-Modified": lastModified,
          "Cache-Control": "public, max-age=60, must-revalidate",
        },
        body: "",
      };
    }

    return {
      statusCode: 200,
      headers: {
        "Content-Type": "application/rss+xml; charset=utf-8",
        "Cache-Control": "public, max-age=60, must-revalidate",
        ETag: etag,
        "Last-Modified": lastModified,
        "Access-Control-Allow-Origin": "*",
        "X-Content-Type-Options": "nosniff",
      },
      body: xml,
    };
  } catch {
    const fallbackXml = generateSiteRssXml([], {
      feedType: "all",
      selfUrl: `${SITE_URL}/rss.xml`,
    });
    return {
      statusCode: 200,
      headers: {
        "Content-Type": "application/rss+xml; charset=utf-8",
        "Cache-Control": "no-cache",
        "X-Content-Type-Options": "nosniff",
      },
      body: fallbackXml,
    };
  }
};
