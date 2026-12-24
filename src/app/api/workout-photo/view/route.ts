import { NextResponse } from "next/server";
import { createWorkoutPhotoReadUrl } from "@/lib/b2";

export const dynamic = "force-dynamic";

const ALLOWED_PREFIXES = ["workouts/", "study/", "tasks/"];

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const key = searchParams.get("key");
    const validPrefix = key ? ALLOWED_PREFIXES.some((p) => key.startsWith(p)) : false;

    if (!key || !validPrefix || key.includes("..")) {
      return NextResponse.json({ error: "Invalid object key" }, { status: 400 });
    }
    const url = await createWorkoutPhotoReadUrl(key);
    return NextResponse.json(
      { url },
      { headers: { "Cache-Control": "private, max-age=1800" } }
    );
  } catch (err) {
    console.error("B2 view URL error:", err);
    return NextResponse.json({ error: "Failed to sign B2 read URL" }, { status: 500 });
  }
}
