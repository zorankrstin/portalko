import crypto from "crypto";
import type { Handler, HandlerEvent } from "@netlify/functions";
import firebaseFileConfig from "../../firebase-applet-config.json";

const SUPERADMIN_EMAIL = "zoran.krstin@gmail.com";
const MIN_MASTER_PASSWORD_LENGTH = 10;
const MAX_MASTER_PASSWORD_LENGTH = 256;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_FAILURES = 5;

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

interface RateLimitEntry {
  failures: number;
  windowStart: number;
}

const failureMap = new Map<string, RateLimitEntry>();

function jsonResponse(statusCode: number, body: Record<string, any>) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
    body: JSON.stringify(body),
  };
}

function getFirebaseConfig(): { apiKey: string; projectId: string; databaseId: string } {
  const fileCfg = (firebaseFileConfig || {}) as Record<string, any>;
  return {
    apiKey: String(process.env.FIREBASE_API_KEY || process.env.VITE_FIREBASE_API_KEY || fileCfg.apiKey || "").trim(),
    projectId: String(process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || fileCfg.projectId || "").trim(),
    databaseId: String(process.env.FIREBASE_DATABASE_ID || process.env.VITE_FIREBASE_DATABASE_ID || fileCfg.firestoreDatabaseId || "(default)").trim(),
  };
}

function getEnvMasterPassword(): string | null {
  const raw = process.env.SUPERADMIN_MASTER_PASSWORD;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function timingSafeEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a, "utf8").digest();
  const hashB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function getAuthHeader(event: HandlerEvent): string | undefined {
  return event.headers.authorization || event.headers.Authorization;
}

function getClientIp(event: HandlerEvent): string {
  const raw =
    event.headers["x-nf-client-connection-ip"] ||
    event.headers["x-forwarded-for"] ||
    event.headers["X-Forwarded-For"] ||
    "unknown";
  return String(raw).split(",")[0].trim() || "unknown";
}

function checkRateLimit(keys: string[]): { allowed: boolean; retryAfterSeconds?: number } {
  const now = Date.now();
  let maxRetryMs = 0;
  for (const key of keys) {
    const entry = failureMap.get(key);
    if (!entry) continue;
    const elapsed = now - entry.windowStart;
    if (elapsed > RATE_LIMIT_WINDOW_MS) {
      failureMap.delete(key);
      continue;
    }
    if (entry.failures >= RATE_LIMIT_MAX_FAILURES) {
      const remaining = RATE_LIMIT_WINDOW_MS - elapsed;
      if (remaining > maxRetryMs) maxRetryMs = remaining;
    }
  }
  if (maxRetryMs > 0) {
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(maxRetryMs / 1000)) };
  }
  return { allowed: true };
}

function recordFailure(keys: string[]): void {
  const now = Date.now();
  for (const key of keys) {
    const entry = failureMap.get(key);
    if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
      failureMap.set(key, { failures: 1, windowStart: now });
    } else {
      entry.failures += 1;
    }
  }
}

function clearFailures(keys: string[]): void {
  for (const key of keys) {
    failureMap.delete(key);
  }
}

async function verifyFirebaseBearerToken(authHeader?: string): Promise<VerifiedFirebaseUser | null> {
  if (!authHeader || typeof authHeader !== "string") return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const idToken = match[1].trim();
  if (!idToken || idToken.length > 8192) return null;

  const { apiKey } = getFirebaseConfig();
  if (!apiKey) return null;

  try {
    const response = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!response.ok) return null;
    const data: any = await response.json();
    const user = data?.users?.[0];
    if (!user?.localId) return null;
    return {
      uid: String(user.localId),
      email: String(user.email || "").toLowerCase().trim(),
      emailVerified: Boolean(user.emailVerified),
    };
  } catch {
    return null;
  }
}

async function queryFirestoreUserByEmail(email: string): Promise<Array<{ role?: string; status?: string }>> {
  const { projectId, databaseId } = getFirebaseConfig();
  if (!projectId || !email) return [];

  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents:runQuery`;
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: "users" }],
          where: {
            fieldFilter: {
              field: { fieldPath: "email" },
              op: "EQUAL",
              value: { stringValue: email.toLowerCase().trim() },
            },
          },
          limit: 5,
        },
      }),
    });
    if (!resp.ok) return [];
    const rows: any = await resp.json();
    if (!Array.isArray(rows)) return [];
    return rows
      .filter((r) => r?.document?.fields)
      .map((r) => ({
        role: r.document.fields.role?.stringValue,
        status: r.document.fields.status?.stringValue,
      }));
  } catch {
    return [];
  }
}

async function isVerifiedSuperAdmin(fbUser: VerifiedFirebaseUser): Promise<boolean> {
  if (fbUser.email === SUPERADMIN_EMAIL) return true;
  const { projectId, databaseId } = getFirebaseConfig();
  if (projectId && fbUser.uid) {
    try {
      const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/users/${encodeURIComponent(fbUser.uid)}`;
      const docResp = await fetch(docUrl, { signal: AbortSignal.timeout(4000) });
      if (docResp.ok) {
        const docJson: any = await docResp.json();
        if (docJson?.fields?.role?.stringValue === "superadmin") {
          return true;
        }
      }
    } catch {
      // Fall through to email query
    }
  }
  const matches = await queryFirestoreUserByEmail(fbUser.email);
  return matches.some((m) => m.role === "superadmin");
}

function parseJsonBody(event: HandlerEvent): Record<string, any> {
  if (!event.body) return {};
  try {
    return JSON.parse(event.body) || {};
  } catch {
    return {};
  }
}

export const handler: Handler = async (event: HandlerEvent) => {
  if (event.httpMethod === "OPTIONS") {
    return {
      statusCode: 204,
      headers: { "Cache-Control": "no-store" },
      body: "",
    };
  }

  let normalizedPath = String(event.path || "").toLowerCase().replace(/\/+$/, "");
  if (!normalizedPath.endsWith("/status") && !normalizedPath.endsWith("/setup") && !normalizedPath.endsWith("/change") && !normalizedPath.endsWith("/verify")) {
    try {
      if (event.rawUrl) {
        normalizedPath = new URL(event.rawUrl).pathname.toLowerCase().replace(/\/+$/, "");
      }
    } catch {
      // keep event.path
    }
  }

  // GET /api/auth/master-password/status
  if (normalizedPath.endsWith("/status") && event.httpMethod === "GET") {
    const fbUser = await verifyFirebaseBearerToken(getAuthHeader(event));
    if (!fbUser) {
      return jsonResponse(401, { error: "Prijava je obvezna." });
    }
    const isSuper = await isVerifiedSuperAdmin(fbUser);
    if (!isSuper) {
      return jsonResponse(403, { error: "Dostop je dovoljen samo superadminu." });
    }
    const envSecret = getEnvMasterPassword();
    if (envSecret) {
      return jsonResponse(200, {
        configured: true,
        source: "env",
        minLength: MIN_MASTER_PASSWORD_LENGTH,
      });
    }
    return jsonResponse(200, {
      configured: false,
      source: "env_required",
      minLength: MIN_MASTER_PASSWORD_LENGTH,
    });
  }

  // POST /api/auth/master-password/setup or /change
  if ((normalizedPath.endsWith("/setup") || normalizedPath.endsWith("/change")) && event.httpMethod === "POST") {
    const fbUser = await verifyFirebaseBearerToken(getAuthHeader(event));
    if (!fbUser) {
      return jsonResponse(401, {
        error: "Za upravljanje glavnega gesla se prijavite s svojim Google/Firebase računom superadmina.",
      });
    }
    const isSuper = await isVerifiedSuperAdmin(fbUser);
    if (!isSuper) {
      return jsonResponse(403, { error: "Dostop je dovoljen samo superadminu." });
    }
    return jsonResponse(400, {
      error:
        "V produkcijskem gostovanju na Netlify nastavite ali spremenite okoljsko spremenljivko SUPERADMIN_MASTER_PASSWORD v Netlify → Site configuration → Environment variables in nato ponovno objavite stran.",
    });
  }

  // POST /api/auth/master-password/verify
  if (normalizedPath.endsWith("/verify") && event.httpMethod === "POST") {
    const body = parseJsonBody(event);
    const targetEmail = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const candidatePassword = typeof body?.password === "string" ? body.password : "";

    if (!targetEmail || targetEmail.length > 254 || !targetEmail.includes("@")) {
      return jsonResponse(400, { ok: false, error: "Prosimo, vnesite veljaven e-poštni naslov." });
    }
    if (!candidatePassword || candidatePassword.length > MAX_MASTER_PASSWORD_LENGTH) {
      return jsonResponse(400, { ok: false, error: "Prosimo, vnesite geslo." });
    }

    const clientIp = getClientIp(event);
    const rateKeys = [`master_verify_ip:${clientIp}`, `master_verify_email:${targetEmail}`];
    const rateCheck = checkRateLimit(rateKeys);
    if (!rateCheck.allowed) {
      return jsonResponse(429, {
        ok: false,
        error: "Preveč neuspešnih poskusov prijave. Poskusite znova čez nekaj minut.",
        retryAfterSeconds: rateCheck.retryAfterSeconds,
      });
    }

    const envSecret = getEnvMasterPassword();
    if (!envSecret) {
      return jsonResponse(401, { ok: false, error: "Napačno geslo. Prosimo, preverite vnos." });
    }

    const matched = timingSafeEqualStrings(candidatePassword.trim(), envSecret);
    if (!matched) {
      recordFailure(rateKeys);
      return jsonResponse(401, { ok: false, error: "Napačno geslo. Prosimo, preverite vnos." });
    }

    clearFailures(rateKeys);

    const matches = await queryFirestoreUserByEmail(targetEmail);
    if (matches.some((m) => m.status === "banned")) {
      return jsonResponse(403, {
        ok: false,
        banned: true,
        error: "Ta račun je začasno onemogočen (blokiran).",
      });
    }

    return jsonResponse(200, { ok: true });
  }

  return jsonResponse(404, { ok: false, error: "API endpoint ni bil najden." });
};
