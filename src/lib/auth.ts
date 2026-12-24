export const SESSION_COOKIE_NAME = "m100_owner_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

function getSigningSecret(): string {
  return (
    process.env.MISSION100_AUTH_SECRET ||
    `${process.env.SUPABASE_SERVICE_ROLE_KEY || "m100-local"}-${process.env.MISSION100_OWNER_PASSWORD || "mission100@2027"}`
  );
}

export function getExpectedCredentials(): { username: string; password: string } {
  return {
    username: (process.env.MISSION100_OWNER_USERNAME || "owner").trim(),
    password: (process.env.MISSION100_OWNER_PASSWORD || "mission100@2027").trim(),
  };
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i++) {
    const ca = i < a.length ? a.charCodeAt(i) : 0;
    const cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

async function hmacSha256Hex(payload: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  return bytesToHex(new Uint8Array(sig));
}

export async function createSessionToken(): Promise<string> {
  const expiresAt = Date.now() + SESSION_MAX_AGE_SECONDS * 1000;
  const payload = `mission100-owner.${expiresAt}`;
  const sig = await hmacSha256Hex(payload, getSigningSecret());
  return `${payload}.${sig}`;
}

export async function verifySessionToken(token: string | undefined | null): Promise<boolean> {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;

  const [subject, expStr, providedSig] = parts;
  if (subject !== "mission100-owner") return false;

  const expiresAt = Number(expStr);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return false;

  const payload = `${subject}.${expStr}`;
  const expectedSig = await hmacSha256Hex(payload, getSigningSecret());
  return timingSafeEqualStr(providedSig, expectedSig);
}
