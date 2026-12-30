import { useEffect, useState } from "react";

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
  fallbackReason?: "cloudflare" | "bot_protection" | "timeout" | "unreachable" | "http_error" | "rate_limited";
}

export function normalizeExternalUrl(raw: string): string {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "";
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function extractDomainFromUrl(url?: string): string {
  if (!url) return "";
  try {
    const normalized = normalizeExternalUrl(url);
    return new URL(normalized).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

export function isGenericExternalUrl(raw?: string | null): boolean {
  const input = (raw || "").trim();
  if (!input) return false;
  if (input.includes("<iframe") || input.includes("<blockquote") || /\s/.test(input)) {
    return false;
  }
  if (!/^https?:\/\//i.test(input) && !input.startsWith("www.")) {
    return false;
  }
  const normalized = normalizeExternalUrl(input);
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    // Exclude video/social platforms handled by dedicated rich embeds and own domain
    if (
      host.includes("youtube.com") ||
      host.includes("youtu.be") ||
      host.includes("youtube-nocookie.com") ||
      host.includes("tiktok.com") ||
      host.includes("instagram.com") ||
      host.includes("facebook.com") ||
      host.includes("fb.watch") ||
      host.includes("twitter.com") ||
      host === "x.com" ||
      host.endsWith(".x.com") ||
      host.includes("portalko.net")
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function extractEmbedSourceUrl(rawInput?: string | null): string | undefined {
  const input = (rawInput || "").trim();
  if (!input) return undefined;

  const validatePublicHttpUrl = (cand: string): string | undefined => {
    const cleaned = cand.trim();
    if (!cleaned || cleaned.startsWith("data:") || cleaned.startsWith("blob:") || cleaned.startsWith("javascript:")) {
      return undefined;
    }
    const normalized = normalizeExternalUrl(cleaned);
    try {
      const parsed = new URL(normalized);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return undefined;
      if (parsed.hostname.toLowerCase().includes("portalko.net")) return undefined;
      return parsed.toString();
    } catch {
      return undefined;
    }
  };

  // 1. Plain single URL
  if (!input.includes("<") && !/\s/.test(input)) {
    if (/^https?:\/\//i.test(input) || input.startsWith("www.")) {
      return validatePublicHttpUrl(input);
    }
    return undefined;
  }

  // 2. Instagram permalink attribute
  const igMatch = input.match(/data-instgrm-permalink=["']([^"']+)["']/i);
  if (igMatch?.[1]) {
    const valid = validatePublicHttpUrl(igMatch[1]);
    if (valid) return valid;
  }

  // 3. Cite attribute (TikTok, etc.)
  const citeMatch = input.match(/\bcite=["']([^"']+)["']/i);
  if (citeMatch?.[1]) {
    const valid = validatePublicHttpUrl(citeMatch[1]);
    if (valid) return valid;
  }

  // 4. <iframe src="...">
  const iframeSrcMatch = input.match(/<iframe[^>]+src=["']([^"']+)["']/i);
  if (iframeSrcMatch?.[1]) {
    const src = iframeSrcMatch[1];
    // Facebook plugins wrap the real post URL inside ?href=...
    const fbHrefMatch = src.match(/[?&]href=([^&]+)/i);
    if (fbHrefMatch?.[1]) {
      try {
        const decoded = decodeURIComponent(fbHrefMatch[1]);
        const valid = validatePublicHttpUrl(decoded);
        if (valid) return valid;
      } catch {
        // ignore
      }
    }
    // YouTube embed URL -> watch URL so metadata extractor fetches page info cleanly
    const ytMatch = src.match(/(?:youtube\.com|youtube-nocookie\.com)\/embed\/([a-zA-Z0-9_-]{11})/i);
    if (ytMatch?.[1]) {
      return `https://www.youtube.com/watch?v=${ytMatch[1]}`;
    }
    const valid = validatePublicHttpUrl(src);
    if (valid) return valid;
  }

  // 5. Fallback <a href="..."> inside blockquote embeds (e.g. Twitter/X)
  const hrefMatches = Array.from(input.matchAll(/<a[^>]+href=["']([^"']+)["']/gi));
  for (let i = hrefMatches.length - 1; i >= 0; i--) {
    const candidate = hrefMatches[i]?.[1];
    if (candidate) {
      const valid = validatePublicHttpUrl(candidate);
      if (valid) return valid;
    }
  }

  return undefined;
}

export function getDirectVideoThumbnailUrl(rawInput?: string | null): string | undefined {
  const input = (rawInput || "").trim();
  if (!input) return undefined;
  const ytMatch = input.match(
    /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtube-nocookie\.com\/embed\/|youtu\.be\/)([a-zA-Z0-9_-]{11})/i
  );
  if (ytMatch?.[1]) {
    return `https://i.ytimg.com/vi/${ytMatch[1]}/hqdefault.jpg`;
  }
  return undefined;
}

const KNOWN_DUMMY_STOCK_IMAGE_FRAGMENTS = [
  "photo-1588872657578-7efd1f1555ed",
  "photo-1607082348824-0a96f2a4b9da",
  "photo-1552519507-da3b142c6e3d",
  "photo-1568605117036-5fe5e7bab0b7",
  "photo-1506744038136-46273834b3fb",
  "photo-1501281668745-f7f57925c3b4",
  "photo-1496181133206-80ce9b88a853",
  "photo-1542838132-92c53300491e",
  "photo-1540555700478-4be289fbecef",
  "photo-1551632811-561732d1e306",
  "photo-1555041469-a586c61ea9bc",
];

/**
 * Returns true if the URL is empty, a placeholder/dummy image, or a hardcoded stock fallback
 * that should NOT be treated as a real user/source image.
 */
export function isDummyOrFallbackImageUrl(
  url?: string | null,
  portalFallbackUrl?: string | null
): boolean {
  if (!url || typeof url !== "string") return true;
  const trimmed = url.trim();
  if (!trimmed || trimmed === "#" || trimmed === "undefined" || trimmed === "null") {
    return true;
  }
  const lower = trimmed.toLowerCase();
  if (portalFallbackUrl && trimmed === portalFallbackUrl.trim()) {
    return true;
  }
  if (
    lower.endsWith("/favicon.png") ||
    lower.endsWith("/favicon.ico") ||
    lower.includes("via.placeholder.com") ||
    lower.includes("placeholder.com/") ||
    lower.includes("dummyimage.com")
  ) {
    return true;
  }
  return KNOWN_DUMMY_STOCK_IMAGE_FRAGMENTS.some((frag) => lower.includes(frag));
}

export function filterRealStoredImages(
  urls: Array<string | undefined | null>,
  portalFallbackUrl?: string | null
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const raw of urls) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    if (isDummyOrFallbackImageUrl(trimmed, portalFallbackUrl)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

function isNonEmbedAssetOrInternalHost(parsed: URL): boolean {
  const host = parsed.hostname.toLowerCase();
  const pathLower = parsed.pathname.toLowerCase();
  if (
    host.includes("portalko.net") ||
    host.includes("firebasestorage.googleapis.com") ||
    host.includes("storage.googleapis.com") ||
    host.includes("i.ytimg.com") ||
    host.includes("img.youtube.com") ||
    (host.includes("google.com") && pathLower.startsWith("/s2/favicons"))
  ) {
    return true;
  }
  if (
    /\.(?:jpe?g|png|webp|gif|svg|avif|ico|bmp|pdf|mp4|webm|mp3|wav|css|js|woff2?)$/i.test(
      pathLower
    )
  ) {
    return true;
  }
  return false;
}

export function extractFirstExternalUrlFromRichText(
  rawHtmlOrText?: string | null,
  options?: { includeSocialEmbeds?: boolean }
): string | undefined {
  if (!rawHtmlOrText || typeof rawHtmlOrText !== "string") return undefined;

  const candidates: string[] = [];
  const seen = new Set<string>();
  const addCandidate = (raw?: string) => {
    if (!raw) return;
    const cleaned = raw
      .replace(/&amp;/gi, "&")
      .replace(/[),.;!?]+$/, "")
      .trim();
    if (!cleaned || seen.has(cleaned)) return;
    seen.add(cleaned);
    candidates.push(cleaned);
  };

  // 1. <a href="..."> links inside HTML description/content
  for (const match of rawHtmlOrText.matchAll(/<a\b[^>]+href=["']([^"']+)["']/gi)) {
    addCandidate(match[1]);
  }

  // 2. Plain https:// or http:// URLs written in text or HTML
  const plainText = rawHtmlOrText
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ");
  for (const match of plainText.matchAll(/\bhttps?:\/\/[^\s<>"')]+/gi)) {
    addCandidate(match[0]);
  }

  for (const cand of candidates) {
    const normalized = normalizeExternalUrl(cand);
    try {
      const parsed = new URL(normalized);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") continue;
      if (isNonEmbedAssetOrInternalHost(parsed)) continue;
      if (!options?.includeSocialEmbeds && !isGenericExternalUrl(normalized)) {
        continue;
      }
      return parsed.toString();
    } catch {
      // ignore malformed URL
    }
  }

  return undefined;
}

export function resolvePostExternalUrlCandidate(
  data?: Record<string, any> | null,
  options?: { includeSocialEmbeds?: boolean; skipRichTextLinks?: boolean }
): string | undefined {
  if (!data) return undefined;
  const directCandidates = [data.externalUrl, data.dealLink, data.link, data.ticketUrl];
  for (const cand of directCandidates) {
    if (typeof cand === "string" && cand.trim() && cand.trim() !== "#") {
      const normalized = normalizeExternalUrl(cand.trim());
      try {
        const parsed = new URL(normalized);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") continue;
        if (!parsed.hostname.toLowerCase().includes("portalko.net")) {
          return parsed.toString();
        }
      } catch {
        // ignore invalid URL
      }
    }
  }
  if (typeof data.embedCode === "string" && data.embedCode.trim()) {
    if (isGenericExternalUrl(data.embedCode)) {
      return normalizeExternalUrl(data.embedCode);
    }
    if (options?.includeSocialEmbeds) {
      const fromEmbed = extractEmbedSourceUrl(data.embedCode);
      if (fromEmbed) return fromEmbed;
    }
  }
  if (!options?.skipRichTextLinks) {
    const textFields = [data.description, data.content, data.richContent];
    for (const field of textFields) {
      if (typeof field === "string" && field.trim()) {
        const found = extractFirstExternalUrlFromRichText(field, options);
        if (found) return found;
      }
    }
  }
  return undefined;
}

function isPrivateClientHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  return (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "::1"
  );
}

function cleanClientTitleSiteSuffix(rawTitle: string, siteName: string, domain: string): string {
  const title = (rawTitle || "").trim();
  if (!title) return "";
  const escapedSite = siteName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const escapedDomain = domain.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(
    `\\s*(?:::|[|\\-–—·•:])\\s*(?:www\\.)?(?:${escapedSite}|${escapedDomain})(?:\\s*::\\s*[^|]+)?$`,
    "i"
  );
  const stripped = title.replace(pattern, "").trim();
  return stripped.length >= 4 ? stripped : title;
}

function extractClientPriceFromText(text?: string): string | undefined {
  if (!text) return undefined;
  const afterMatch = text.match(/(\d{1,3}(?:[.\s]\d{3})+|\d+)(?:,(\d{1,2}))?\s*(€|EUR)\b/i);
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
  const beforeMatch = text.match(/(?:€|EUR)\s*(\d{1,3}(?:[.\s]\d{3})+|\d+)(?:,(\d{1,2}))?/i);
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

async function fetchViaClientMicrolinkFallback(parsed: URL): Promise<ExternalEmbedMetadata | null> {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 9000) : null;
  try {
    const endpoint = `https://api.microlink.io/?url=${encodeURIComponent(parsed.toString())}&palette=false&audio=false&video=false&iframe=false`;
    const res = await fetch(endpoint, {
      method: "GET",
      signal: controller?.signal,
      headers: { Accept: "application/json" },
    });
    const payload = await res.json().catch(() => null);
    if (!res.ok || payload?.status !== "success" || !payload?.data) {
      return null;
    }
    const d = payload.data;
    const rawTitle = String(d.title || "").trim();
    const rawDesc = String(d.description || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 1200);
    const challengeCheck = `${rawTitle} ${rawDesc}`;
    if (
      /just a moment\.\.\./i.test(challengeCheck) ||
      /attention required!\s*\|\s*cloudflare/i.test(challengeCheck) ||
      /radware bot manager/i.test(challengeCheck) ||
      /bot manager captcha/i.test(challengeCheck) ||
      /shieldsquare/i.test(challengeCheck) ||
      /datadome/i.test(challengeCheck) ||
      /pardon our interruption/i.test(challengeCheck) ||
      /access denied/i.test(challengeCheck) ||
      /sorry,\s*you have been blocked/i.test(challengeCheck) ||
      /checking your browser before accessing/i.test(challengeCheck) ||
      /please verify you are a human/i.test(challengeCheck)
    ) {
      return null;
    }

    const resolvedUrl = (() => {
      try {
        return d.url ? new URL(String(d.url), parsed.toString()).toString() : parsed.toString();
      } catch {
        return parsed.toString();
      }
    })();

    const canonicalDomain = extractDomainFromUrl(resolvedUrl) || extractDomainFromUrl(parsed.toString());
    const siteName = (String(d.publisher || "").trim() || canonicalDomain).trim();
    let title = cleanClientTitleSiteSuffix(rawTitle, siteName, canonicalDomain);
    title = title.replace(/\s*::\s*Avtonet\s*::\s*www\.Avto\.net$/i, "").trim() || title || canonicalDomain;

    const images: string[] = [];
    if (typeof d.image?.url === "string" && /^https?:\/\//i.test(d.image.url)) {
      images.push(d.image.url);
    }

    const faviconUrl =
      typeof d.logo?.url === "string" && /^https?:\/\//i.test(d.logo.url)
        ? d.logo.url
        : `https://www.google.com/s2/favicons?domain=${encodeURIComponent(canonicalDomain)}&sz=64`;

    return {
      url: resolvedUrl,
      originalUrl: parsed.toString(),
      domain: canonicalDomain,
      siteName,
      faviconUrl,
      title,
      description: rawDesc,
      imageUrl: images[0],
      images,
      price: extractClientPriceFromText(`${rawTitle} ${rawDesc}`),
      author: typeof d.author === "string" && d.author.trim() ? d.author.trim() : undefined,
      publishedTime: typeof d.date === "string" && d.date.trim() ? d.date : undefined,
      fetchedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const CLIENT_KNOWN_PORTAL_BRANDS: Record<string, string> = {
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

const CLIENT_BOILERPLATE_SEGMENTS = new Set([
  "oglas", "oglasi", "ad", "ads", "item", "items", "izdelek", "izdelki",
  "product", "products", "detail", "details", "podrobnosti", "view", "show",
  "listing", "category", "kategorija", "search", "iskanje", "prodaja",
  "oddaja", "nakup", "ponudba", "akcija", "akcije", "ostalo", "razno",
  "html", "php", "aspx", "index",
]);

const CLIENT_LOWERCASE_SL_WORDS = new Set([
  "in", "v", "na", "z", "s", "za", "po", "pri", "od", "do", "iz", "ob", "ali", "ter", "pa", "ki", "je",
]);

function isClientAdIdSegment(rawSegment: string): boolean {
  const seg = rawSegment.trim();
  if (!seg) return true;
  if (/^\d+$/.test(seg)) return true;
  if (/^\d+\.[a-z0-9]{3,12}$/i.test(seg)) return true;
  if (/^(?:oglas|ad|id)[-_]?\d+$/i.test(seg)) return true;
  if (!seg.includes("-") && !seg.includes("_") && /^[a-z0-9]{5,16}$/i.test(seg) && /\d/.test(seg) && /[a-z]/i.test(seg) && seg === seg.toUpperCase()) {
    return true;
  }
  return false;
}

function buildClientProtectedUrlFallbackMetadata(parsed: URL, reason?: string): ExternalEmbedMetadata {
  const canonicalDomain = parsed.hostname.replace(/^www\./i, "").toLowerCase();
  const siteName = CLIENT_KNOWN_PORTAL_BRANDS[canonicalDomain] || canonicalDomain;
  const rawSegments = parsed.pathname
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean);

  const nonIdSegments = rawSegments.filter((seg) => !isClientAdIdSegment(seg));
  const meaningfulSegments = nonIdSegments.filter(
    (seg) => !CLIENT_BOILERPLATE_SEGMENTS.has(seg.toLowerCase().replace(/\.(html?|php|aspx?|jsp)$/i, ""))
  );

  const readableParts = meaningfulSegments
    .map((seg) => {
      try {
        const cleaned = decodeURIComponent(seg)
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
            if (idx > 0 && CLIENT_LOWERCASE_SL_WORDS.has(lower)) return lower;
            return w.length > 0 ? w.charAt(0).toUpperCase() + w.slice(1) : "";
          })
          .join(" ");
      } catch {
        return "";
      }
    })
    .filter((s) => s.length >= 2);

  const title = readableParts.length > 0 ? readableParts[readableParts.length - 1] : `Oglas na ${siteName}`;

  const tagSet = new Set<string>();
  for (const part of [...readableParts].reverse()) {
    for (const token of part.split(/\s+/)) {
      const cleanToken = token.toLowerCase().replace(/[^a-zčšž0-9]/gi, "");
      if (
        cleanToken.length >= 3 &&
        cleanToken.length <= 24 &&
        !/^\d+$/.test(cleanToken) &&
        !CLIENT_LOWERCASE_SL_WORDS.has(cleanToken) &&
        !CLIENT_BOILERPLATE_SEGMENTS.has(cleanToken) &&
        tagSet.size < 6
      ) {
        tagSet.add(cleanToken);
      }
    }
  }

  return {
    url: parsed.toString(),
    originalUrl: parsed.toString(),
    domain: canonicalDomain,
    siteName,
    faviconUrl: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(canonicalDomain)}&sz=64`,
    title,
    description: "",
    images: [],
    tags: tagSet.size > 0 ? Array.from(tagSet) : undefined,
    fetchedAt: new Date().toISOString(),
    partial: true,
    fallbackReason: "unreachable",
    warning:
      reason ||
      `Strežnik ${canonicalDomain} ne odgovarja na samodejne poizvedbe (zaščita ali geografska blokada), zato fotografije in celotnega opisa ni bilo mogoče prebrati. Naslov in povezava sta pripravljena iz URL-ja – pred objavo dopolnite opis, ceno in fotografijo.`,
  };
}

export async function fetchExternalEmbedUrl(rawUrl: string): Promise<ExternalEmbedMetadata> {
  const normalized = normalizeExternalUrl(rawUrl);
  if (!normalized) {
    throw new Error("Vnesite spletno povezavo (URL) objave, oglasa ali akcije.");
  }

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error("Vnesena spletna povezava ni veljavna.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Podprti sta samo povezavi http:// in https://.");
  }

  if (isPrivateClientHostname(parsed.hostname)) {
    throw new Error("Notranji ali lokalni naslovi niso dovoljeni.");
  }

  let backendError: string | null = null;

  try {
    const response = await fetch("/api/embed/fetch-url", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ url: parsed.toString() }),
    });

    const payload = await response.json().catch(() => null);
    if (response.ok && payload?.ok && payload?.meta) {
      return payload.meta as ExternalEmbedMetadata;
    }

    backendError = typeof payload?.error === "string" && payload.error.trim() ? payload.error.trim() : null;

    if (
      backendError &&
      /notranji|zasebni|veljaven|podprti sta samo|manjka parameter|vnesite spletni naslov|ne kaže na spletno stran|domene ni bilo|domene spletne strani/i.test(
        backendError
      )
    ) {
      throw new Error(backendError);
    }
  } catch (err: any) {
    if (
      err?.message &&
      /notranji|zasebni|veljaven|podprti sta samo|manjka parameter|vnesite spletni naslov|ne kaže na spletno stran|domene ni bilo|domene spletne strani/i.test(
        err.message
      )
    ) {
      throw err;
    }
  }

  const fallbackMeta = await fetchViaClientMicrolinkFallback(parsed);
  if (fallbackMeta) {
    return fallbackMeta;
  }

  if (!backendError || /cloudflare|blokira|zaščit|časovna omejitev/i.test(backendError)) {
    return buildClientProtectedUrlFallbackMetadata(parsed, backendError || undefined);
  }

  throw new Error(
    backendError || "Vsebine s te spletne strani žal ni bilo mogoče samodejno prebrati."
  );
}

const CLIENT_EMBED_CACHE = new Map<string, ExternalEmbedMetadata>();
const CLIENT_FAILED_CACHE = new Map<string, number>();
const INFLIGHT_EMBED_REQUESTS = new Map<string, Promise<ExternalEmbedMetadata | null>>();
const SESSION_STORAGE_PREFIX = "portalko_ext_embed_v1_";
const FAILED_BACKOFF_MS = 45 * 1000;

export function getCachedExternalEmbed(rawUrl?: string): ExternalEmbedMetadata | null {
  if (!rawUrl) return null;
  const normalized = normalizeExternalUrl(rawUrl);
  if (!normalized) return null;
  const mem = CLIENT_EMBED_CACHE.get(normalized);
  if (mem) return mem;

  if (typeof sessionStorage !== "undefined") {
    try {
      const raw = sessionStorage.getItem(`${SESSION_STORAGE_PREFIX}${normalized}`);
      if (raw) {
        const parsed = JSON.parse(raw) as ExternalEmbedMetadata;
        if (parsed && parsed.url) {
          CLIENT_EMBED_CACHE.set(normalized, parsed);
          return parsed;
        }
      }
    } catch {
      // ignore storage errors
    }
  }
  return null;
}

export async function fetchExternalEmbedUrlCached(rawUrl: string): Promise<ExternalEmbedMetadata | null> {
  const normalized = normalizeExternalUrl(rawUrl);
  if (!normalized) return null;

  const existing = getCachedExternalEmbed(normalized);
  if (existing) return existing;

  const failedAt = CLIENT_FAILED_CACHE.get(normalized);
  if (failedAt && Date.now() - failedAt < FAILED_BACKOFF_MS) {
    return null;
  }

  const inflight = INFLIGHT_EMBED_REQUESTS.get(normalized);
  if (inflight) return inflight;

  const promise = (async () => {
    try {
      const meta = await fetchExternalEmbedUrl(normalized);
      CLIENT_EMBED_CACHE.set(normalized, meta);
      if (typeof sessionStorage !== "undefined") {
        try {
          sessionStorage.setItem(`${SESSION_STORAGE_PREFIX}${normalized}`, JSON.stringify(meta));
        } catch {
          // ignore quota errors
        }
      }
      return meta;
    } catch {
      CLIENT_FAILED_CACHE.set(normalized, Date.now());
      return null;
    } finally {
      INFLIGHT_EMBED_REQUESTS.delete(normalized);
    }
  })();

  INFLIGHT_EMBED_REQUESTS.set(normalized, promise);
  return promise;
}

export interface ResolvedExternalEmbedState {
  data: ExternalEmbedMetadata | null;
  isLoading: boolean;
}

export function useResolvedExternalEmbedState(
  candidateUrl?: string,
  skipFetch = false
): ResolvedExternalEmbedState {
  const normalized = candidateUrl ? normalizeExternalUrl(candidateUrl) : "";
  const [state, setState] = useState<ResolvedExternalEmbedState>(() => {
    if (!normalized || skipFetch) {
      return { data: null, isLoading: false };
    }
    const cached = getCachedExternalEmbed(normalized);
    if (cached) {
      return { data: cached, isLoading: false };
    }
    const failedAt = CLIENT_FAILED_CACHE.get(normalized);
    if (failedAt && Date.now() - failedAt < FAILED_BACKOFF_MS) {
      return { data: null, isLoading: false };
    }
    return { data: null, isLoading: true };
  });

  useEffect(() => {
    if (!normalized || skipFetch) {
      setState({ data: null, isLoading: false });
      return;
    }
    const cached = getCachedExternalEmbed(normalized);
    if (cached) {
      setState({ data: cached, isLoading: false });
      return;
    }
    const failedAt = CLIENT_FAILED_CACHE.get(normalized);
    if (failedAt && Date.now() - failedAt < FAILED_BACKOFF_MS) {
      setState({ data: null, isLoading: false });
      return;
    }

    let cancelled = false;
    setState((prev) => (prev.data ? prev : { data: null, isLoading: true }));

    fetchExternalEmbedUrlCached(normalized).then((meta) => {
      if (!cancelled) {
        setState({ data: meta, isLoading: false });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [normalized, skipFetch]);

  return state;
}

export function useResolvedExternalEmbed(
  candidateUrl?: string,
  skipFetch = false
): ExternalEmbedMetadata | null {
  return useResolvedExternalEmbedState(candidateUrl, skipFetch).data;
}

