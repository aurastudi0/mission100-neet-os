import crypto from "crypto";

export interface ProofQrPayload {
  dateISO: string;
  caption: string;
  category: "Gym" | "Run" | "Walking" | "Study";
  exp: number;
}

function getSigningSecret(): string {
  return (
    process.env.AUTH_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.OWNER_PASSWORD ||
    "mission100-qr-fallback-secret"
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

export function createProofQrToken(params: {
  dateISO: string;
  caption: string;
  category?: "Gym" | "Run" | "Walking" | "Study";
  ttlMs?: number;
}): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + (params.ttlMs ?? 45 * 60 * 1000);
  const payload: ProofQrPayload = {
    dateISO: params.dateISO,
    caption: params.caption.trim().slice(0, 140),
    category: params.category ?? "Study",
    exp: expiresAt,
  };
  const encoded = toBase64Url(JSON.stringify(payload));
  const sig = toBase64Url(
    crypto.createHmac("sha256", getSigningSecret()).update(encoded).digest()
  );
  return { token: `${encoded}.${sig}`, expiresAt };
}

export function verifyProofQrToken(token: string): ProofQrPayload | null {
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
    const parsed = JSON.parse(fromBase64Url(encoded).toString("utf8")) as Partial<ProofQrPayload>;
    if (!parsed.dateISO || typeof parsed.exp !== "number" || Date.now() > parsed.exp) {
      return null;
    }
    const category =
      parsed.category === "Gym" ||
      parsed.category === "Run" ||
      parsed.category === "Walking" ||
      parsed.category === "Study"
        ? parsed.category
        : "Study";
    return {
      dateISO: String(parsed.dateISO),
      caption: String(parsed.caption || "Study Proof").slice(0, 140),
      category,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}
