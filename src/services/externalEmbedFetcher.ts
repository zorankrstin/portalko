import dns from "node:dns/promises";
import net from "node:net";

export type ExternalEmbedFallbackReason =
  | "cloudflare"
  | "bot_protection"
  | "timeout"
  | "unreachable"
  | "http_error"
  | "rate_limited";

export interface ExternalEmbedMetadata {
  url: string;
  originalUrl: string;
  domain: string;
  siteName: string;
  faviconUrl: string;
  title: string;
  description: string;
  imageUrl?: string;
  images: string[];
  price?: string;
  oldPrice?: string;
  discount?: string;
  location?: string;
  tags?: string[];
  publishedTime?: string;
  author?: string;
  fetchedAt: string;
  partial?: boolean;
  warning?: string;
  fallbackReason?: ExternalEmbedFallbackReason;
}

const MAX_HTML_BYTES = 1_500_000;
const MAX_REDIRECTS = 6;
const FETCH_TIMEOUT_MS = 6_500;
const MICROLINK_TIMEOUT_MS = 6_500;
const WAYBACK_TIMEOUT_MS = 6_000;
const EMBED_CACHE_TTL_MS = 15 * 60 * 1000;
const MICROLINK_COOLDOWN_MS = 10 * 60 * 1000;
const embedServerCache = new Map<string, { meta: ExternalEmbedMetadata; expiresAt: number }>();
let microlinkCooldownUntil = 0;

function decodeHtmlEntities(raw: string): string {
  if (!raw) return "";
  return raw
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&euro;/gi, "€")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/\s+/g, " ")
    .trim();
}

function stripTags(raw: string): string {
  if (!raw) return "";
  return decodeHtmlEntities(raw.replace(/<[^>]*>/g, " "));
}

function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase();
  if (!clean) return true;

  // Strip IPv6-mapped IPv4 prefix
  const mappedMatch = clean.match(/^::ffff:([0-9.]+)$/);
  const targetIp = mappedMatch ? mappedMatch[1] : clean;

  if (net.isIPv4(targetIp)) {
    const parts = targetIp.split(".").map((n) => parseInt(n, 10));
    if (parts.length !== 4 || parts.some((n) => isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a >= 224) return true; // multicast / reserved
    return false;
  }

  if (net.isIPv6(targetIp)) {
    if (targetIp === "::" || targetIp === "::1") return true;
    if (targetIp.startsWith("fe80:") || targetIp.startsWith("fc") || targetIp.startsWith("fd")) return true;
    return false;
  }

  return true;
}

export async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let candidate = (rawUrl || "").trim();
  if (!candidate) {
    throw new Error("Vnesite veljaven spletni naslov (URL).");
  }
  if (!/^[a-z][a-z0-9+.-]*:/i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error("Spletni naslov (URL) ni veljaven.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Podprti sta samo varni povezavi HTTP in HTTPS.");
  }

  const host = parsed.hostname.trim().toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    throw new Error("Notranji ali lokalni naslovi niso dovoljeni.");
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error("Zasebni ali lokalni IP naslovi niso dovoljeni.");
    }
    return parsed;
  }

  try {
    const resolved = await dns.lookup(host, { all: true, verbatim: true });
    if (!resolved || resolved.length === 0) {
      throw new Error("Domene ni bilo mogoče najti.");
    }
    for (const entry of resolved) {
      if (isPrivateOrReservedIp(entry.address)) {
        throw new Error("Ciljni strežnik kaže na zasebno omrežje in ni dovoljen.");
      }
    }
  } catch (err: any) {
    if (err?.message?.includes("ni dovoljen") || err?.message?.includes("Domene")) {
      throw err;
    }
    throw new Error("Domene spletne strani ni bilo mogoče razrešiti.");
  }

  return parsed;
}

function resolveAbsoluteUrl(maybeRelative: string | undefined | null, baseUrl: string): string | undefined {
  const val = (maybeRelative || "").trim();
  if (!val || val.startsWith("data:") || val.startsWith("javascript:") || val.startsWith("#")) {
    return undefined;
  }
  try {
    const resolved = new URL(val, baseUrl);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return undefined;
    return resolved.toString();
  } catch {
    return undefined;
  }
}

function isLikelyLogoOrIconUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    /\.svg(\?|$)/i.test(lower) ||
    /(?:^|[/_.-])(favicon|logo|icon|sprite|pixel|spacer|blank|placeholder|spinner|avatar|badge|dummy|noimage|no-image|1x1)(?:[/_.-]|$)/i.test(lower) ||
    lower.includes("_graphics/") ||
    lower.includes("dummyimage.com") ||
    lower.includes("via.placeholder.com")
  );
}

function parseMetaTags(html: string): Record<string, string[]> {
  const map: Record<string, string[]> = {};
  const metaRegex = /<meta\b([^>]*?)>/gi;
  let m: RegExpExecArray | null;

  while ((m = metaRegex.exec(html)) !== null) {
    const attrsStr = m[1];
    const attrs: Record<string, string> = {};
    const attrRegex = /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
    let a: RegExpExecArray | null;
    while ((a = attrRegex.exec(attrsStr)) !== null) {
      const key = a[1].toLowerCase();
      const value = a[2] ?? a[3] ?? a[4] ?? "";
      attrs[key] = decodeHtmlEntities(value);
    }

    const nameKey = (attrs.property || attrs.name || attrs.itemprop || "").toLowerCase().trim();
    const content = (attrs.content || "").trim();
    if (nameKey && content) {
      if (!map[nameKey]) map[nameKey] = [];
      map[nameKey].push(content);
    }
  }
  return map;
}

function parseLinkTags(html: string): { rel: string; href: string }[] {
  const results: { rel: string; href: string }[] = [];
  const linkRegex = /<link\b([^>]*?)>/gi;
  let m: RegExpExecArray | null;
  while ((m = linkRegex.exec(html)) !== null) {
    const attrsStr = m[1];
    const relMatch = attrsStr.match(/rel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i);
    const hrefMatch = attrsStr.match(/href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i);
    const rel = (relMatch?.[1] || relMatch?.[2] || relMatch?.[3] || "").toLowerCase().trim();
    const href = decodeHtmlEntities(hrefMatch?.[1] || hrefMatch?.[2] || hrefMatch?.[3] || "").trim();
    if (rel && href) {
      results.push({ rel, href });
    }
  }
  return results;
}

function extractContentImagesFromHtml(html: string, baseUrl: string): string[] {
  const results: string[] = [];
  const seen = new Set<string>();
  const imgRegex = /<img\b([^>]*?)>/gi;
  let m: RegExpExecArray | null;

  while ((m = imgRegex.exec(html)) !== null) {
    const attrsStr = m[1];
    const srcMatch =
      attrsStr.match(/\bdata-src\s*=\s*(?:"([^"]*)"|'([^']*)')/i) ||
      attrsStr.match(/\bdata-lazy-src\s*=\s*(?:"([^"]*)"|'([^']*)')/i) ||
      attrsStr.match(/\bdata-original\s*=\s*(?:"([^"]*)"|'([^']*)')/i) ||
      attrsStr.match(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i);
    let rawSrc = decodeHtmlEntities(srcMatch?.[1] || srcMatch?.[2] || srcMatch?.[3] || "").trim();

    if (!rawSrc) {
      const srcsetMatch = attrsStr.match(/\b(?:data-srcset|srcset)\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
      const srcsetVal = srcsetMatch?.[1] || srcsetMatch?.[2] || "";
      if (srcsetVal) {
        const candidates = srcsetVal.split(",").map((c) => c.trim().split(/\s+/)[0]).filter(Boolean);
        rawSrc = decodeHtmlEntities(candidates[candidates.length - 1] || "").trim();
      }
    }
    if (!rawSrc) continue;

    const abs = resolveAbsoluteUrl(rawSrc, baseUrl);
    if (!abs || seen.has(abs)) continue;
    if (isLikelyLogoOrIconUrl(abs)) continue;

    // Skip tiny explicit dimensions (e.g. width="16" height="16")
    const widthMatch = attrsStr.match(/\bwidth\s*=\s*["']?(\d+)/i);
    const heightMatch = attrsStr.match(/\bheight\s*=\s*["']?(\d+)/i);
    const w = widthMatch ? parseInt(widthMatch[1], 10) : 0;
    const h = heightMatch ? parseInt(heightMatch[1], 10) : 0;
    if ((w > 0 && w < 80) || (h > 0 && h < 80)) continue;

    seen.add(abs);
    results.push(abs);
    if (results.length >= 8) break;
  }

  return results;
}

function decodeHtmlBuffer(bytes: Uint8Array, contentType: string): string {
  const headerCharsetMatch = contentType.match(/charset\s*=\s*["']?([a-z0-9_-]+)/i);
  const latinPreview = Buffer.from(bytes.subarray(0, 2048)).toString("latin1");
  const metaCharsetMatch =
    latinPreview.match(/<meta\b[^>]*charset\s*=\s*["']?([a-z0-9_-]+)/i) ||
    latinPreview.match(/<meta\b[^>]*content\s*=\s*["'][^"']*charset\s*=\s*([a-z0-9_-]+)/i);
  const rawCharset = (headerCharsetMatch?.[1] || metaCharsetMatch?.[1] || "utf-8").toLowerCase().trim();

  const normalizedCharset =
    rawCharset === "win-1250" || rawCharset === "cp1250" ? "windows-1250" :
    rawCharset === "iso8859-2" || rawCharset === "latin2" ? "iso-8859-2" :
    rawCharset === "iso8859-1" || rawCharset === "latin1" ? "windows-1252" :
    rawCharset;

  try {
    return new TextDecoder(normalizedCharset).decode(bytes);
  } catch {
    return Buffer.from(bytes).toString("utf8");
  }
}

function formatPriceString(rawPrice: string | number | undefined, currency?: string): string | undefined {
  if (rawPrice === undefined || rawPrice === null) return undefined;
  const rawStr = String(rawPrice).trim();
  if (!rawStr) return undefined;

  // Already contains currency symbol or non-numeric words like "Po dogovoru"
  if (/€|eur|\$|usd|po dogovoru|brezplačno/i.test(rawStr)) {
    return rawStr.replace(/\s*EUR\b/i, " €");
  }

  const normalizedNum = Number(rawStr.replace(/\s+/g, "").replace(",", "."));
  if (Number.isFinite(normalizedNum) && normalizedNum > 0) {
    const formatted = normalizedNum.toLocaleString("sl-SI", {
      minimumFractionDigits: normalizedNum % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    });
    const cur = (currency || "EUR").toUpperCase();
    return cur === "EUR" || cur === "€" ? `${formatted} €` : `${formatted} ${cur}`;
  }
  return rawStr;
}

function extractPriceFromText(text?: string): string | undefined {
  if (!text) return undefined;
  // Matches e.g. "14900 EUR", "14.900 €", "1.299,99 EUR", "€ 499"
  const afterRegex = /(\d{1,3}(?:[.\s]\d{3})+|\d+)(?:,(\d{1,2}))?\s*(€|EUR)\b/i;
  const afterMatch = text.match(afterRegex);
  if (afterMatch) {
    const intRaw = afterMatch[1].replace(/[.\s]/g, "");
    const decRaw = afterMatch[2] || "";
    const num = Number(decRaw ? `${intRaw}.${decRaw}` : intRaw);
    if (Number.isFinite(num) && num > 0 && num < 10_000_000) {
      return `${num.toLocaleString("sl-SI", {
        minimumFractionDigits: decRaw ? Math.min(2, decRaw.length) : 0,
        maximumFractionDigits: 2,
      })} €`;
    }
  }
  const beforeRegex = /(?:€|EUR)\s*(\d{1,3}(?:[.\s]\d{3})+|\d+)(?:,(\d{1,2}))?/i;
  const beforeMatch = text.match(beforeRegex);
  if (beforeMatch) {
    const intRaw = beforeMatch[1].replace(/[.\s]/g, "");
    const decRaw = beforeMatch[2] || "";
    const num = Number(decRaw ? `${intRaw}.${decRaw}` : intRaw);
    if (Number.isFinite(num) && num > 0 && num < 10_000_000) {
      return `${num.toLocaleString("sl-SI", {
        minimumFractionDigits: decRaw ? Math.min(2, decRaw.length) : 0,
        maximumFractionDigits: 2,
      })} €`;
    }
  }
  return undefined;
}

function computeDiscountLabel(oldPriceStr?: string, newPriceStr?: string): string | undefined {
  if (!oldPriceStr || !newPriceStr) return undefined;
  const oldNum = parseFloat(oldPriceStr.replace(/[^0-9.,]/g, "").replace(",", "."));
  const newNum = parseFloat(newPriceStr.replace(/[^0-9.,]/g, "").replace(",", "."));
  if (Number.isFinite(oldNum) && Number.isFinite(newNum) && oldNum > newNum && oldNum > 0) {
    const pct = Math.round(((oldNum - newNum) / oldNum) * 100);
    if (pct >= 1 && pct <= 99) return `-${pct}%`;
  }
  return undefined;
}

interface JsonLdExtracted {
  title?: string;
  description?: string;
  images: string[];
  price?: string;
  oldPrice?: string;
  currency?: string;
  brand?: string;
  seller?: string;
  location?: string;
  author?: string;
  publishedTime?: string;
}

function parseJsonLdNodes(html: string): JsonLdExtracted {
  const out: JsonLdExtracted = { images: [] };
  const scriptRegex = /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;

  const visitNode = (node: any) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(visitNode);
      return;
    }
    if (Array.isArray(node["@graph"])) {
      visitNode(node["@graph"]);
    }

    const typeRaw = Array.isArray(node["@type"]) ? node["@type"].join(" ") : String(node["@type"] || "");
    const typeLower = typeRaw.toLowerCase();

    const isRelevantPrimary =
      typeLower.includes("product") ||
      typeLower.includes("offer") ||
      typeLower.includes("vehicle") ||
      typeLower.includes("car") ||
      typeLower.includes("realestate") ||
      typeLower.includes("apartment") ||
      typeLower.includes("house") ||
      typeLower.includes("article") ||
      typeLower.includes("webpage");

    if (!out.title && isRelevantPrimary && typeof node.name === "string") {
      out.title = decodeHtmlEntities(node.name);
    }
    if (!out.title && isRelevantPrimary && typeof node.headline === "string") {
      out.title = decodeHtmlEntities(node.headline);
    }
    if (!out.description && isRelevantPrimary && typeof node.description === "string") {
      out.description = stripTags(node.description);
    }
    if (!out.author && node.author) {
      if (typeof node.author === "string") out.author = decodeHtmlEntities(node.author);
      else if (typeof node.author?.name === "string") out.author = decodeHtmlEntities(node.author.name);
    }
    if (!out.publishedTime && typeof node.datePublished === "string") {
      out.publishedTime = node.datePublished;
    }
    if (!out.brand && node.brand) {
      if (typeof node.brand === "string") out.brand = decodeHtmlEntities(node.brand);
      else if (typeof node.brand?.name === "string") out.brand = decodeHtmlEntities(node.brand.name);
    }

    // Images
    const imgField = node.image;
    if (typeof imgField === "string") {
      out.images.push(imgField);
    } else if (Array.isArray(imgField)) {
      for (const entry of imgField) {
        if (typeof entry === "string") out.images.push(entry);
        else if (entry && typeof entry.url === "string") out.images.push(entry.url);
      }
    } else if (imgField && typeof imgField.url === "string") {
      out.images.push(imgField.url);
    }

    // Address / location
    const addr = node.address || node.areaServed || node.location?.address || node.availableAtOrFrom?.address;
    if (!out.location && addr) {
      if (typeof addr === "string") out.location = decodeHtmlEntities(addr);
      else if (typeof addr.addressLocality === "string") out.location = decodeHtmlEntities(addr.addressLocality);
      else if (typeof addr.name === "string") out.location = decodeHtmlEntities(addr.name);
    }

    // Offers
    const offersList = Array.isArray(node.offers) ? node.offers : node.offers ? [node.offers] : (typeLower.includes("offer") ? [node] : []);
    for (const offer of offersList) {
      if (!offer || typeof offer !== "object") continue;
      const cur = typeof offer.priceCurrency === "string" ? offer.priceCurrency : undefined;
      if (!out.currency && cur) out.currency = cur;

      const priceVal = offer.lowPrice ?? offer.price ?? offer.priceSpecification?.price;
      const highVal = offer.highPrice;

      if (!out.price && priceVal !== undefined && priceVal !== null && String(priceVal).trim() !== "") {
        out.price = formatPriceString(priceVal, cur || out.currency);
      }
      if (!out.oldPrice && highVal !== undefined && priceVal !== undefined && Number(highVal) > Number(priceVal)) {
        out.oldPrice = formatPriceString(highVal, cur || out.currency);
      }
      if (!out.seller && offer.seller?.name) {
        out.seller = decodeHtmlEntities(String(offer.seller.name));
      }
    }
  };

  while ((m = scriptRegex.exec(html)) !== null) {
    const jsonText = (m[1] || "").trim();
    if (!jsonText) continue;
    try {
      const parsed = JSON.parse(jsonText);
      visitNode(parsed);
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  return out;
}

function cleanTitleSiteSuffix(rawTitle: string, siteName: string, domain: string): string {
  const title = rawTitle.trim();
  if (!title) return "";
  const escapedSite = siteName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const escapedDomain = domain.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`\\s*(?:::|[|\\-–—·•:])\\s*(?:www\\.)?(?:${escapedSite}|${escapedDomain})(?:\\s*::\\s*[^|]+)?$`, "i");
  const stripped = title.replace(pattern, "").trim();
  return stripped.length >= 4 ? stripped : title;
}

function detectChallengeType(html: string): "cloudflare" | "bot_protection" | null {
  if (!html) return null;
  if (
    /just a moment\.\.\./i.test(html) ||
    /attention required!\s*\|\s*cloudflare/i.test(html) ||
    /\/cdn-cgi\/challenge-platform\//i.test(html) ||
    /window\._cf_chl_opt/i.test(html) ||
    /enable javascript and cookies to continue/i.test(html)
  ) {
    return "cloudflare";
  }
  if (
    /radware bot manager/i.test(html) ||
    /window\.SSJSInternal\b/i.test(html) ||
    /cdn\.perfdrive\.com/i.test(html) ||
    /validate\.perfdrive\.com/i.test(html) ||
    /shieldsquare/i.test(html) ||
    /captcha-delivery\.com/i.test(html) ||
    /datadome/i.test(html) ||
    /_incapsula_resource/i.test(html) ||
    /perimeterx/i.test(html) ||
    /sucuri website firewall/i.test(html) ||
    /pardon our interruption/i.test(html) ||
    /please verify you are a human/i.test(html)
  ) {
    return "bot_protection";
  }
  return null;
}

function isCloudflareOrBotChallengeHtml(html: string): boolean {
  return detectChallengeType(html) !== null;
}

function isChallengeTitleOrText(title?: string, desc?: string): boolean {
  const combined = `${title || ""} ${desc || ""}`;
  return (
    /just a moment\.\.\./i.test(combined) ||
    /attention required!\s*\|\s*cloudflare/i.test(combined) ||
    /radware bot manager/i.test(combined) ||
    /bot manager captcha/i.test(combined) ||
    /shieldsquare/i.test(combined) ||
    /datadome/i.test(combined) ||
    /pardon our interruption/i.test(combined) ||
    /access denied/i.test(combined) ||
    /sorry,\s*you have been blocked/i.test(combined) ||
    /security service to protect itself/i.test(combined) ||
    /checking your browser before accessing/i.test(combined) ||
    /verify you are human/i.test(combined) ||
    /please verify you are a human/i.test(combined)
  );
}

async function fetchViaMicrolinkFallback(targetUrl: URL): Promise<ExternalEmbedMetadata> {
  if (Date.now() < microlinkCooldownUntil) {
    const err: any = new Error("Zunanji bralnik predogledov je začasno omejen (rate limit).");
    err.fallbackReason = "rate_limited";
    throw err;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), MICROLINK_TIMEOUT_MS);

  try {
    const endpoint = `https://api.microlink.io/?url=${encodeURIComponent(targetUrl.toString())}&palette=false&audio=false&video=false&iframe=false`;
    const res = await fetch(endpoint, {
      method: "GET",
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });

    const payload: any = await res.json().catch(() => null);
    if (res.status === 429 || payload?.code === "ERATE") {
      microlinkCooldownUntil = Date.now() + MICROLINK_COOLDOWN_MS;
      const err: any = new Error("Zunanji bralnik predogledov je dosegel dnevno omejitev.");
      err.fallbackReason = "rate_limited";
      throw err;
    }
    if (!res.ok || payload?.status !== "success" || !payload?.data) {
      const code = String(payload?.code || "").toUpperCase();
      const err: any = new Error(
        code === "EUNREACHABLE"
          ? "Ciljna spletna stran ne odgovarja zunanjim strežnikom."
          : "Ciljna spletna stran blokira samodejni dostop."
      );
      err.fallbackReason = code === "EUNREACHABLE" ? "unreachable" : "bot_protection";
      throw err;
    }

    const d = payload.data;
    const rawTitle = decodeHtmlEntities(String(d.title || "")).trim();
    const rawDesc = stripTags(String(d.description || "")).slice(0, 1200);

    if (isChallengeTitleOrText(rawTitle, rawDesc)) {
      const err: any = new Error("Ciljna spletna stran zahteva ročno potrditev (zaščita pred boti).");
      err.fallbackReason = /cloudflare/i.test(`${rawTitle} ${rawDesc}`) ? "cloudflare" : "bot_protection";
      throw err;
    }

    const resolvedUrl = resolveAbsoluteUrl(d.url, targetUrl.toString()) || targetUrl.toString();
    const canonicalDomain = (() => {
      try {
        return new URL(resolvedUrl).hostname.replace(/^www\./i, "").toLowerCase();
      } catch {
        return targetUrl.hostname.replace(/^www\./i, "").toLowerCase();
      }
    })();

    const siteName = (decodeHtmlEntities(String(d.publisher || "")) || KNOWN_PORTAL_BRANDS[canonicalDomain] || canonicalDomain).trim();
    // Clean patterns like "Jaguar F-Pace ... - prodam :: Avtonet :: www.Avto.net"
    let title = cleanTitleSiteSuffix(rawTitle, siteName, canonicalDomain);
    title = title.replace(/\s*::\s*Avtonet\s*::\s*www\.Avto\.net$/i, "").trim() || title;

    const images: string[] = [];
    const seen = new Set<string>();
    const pushImg = (cand?: string) => {
      const abs = resolveAbsoluteUrl(cand, resolvedUrl);
      if (abs && !seen.has(abs) && !isLikelyLogoOrIconUrl(abs)) {
        seen.add(abs);
        images.push(abs);
      }
    };
    pushImg(d.image?.url);

    const faviconUrl =
      resolveAbsoluteUrl(d.logo?.url, resolvedUrl) ||
      `https://www.google.com/s2/favicons?domain=${encodeURIComponent(canonicalDomain)}&sz=64`;

    const price = extractPriceFromText(`${rawTitle} ${rawDesc}`);

    return {
      url: resolvedUrl,
      originalUrl: targetUrl.toString(),
      domain: canonicalDomain,
      siteName,
      faviconUrl,
      title: title || canonicalDomain,
      description: rawDesc,
      imageUrl: images[0],
      images: images.slice(0, 6),
      price,
      author: typeof d.author === "string" && d.author.trim() ? decodeHtmlEntities(d.author) : undefined,
      publishedTime: typeof d.date === "string" && d.date.trim() ? d.date : undefined,
      fetchedAt: new Date().toISOString(),
    };
  } catch (err: any) {
    if (err?.name === "AbortError") {
      const timeoutErr: any = new Error("Časovna omejitev pri pridobivanju spletne strani je potekla.");
      timeoutErr.fallbackReason = "timeout";
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

const KNOWN_PORTAL_BRANDS: Record<string, string> = {
  "nepremicnine.net": "Nepremičnine.net",
  "bolha.com": "Bolha.com",
  "avto.net": "Avto.net",
  "oglasi.svet24.si": "Oglasi Svet24",
  "svet24.si": "Svet24",
  "oglasi.si": "Oglasi.si",
  "doberavto.si": "DoberAvto.si",
  "avtoglasi.si": "Avtoglasi.si",
  "mojedelo.com": "MojeDelo.com",
  "salomon.si": "Salomon.si",
  "mimovrste.com": "Mimovrste.com",
  "bigbang.si": "Big Bang",
  "ceneje.si": "Ceneje.si",
  "eventim.si": "Eventim.si",
  "mojekarte.si": "MojeKarte.si",
  "ekosklad.si": "Eko sklad",
  "njuskalo.hr": "Njuškalo.hr",
  "willhaben.at": "Willhaben.at",
};

const SLOVENIAN_SLUG_TOWNS: Array<[RegExp, string]> = [
  [/\bljubljana\b/i, "Ljubljana"],
  [/\bmaribor\b/i, "Maribor"],
  [/\bcelje\b/i, "Celje"],
  [/\bkranj\b/i, "Kranj"],
  [/\bkoper\b/i, "Koper"],
  [/\bnovo[- ]mesto\b/i, "Novo mesto"],
  [/\bvelenje\b/i, "Velenje"],
  [/\bnova[- ]gorica\b/i, "Nova Gorica"],
  [/\bptuj\b/i, "Ptuj"],
  [/\bdomzale\b/i, "Domžale"],
  [/\bkamnik\b/i, "Kamnik"],
  [/\bizola\b/i, "Izola"],
  [/\bpiran\b/i, "Piran"],
  [/\bportoroz\b/i, "Portorož"],
  [/\bbled\b/i, "Bled"],
  [/\bskofja[- ]loka\b/i, "Škofja Loka"],
  [/\btrbovlje\b/i, "Trbovlje"],
  [/\bmurska[- ]sobota\b/i, "Murska Sobota"],
  [/\bslovenj[- ]gradec\b/i, "Slovenj Gradec"],
  [/\bjesenice\b/i, "Jesenice"],
  [/\bpostojna\b/i, "Postojna"],
  [/\bkrsko\b/i, "Krško"],
  [/\bbrezice\b/i, "Brežice"],
  [/\blogatec\b/i, "Logatec"],
  [/\bvrhnika\b/i, "Vrhnika"],
  [/\bgrosuplje\b/i, "Grosuplje"],
  [/\bmenges\b/i, "Mengeš"],
  [/\bradovljica\b/i, "Radovljica"],
  [/\bajdovscina\b/i, "Ajdovščina"],
  [/\bsezana\b/i, "Sežana"],
  [/\blitija\b/i, "Litija"],
  [/\bkocevje\b/i, "Kočevje"],
  [/\bribnica\b/i, "Ribnica"],
  [/\bzagorje\b/i, "Zagorje ob Savi"],
  [/\blasko\b/i, "Laško"],
  [/\bzalec\b/i, "Žalec"],
  [/\btrzic\b/i, "Tržič"],
  [/\bidrija\b/i, "Idrija"],
  [/\btolmin\b/i, "Tolmin"],
  [/\bcrnomelj\b/i, "Črnomelj"],
  [/\btrebnje\b/i, "Trebnje"],
];

const BOILERPLATE_PATH_SEGMENTS = new Set([
  "oglas",
  "oglasi",
  "ad",
  "ads",
  "item",
  "items",
  "izdelek",
  "izdelki",
  "product",
  "products",
  "detail",
  "details",
  "podrobnosti",
  "view",
  "show",
  "listing",
  "category",
  "kategorija",
  "search",
  "iskanje",
  "prodaja",
  "oddaja",
  "nakup",
  "ponudba",
  "akcija",
  "akcije",
  "ostalo",
  "razno",
  "html",
  "php",
  "aspx",
  "index",
]);

const LOWERCASE_SL_WORDS = new Set([
  "in", "v", "na", "z", "s", "za", "po", "pri", "od", "do", "iz", "ob", "ali", "ter", "pa", "ki", "je",
]);

function isLikelyAdIdSegment(rawSegment: string): boolean {
  const seg = rawSegment.trim();
  if (!seg) return true;
  if (/^\d+$/.test(seg)) return true;
  // Patterns like "20.V83HS", "10.ABC12", "oglas-1234567"
  if (/^\d+\.[a-z0-9]{3,12}$/i.test(seg)) return true;
  if (/^(?:oglas|ad|id)[-_]?\d+$/i.test(seg)) return true;
  // Pure hex or mixed digits+uppercase short IDs without hyphens (e.g. "A8K3F92")
  if (!seg.includes("-") && !seg.includes("_") && /^[a-z0-9]{5,16}$/i.test(seg) && /\d/.test(seg) && /[a-z]/i.test(seg) && seg === seg.toUpperCase()) {
    return true;
  }
  return false;
}

function formatSlugSegment(rawSegment: string): string {
  const decoded = (() => {
    try {
      return decodeURIComponent(rawSegment);
    } catch {
      return rawSegment;
    }
  })();

  const cleaned = decoded
    .replace(/\.(html?|php|aspx?|jsp)$/i, "")
    .replace(/[_-]+\d{4,}$/, "")
    .replace(/^oglasi[-_]/i, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned || /^\d+$/.test(cleaned)) return "";
  return cleaned
    .split(" ")
    .map((w, idx) => {
      const lower = w.toLowerCase();
      if (idx > 0 && LOWERCASE_SL_WORDS.has(lower)) return lower;
      return w.length > 0 ? w.charAt(0).toUpperCase() + w.slice(1) : "";
    })
    .join(" ");
}

function buildFallbackWarning(canonicalDomain: string, reason: ExternalEmbedFallbackReason): string {
  if (reason === "timeout" || reason === "unreachable") {
    return `Strežnik ${canonicalDomain} ne odgovarja na samodejne poizvedbe zunanjih strežnikov (časovna omejitev ali geografska blokada), zato fotografije in celotnega opisa ni bilo mogoče prebrati. Naslov in povezava sta pripravljena iz URL-ja – pred objavo dopolnite opis, ceno in fotografijo.`;
  }
  if (reason === "bot_protection") {
    return `Stran ${canonicalDomain} uporablja zaščito pred boti (npr. Radware/CAPTCHA), zato slik in celotnega opisa ni mogoče samodejno prebrati. Povezava in osnovni podatki so priloženi – pred objavo po potrebi dopolnite opis, ceno in fotografijo ročno.`;
  }
  if (reason === "cloudflare") {
    return `Stran ${canonicalDomain} uporablja zaščito Cloudflare, zato slik in celotnega opisa ni mogoče samodejno prebrati. Povezava in osnovni podatki so priloženi – pred objavo po potrebi dopolnite opis, ceno in fotografijo ročno.`;
  }
  return `Podrobnosti s strani ${canonicalDomain} ni bilo mogoče samodejno prebrati. Povezava in osnovni podatki iz URL-ja so priloženi – pred objavo po potrebi dopolnite opis, ceno in fotografijo ročno.`;
}

function buildProtectedUrlFallbackMetadata(
  targetUrl: URL,
  reason: ExternalEmbedFallbackReason = "unreachable",
  warningReason?: string
): ExternalEmbedMetadata {
  const canonicalDomain = targetUrl.hostname.replace(/^www\./i, "").toLowerCase();
  const siteName = KNOWN_PORTAL_BRANDS[canonicalDomain] || canonicalDomain;
  const rawSegments = targetUrl.pathname
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean);

  const nonIdSegments = rawSegments.filter((seg) => !isLikelyAdIdSegment(seg));
  const meaningfulSegments = nonIdSegments.filter(
    (seg) => !BOILERPLATE_PATH_SEGMENTS.has(seg.toLowerCase().replace(/\.(html?|php|aspx?|jsp)$/i, ""))
  );

  // Pick the last meaningful segment as the ad title (e.g. "loncena-pec" -> "Loncena pec")
  const readableParts = meaningfulSegments
    .map((seg) => formatSlugSegment(seg))
    .filter((s) => s.length >= 2);

  const primaryTitle = readableParts.length > 0 ? readableParts[readableParts.length - 1] : `Oglas na ${siteName}`;

  const fullSlugText = nonIdSegments.join(" ").replace(/[-_]+/g, " ");
  let location: string | undefined;
  for (const [pattern, townName] of SLOVENIAN_SLUG_TOWNS) {
    if (pattern.test(fullSlugText)) {
      location = townName;
      break;
    }
  }

  // Build tags prioritizing the ad title words first, then category words
  const tagSet = new Set<string>();
  const prioritizedParts = [...readableParts].reverse();
  for (const part of prioritizedParts) {
    for (const token of part.split(/\s+/)) {
      const cleanToken = token.toLowerCase().replace(/[^a-zčšž0-9]/gi, "");
      if (
        cleanToken.length >= 3 &&
        cleanToken.length <= 24 &&
        !/^\d+$/.test(cleanToken) &&
        !LOWERCASE_SL_WORDS.has(cleanToken) &&
        !BOILERPLATE_PATH_SEGMENTS.has(cleanToken) &&
        tagSet.size < 6
      ) {
        tagSet.add(cleanToken);
      }
    }
  }

  return {
    url: targetUrl.toString(),
    originalUrl: targetUrl.toString(),
    domain: canonicalDomain,
    siteName,
    faviconUrl: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(canonicalDomain)}&sz=64`,
    title: primaryTitle,
    description: "",
    images: [],
    location,
    tags: tagSet.size > 0 ? Array.from(tagSet) : undefined,
    fetchedAt: new Date().toISOString(),
    partial: true,
    fallbackReason: reason,
    warning: warningReason || buildFallbackWarning(canonicalDomain, reason),
  };
}

function unwrapWaybackUrl(maybeArchivedUrl: string): string {
  const match = maybeArchivedUrl.match(/^https?:\/\/web\.archive\.org\/web\/\d+(?:[a-z_]+)?\/(https?:\/\/.+)$/i);
  if (match?.[1]) return match[1];
  const relMatch = maybeArchivedUrl.match(/^\/web\/\d+(?:[a-z_]+)?\/(https?:\/\/.+)$/i);
  if (relMatch?.[1]) return relMatch[1];
  return maybeArchivedUrl;
}

async function fetchViaWaybackFallback(targetUrl: URL): Promise<ExternalEmbedMetadata | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), WAYBACK_TIMEOUT_MS);
  try {
    const availRes = await fetch(
      `https://archive.org/wayback/available?url=${encodeURIComponent(targetUrl.toString())}`,
      { signal: controller.signal }
    );
    if (!availRes.ok) return null;
    const availJson: any = await availRes.json().catch(() => null);
    const closestUrl = availJson?.archived_snapshots?.closest?.url;
    if (!closestUrl || typeof closestUrl !== "string") return null;

    // Request raw archived document (`id_` skips Archive.org wrapper UI)
    const rawSnapUrl = closestUrl
      .replace(/^http:\/\//i, "https://")
      .replace(/\/web\/(\d+)\//, "/web/$1id_/");

    const snapRes = await fetch(rawSnapUrl, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; PortalkoBot/1.0)",
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
      },
    });
    if (!snapRes.ok) return null;
    const html = (await snapRes.text()).slice(0, MAX_HTML_BYTES);
    if (!html || isCloudflareOrBotChallengeHtml(html)) return null;

    const extracted = extractMetadataFromHtml(html, targetUrl.toString(), targetUrl.toString());
    if (isChallengeTitleOrText(extracted.title, extracted.description)) return null;

    // Ensure images/links don't remain wrapped in web.archive.org paths
    extracted.url = unwrapWaybackUrl(extracted.url);
    extracted.images = extracted.images.map(unwrapWaybackUrl);
    extracted.imageUrl = extracted.images[0];
    extracted.faviconUrl = unwrapWaybackUrl(extracted.faviconUrl);
    return extracted;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function extractMetadataFromHtml(
  html: string,
  finalUrlStr: string,
  originalUrlStr: string
): ExternalEmbedMetadata {
  const finalParsedUrl = new URL(finalUrlStr);
  const domain = finalParsedUrl.hostname.replace(/^www\./i, "").toLowerCase();

  const meta = parseMetaTags(html);
  const links = parseLinkTags(html);
  const jsonLd = parseJsonLdNodes(html);

  const canonicalRaw = meta["og:url"]?.[0] || links.find((l) => l.rel === "canonical")?.href;
  const canonicalUrl = resolveAbsoluteUrl(canonicalRaw, finalUrlStr) || finalUrlStr;
  const canonicalDomain = (() => {
    try {
      return new URL(canonicalUrl).hostname.replace(/^www\./i, "").toLowerCase();
    } catch {
      return domain;
    }
  })();

  const rawSiteName =
    meta["og:site_name"]?.[0] ||
    meta["application-name"]?.[0] ||
    jsonLd.seller ||
    KNOWN_PORTAL_BRANDS[canonicalDomain] ||
    canonicalDomain;
  const siteName = rawSiteName.trim() || canonicalDomain;

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const rawTitle =
    meta["og:title"]?.[0] ||
    meta["twitter:title"]?.[0] ||
    jsonLd.title ||
    (titleMatch ? stripTags(titleMatch[1]) : "") ||
    (h1Match ? stripTags(h1Match[1]) : "") ||
    canonicalDomain;
  const title = cleanTitleSiteSuffix(rawTitle, siteName, canonicalDomain);

  const rawDesc =
    meta["og:description"]?.[0] ||
    meta["twitter:description"]?.[0] ||
    meta["description"]?.[0] ||
    jsonLd.description ||
    "";
  const description = stripTags(rawDesc).slice(0, 1200);

  const rawImageCandidates = [
    ...(meta["og:image:secure_url"] || []),
    ...(meta["og:image"] || []),
    ...(meta["og:image:url"] || []),
    ...(meta["twitter:image"] || []),
    ...(meta["twitter:image:src"] || []),
    ...(meta["image"] || []),
    ...(meta["thumbnail"] || []),
    ...(jsonLd.images || []),
    ...links.filter((l) => l.rel === "image_src").map((l) => l.href),
  ];

  const resolvedImages: string[] = [];
  const seenImg = new Set<string>();
  for (const candidate of rawImageCandidates) {
    const abs = resolveAbsoluteUrl(candidate, finalUrlStr);
    if (abs && !seenImg.has(abs)) {
      seenImg.add(abs);
      resolvedImages.push(abs);
    }
  }

  const nonLogoResolved = resolvedImages.filter((u) => !isLikelyLogoOrIconUrl(u));
  if (nonLogoResolved.length === 0) {
    const htmlImages = extractContentImagesFromHtml(html, finalUrlStr);
    for (const htmlImg of htmlImages) {
      if (!seenImg.has(htmlImg)) {
        seenImg.add(htmlImg);
        resolvedImages.push(htmlImg);
      }
    }
  }

  resolvedImages.sort((a, b) => Number(isLikelyLogoOrIconUrl(a)) - Number(isLikelyLogoOrIconUrl(b)));

  const iconCandidate =
    links.find((l) => l.rel === "apple-touch-icon")?.href ||
    links.find((l) => l.rel.includes("icon"))?.href;
  const faviconUrl =
    resolveAbsoluteUrl(iconCandidate, finalUrlStr) ||
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(canonicalDomain)}&sz=64`;

  const metaCurrency =
    meta["product:price:currency"]?.[0] ||
    meta["og:price:currency"]?.[0] ||
    jsonLd.currency ||
    "EUR";
  const metaPriceRaw =
    meta["product:price:amount"]?.[0] ||
    meta["og:price:amount"]?.[0] ||
    meta["price"]?.[0];
  const price =
    formatPriceString(metaPriceRaw, metaCurrency) ||
    jsonLd.price ||
    extractPriceFromText(`${rawTitle} ${description}`);

  const metaOldPriceRaw =
    meta["product:original_price:amount"]?.[0] ||
    meta["og:original_price:amount"]?.[0];
  const oldPrice = formatPriceString(metaOldPriceRaw, metaCurrency) || jsonLd.oldPrice;
  const discount = computeDiscountLabel(oldPrice, price);

  const location =
    meta["og:locality"]?.[0] ||
    meta["product:location"]?.[0] ||
    jsonLd.location ||
    undefined;

  const rawKeywordStrings = [
    ...(meta["article:tag"] || []),
    ...(meta["keywords"] || []),
  ];
  const tagSet = new Set<string>();
  for (const kStr of rawKeywordStrings) {
    for (const part of kStr.split(",")) {
      const cleaned = part.replace(/^#/, "").trim();
      if (cleaned.length >= 2 && cleaned.length <= 32 && tagSet.size < 6) {
        tagSet.add(cleaned);
      }
    }
  }
  if (jsonLd.brand && tagSet.size < 6) {
    tagSet.add(jsonLd.brand);
  }

  return {
    url: canonicalUrl,
    originalUrl: originalUrlStr,
    domain: canonicalDomain,
    siteName,
    faviconUrl,
    title: title || canonicalDomain,
    description,
    imageUrl: resolvedImages[0],
    images: resolvedImages.slice(0, 6),
    price,
    oldPrice,
    discount,
    location,
    tags: tagSet.size > 0 ? Array.from(tagSet) : undefined,
    publishedTime: meta["article:published_time"]?.[0] || jsonLd.publishedTime,
    author: meta["author"]?.[0] || jsonLd.author,
    fetchedAt: new Date().toISOString(),
  };
}

async function fetchHtmlWithCookies(
  initialUrl: string,
  signal: AbortSignal
): Promise<{ response: Response; finalUrl: string }> {
  let currentUrl = initialUrl;
  const cookieJar = new Map<string, string>();

  const buildCookieHeader = () =>
    Array.from(cookieJar.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");

  const recordCookies = (headers: Headers) => {
    const anyHeaders = headers as any;
    const setCookies: string[] =
      typeof anyHeaders.getSetCookie === "function"
        ? anyHeaders.getSetCookie()
        : headers.get("set-cookie")
        ? [headers.get("set-cookie") as string]
        : [];
    for (const sc of setCookies) {
      const pair = sc.split(";")[0]?.trim();
      const eqIdx = pair?.indexOf("=") ?? -1;
      if (pair && eqIdx > 0) {
        cookieJar.set(pair.slice(0, eqIdx).trim(), pair.slice(eqIdx + 1).trim());
      }
    }
  };

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const headers: Record<string, string> = {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
      "Accept-Language": "sl-SI,sl;q=0.9,en-US;q=0.8,en;q=0.7",
      "Upgrade-Insecure-Requests": "1",
      "Sec-Fetch-Dest": "document",
      "Sec-Fetch-Mode": "navigate",
      "Sec-Fetch-Site": hop === 0 ? "none" : "same-origin",
      "Sec-Fetch-User": "?1",
    };
    const cookieHeader = buildCookieHeader();
    if (cookieHeader) headers.Cookie = cookieHeader;

    const response = await fetch(currentUrl, {
      method: "GET",
      redirect: "manual",
      signal,
      headers,
    });

    recordCookies(response.headers);

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location || hop === MAX_REDIRECTS) {
        return { response, finalUrl: currentUrl };
      }
      const nextUrl = new URL(location, currentUrl).toString();
      const verifiedNext = await assertSafePublicUrl(nextUrl);
      currentUrl = verifiedNext.toString();
      continue;
    }

    return { response, finalUrl: currentUrl };
  }

  throw new Error("Preveč preusmeritev na ciljni spletni strani.");
}

export async function fetchExternalEmbedMetadata(rawUrl: string): Promise<ExternalEmbedMetadata> {
  const initialUrl = await assertSafePublicUrl(rawUrl);
  const cacheKey = initialUrl.toString();

  const cached = embedServerCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.meta;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  let finalUrlStr = initialUrl.toString();
  let html = "";
  let shouldFallbackToMicrolink = false;
  let failureReason: ExternalEmbedFallbackReason = "unreachable";

  try {
    const { response, finalUrl } = await fetchHtmlWithCookies(finalUrlStr, controller.signal);
    finalUrlStr = finalUrl;

    const cfMitigated = (response.headers.get("cf-mitigated") || "").toLowerCase();
    const serverHeader = (response.headers.get("server") || "").toLowerCase();
    if (
      response.status === 401 ||
      response.status === 403 ||
      response.status === 406 ||
      response.status === 429 ||
      response.status >= 500 ||
      cfMitigated === "challenge"
    ) {
      shouldFallbackToMicrolink = true;
      if (cfMitigated === "challenge" || serverHeader.includes("cloudflare")) {
        failureReason = "cloudflare";
      } else if (response.status === 429) {
        failureReason = "rate_limited";
      } else if (response.status === 403 || response.status === 401 || response.status === 406) {
        failureReason = "bot_protection";
      } else {
        failureReason = "http_error";
      }
    } else if (!response.ok) {
      throw new Error(`Ciljna spletna stran je vrnila napako (${response.status}).`);
    } else {
      const contentType = (response.headers.get("content-type") || "").toLowerCase();
      if (contentType && !contentType.includes("text/html") && !contentType.includes("application/xhtml+xml") && !contentType.includes("text/plain")) {
        throw new Error("Povezava ne kaže na spletno stran (HTML), temveč na drugo vrsto datoteke.");
      }

      const reader = response.body?.getReader();
      let rawBytes: Uint8Array;
      if (reader) {
        const chunks: Uint8Array[] = [];
        let total = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            total += value.byteLength;
            chunks.push(value);
            if (total >= MAX_HTML_BYTES) {
              await reader.cancel().catch(() => {});
              break;
            }
          }
        }
        rawBytes = Buffer.concat(chunks);
      } else {
        rawBytes = new Uint8Array((await response.arrayBuffer()).slice(0, MAX_HTML_BYTES));
      }

      html = decodeHtmlBuffer(rawBytes, contentType);

      const challengeKind = detectChallengeType(html);
      if (challengeKind) {
        shouldFallbackToMicrolink = true;
        failureReason = challengeKind;
      }
    }
  } catch (err: any) {
    const msg = String(err?.message || "");
    const isValidationError =
      msg.includes("Notranji ali lokalni") ||
      msg.includes("Zasebni ali lokalni") ||
      msg.includes("zasebno omrežje") ||
      msg.includes("Podprti sta samo") ||
      msg.includes("Spletni naslov (URL) ni veljaven") ||
      msg.includes("Domene ni bilo") ||
      msg.includes("Domene spletne strani") ||
      msg.includes("Povezava ne kaže na spletno stran");
    if (isValidationError) {
      throw err;
    }
    shouldFallbackToMicrolink = true;
    failureReason = err?.name === "AbortError" ? "timeout" : "unreachable";
  } finally {
    clearTimeout(timeout);
  }

  let result: ExternalEmbedMetadata;

  if (shouldFallbackToMicrolink) {
    const parsedTarget = new URL(finalUrlStr);
    const [microlinkOutcome, waybackOutcome] = await Promise.allSettled([
      fetchViaMicrolinkFallback(parsedTarget),
      fetchViaWaybackFallback(parsedTarget),
    ]);

    if (microlinkOutcome.status === "fulfilled" && microlinkOutcome.value) {
      result = microlinkOutcome.value;
    } else if (waybackOutcome.status === "fulfilled" && waybackOutcome.value) {
      result = {
        ...waybackOutcome.value,
        partial: false,
      };
    } else {
      result = buildProtectedUrlFallbackMetadata(parsedTarget, failureReason);
    }
  } else {
    const extracted = extractMetadataFromHtml(html, finalUrlStr, initialUrl.toString());
    if (isChallengeTitleOrText(extracted.title, extracted.description)) {
      result = buildProtectedUrlFallbackMetadata(new URL(finalUrlStr), "bot_protection");
    } else {
      result = extracted;
    }
  }

  // Cache bounded entries (shorter TTL for partial Cloudflare fallbacks)
  if (embedServerCache.size > 200) {
    const firstKey = embedServerCache.keys().next().value;
    if (firstKey) embedServerCache.delete(firstKey);
  }
  embedServerCache.set(cacheKey, {
    meta: result,
    expiresAt: Date.now() + (result.partial ? 2 * 60 * 1000 : EMBED_CACHE_TTL_MS),
  });

  return result;
}
