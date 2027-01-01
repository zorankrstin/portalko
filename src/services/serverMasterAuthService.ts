import fs from "fs";
import path from "path";
import crypto from "crypto";

const DATA_DIR = path.resolve(process.cwd(), "data");
const MASTER_AUTH_FILE = path.resolve(DATA_DIR, "superadmin-master-auth.json");
const MIN_MASTER_PASSWORD_LENGTH = 10;
const MAX_MASTER_PASSWORD_LENGTH = 256;
const SCRYPT_KEY_LENGTH = 64;

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_FAILURES = 5;

interface StoredMasterAuthRecord {
  algorithm: "scrypt";
  saltHex: string;
  hashHex: string;
  updatedAt: string;
  updatedBy: string;
}

interface RateLimitEntry {
  failures: number;
  windowStart: number;
}

const failureMap = new Map<string, RateLimitEntry>();

function isPathConfined(filePath: string): boolean {
  const resolved = path.resolve(filePath);
  return resolved.startsWith(DATA_DIR + path.sep);
}

function getEnvMasterPassword(): string | null {
  const raw = process.env.SUPERADMIN_MASTER_PASSWORD;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

function readStoredRecord(): StoredMasterAuthRecord | null {
  if (!isPathConfined(MASTER_AUTH_FILE)) return null;
  try {
    if (!fs.existsSync(MASTER_AUTH_FILE)) return null;
    const raw = fs.readFileSync(MASTER_AUTH_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      parsed.algorithm === "scrypt" &&
      typeof parsed.saltHex === "string" &&
      typeof parsed.hashHex === "string" &&
      /^[0-9a-f]+$/i.test(parsed.saltHex) &&
      /^[0-9a-f]+$/i.test(parsed.hashHex) &&
      parsed.saltHex.length >= 32 &&
      parsed.hashHex.length === SCRYPT_KEY_LENGTH * 2
    ) {
      return {
        algorithm: "scrypt",
        saltHex: parsed.saltHex,
        hashHex: parsed.hashHex,
        updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : "",
        updatedBy: typeof parsed.updatedBy === "string" ? parsed.updatedBy : "",
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeStoredRecord(record: StoredMasterAuthRecord): void {
  if (!isPathConfined(MASTER_AUTH_FILE)) {
    throw new Error("Neveljavna pot za shranjevanje nastavitev.");
  }
  ensureDataDir();
  const tempPath = path.resolve(DATA_DIR, `superadmin-master-auth.${crypto.randomBytes(6).toString("hex")}.tmp`);
  if (!isPathConfined(tempPath)) {
    throw new Error("Neveljavna začasna pot.");
  }
  fs.writeFileSync(tempPath, JSON.stringify(record, null, 2), { encoding: "utf8", mode: 0o600 });
  fs.renameSync(tempPath, MASTER_AUTH_FILE);
  try {
    fs.chmodSync(MASTER_AUTH_FILE, 0o600);
  } catch {
    // Ignore chmod failures on filesystems that do not support POSIX bits
  }
}

function hashPasswordWithSalt(password: string, saltHex?: string): { saltHex: string; hashHex: string } {
  const salt = saltHex ? Buffer.from(saltHex, "hex") : crypto.randomBytes(16);
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEY_LENGTH);
  return {
    saltHex: salt.toString("hex"),
    hashHex: derived.toString("hex"),
  };
}

function timingSafeEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a, "utf8").digest();
  const hashB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function timingSafeEqualHex(aHex: string, bHex: string): boolean {
  if (aHex.length !== bHex.length) return false;
  const bufA = Buffer.from(aHex, "hex");
  const bufB = Buffer.from(bHex, "hex");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function validateNewMasterPassword(raw: unknown): { ok: true; value: string; error?: undefined } | { ok: false; value?: undefined; error: string } {
  if (typeof raw !== "string") {
    return { ok: false, error: "Prosimo, vnesite veljavno glavno geslo." };
  }
  const trimmed = raw.trim();
  if (trimmed.length < MIN_MASTER_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `Glavno geslo mora vsebovati vsaj ${MIN_MASTER_PASSWORD_LENGTH} znakov.`,
    };
  }
  if (trimmed.length > MAX_MASTER_PASSWORD_LENGTH) {
    return { ok: false, error: "Glavno geslo je predolgo." };
  }
  const lower = trimmed.toLowerCase();
  if (lower === "admin123" || lower === "geslo123" || lower === "password123") {
    return { ok: false, error: "Prosimo, izberite močnejše in unikatno glavno geslo." };
  }
  return { ok: true, value: trimmed };
}

export interface MasterPasswordStatus {
  configured: boolean;
  source: "env" | "setup" | "none";
  updatedAt?: string;
  minLength: number;
}

export function getMasterPasswordStatus(): MasterPasswordStatus {
  if (getEnvMasterPassword()) {
    return { configured: true, source: "env", minLength: MIN_MASTER_PASSWORD_LENGTH };
  }
  const stored = readStoredRecord();
  if (stored) {
    return {
      configured: true,
      source: "setup",
      updatedAt: stored.updatedAt || undefined,
      minLength: MIN_MASTER_PASSWORD_LENGTH,
    };
  }
  return { configured: false, source: "none", minLength: MIN_MASTER_PASSWORD_LENGTH };
}

export function verifyMasterPassword(candidate: unknown): { ok: boolean; source: "env" | "setup" | "none" } {
  if (typeof candidate !== "string") {
    return { ok: false, source: getMasterPasswordStatus().source };
  }
  const trimmed = candidate.trim();
  if (!trimmed || trimmed.length > MAX_MASTER_PASSWORD_LENGTH) {
    return { ok: false, source: getMasterPasswordStatus().source };
  }

  const envSecret = getEnvMasterPassword();
  if (envSecret) {
    const matched = timingSafeEqualStrings(trimmed, envSecret);
    return { ok: matched, source: "env" };
  }

  const stored = readStoredRecord();
  if (!stored) {
    return { ok: false, source: "none" };
  }

  const derived = hashPasswordWithSalt(trimmed, stored.saltHex);
  const matched = timingSafeEqualHex(derived.hashHex, stored.hashHex);
  return { ok: matched, source: "setup" };
}

export function setupMasterPassword(
  newPassword: unknown,
  updatedByEmail: string
): { success: boolean; error?: string; status?: number } {
  const status = getMasterPasswordStatus();
  if (status.source === "env") {
    return {
      success: false,
      status: 409,
      error: "Glavno geslo je že nastavljeno prek strežniške spremenljivke SUPERADMIN_MASTER_PASSWORD.",
    };
  }
  if (status.source === "setup") {
    return {
      success: false,
      status: 409,
      error: "Glavno geslo je že nastavljeno. Za spremembo uporabite možnost za posodobitev gesla.",
    };
  }

  const validated = validateNewMasterPassword(newPassword);
  if (validated.ok === false) {
    return { success: false, status: 400, error: validated.error };
  }

  const { saltHex, hashHex } = hashPasswordWithSalt(validated.value);
  writeStoredRecord({
    algorithm: "scrypt",
    saltHex,
    hashHex,
    updatedAt: new Date().toISOString(),
    updatedBy: (updatedByEmail || "").toLowerCase().trim(),
  });
  return { success: true };
}

export function changeMasterPassword(
  newPassword: unknown,
  updatedByEmail: string
): { success: boolean; error?: string; status?: number } {
  if (getEnvMasterPassword()) {
    return {
      success: false,
      status: 409,
      error: "Glavno geslo nadzoruje okoljska spremenljivka SUPERADMIN_MASTER_PASSWORD. Spremenite ga v nastavitvah strežnika.",
    };
  }

  const validated = validateNewMasterPassword(newPassword);
  if (validated.ok === false) {
    return { success: false, status: 400, error: validated.error };
  }

  const { saltHex, hashHex } = hashPasswordWithSalt(validated.value);
  writeStoredRecord({
    algorithm: "scrypt",
    saltHex,
    hashHex,
    updatedAt: new Date().toISOString(),
    updatedBy: (updatedByEmail || "").toLowerCase().trim(),
  });
  return { success: true };
}

function pruneExpiredRateLimits(now: number): void {
  if (failureMap.size < 200) return;
  for (const [k, v] of failureMap.entries()) {
    if (now - v.windowStart > RATE_LIMIT_WINDOW_MS) {
      failureMap.delete(k);
    }
  }
}

export function checkVerifyRateLimit(keys: string[]): { allowed: boolean; retryAfterSeconds?: number } {
  const now = Date.now();
  pruneExpiredRateLimits(now);

  let maxRetryMs = 0;
  for (const key of keys) {
    if (!key) continue;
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

export function recordVerifyFailure(keys: string[]): void {
  const now = Date.now();
  for (const key of keys) {
    if (!key) continue;
    const entry = failureMap.get(key);
    if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
      failureMap.set(key, { failures: 1, windowStart: now });
    } else {
      entry.failures += 1;
    }
  }
}

export function clearVerifyFailures(keys: string[]): void {
  for (const key of keys) {
    if (key) failureMap.delete(key);
  }
}
