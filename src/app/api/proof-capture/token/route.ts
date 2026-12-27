import { NextResponse } from "next/server";
import { createProofQrToken } from "@/lib/proofQrToken";
import { getDateLockReasonIST } from "@/lib/dateLock";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      dateISO?: string;
      caption?: string;
      category?: "Gym" | "Run" | "Walking" | "Study";
    };

    const dateISO = String(body?.dateISO || "").trim();
    const caption = String(body?.caption || "Completed Study Target").trim().slice(0, 140);
    const category =
      body?.category === "Gym" ||
      body?.category === "Run" ||
      body?.category === "Walking" ||
      body?.category === "Study"
        ? body.category
        : "Study";

    if (!dateISO) {
      return NextResponse.json({ error: "Missing dateISO" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const lockReason = getDateLockReasonIST(dateISO);
    if (lockReason !== null) {
      return NextResponse.json(
        { error: "DATE_LOCKED: QR proof capture is only available for Today (IST)." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const { token, expiresAt } = createProofQrToken({ dateISO, caption, category });

    const reqOrigin = req.headers.get("origin");
    const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
    const proto = req.headers.get("x-forwarded-proto") || "https";
    const baseUrl =
      reqOrigin && reqOrigin.startsWith("http")
        ? reqOrigin
        : host
        ? `${proto}://${host}`
        : "https://hi.helloaura.in";

    const captureUrl = `${baseUrl}/proof-capture?t=${encodeURIComponent(token)}`;
    const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=280x280&margin=12&ecc=M&data=${encodeURIComponent(
      captureUrl
    )}`;

    return NextResponse.json(
      { ok: true, token, captureUrl, qrImageUrl, expiresAt, dateISO, caption, category },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("QR token POST error:", err);
    return NextResponse.json(
      { error: "Failed to generate QR capture link" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
