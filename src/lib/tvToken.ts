import crypto from "crypto";

export interface TvPairTokenPayload {
  scope: "tv_remote";
  exp: number;
}

function getSigningSecret(): string {
  return (
    process.env.AUTH_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.OWNER_PASSWORD ||
    "mission100-tv-fallback-secret"
  );
}

function toBase64Url(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(str: string): Buffer {
  const pad = str.length % 4 === 0 ? "" : "=".repeat(4 - (str.length % 4));
  const b64 = str.replace(/-/g, "+").replace(/_/g, "/") + pad;
  return Buffer.from(b64, "base64");
}

export function createTvPairToken(ttlMs = 12 * 60 * 60 * 1000): {
  token: string;
  expiresAt: number;
} {
  const expiresAt = Date.now() + ttlMs;
  const payload: TvPairTokenPayload = {
    scope: "tv_remote",
    exp: expiresAt,
  };
  const encoded = toBase64Url(JSON.stringify(payload));
  const sig = toBase64Url(
    crypto.createHmac("sha256", getSigningSecret()).update(encoded).digest()
  );
  return { token: `${encoded}.${sig}`, expiresAt };
}

export function verifyTvPairToken(token?: string | null): TvPairTokenPayload | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.trim().split(".");
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = toBase64Url(
    crypto.createHmac("sha256", getSigningSecret()).update(encoded).digest()
  );

  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(fromBase64Url(encoded).toString("utf8")) as Partial<TvPairTokenPayload>;
    if (parsed.scope !== "tv_remote" || typeof parsed.exp !== "number" || Date.now() > parsed.exp) {
      return null;
    }
    return { scope: "tv_remote", exp: parsed.exp };
  } catch {
    return null;
  }
}
