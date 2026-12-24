import { NextResponse } from "next/server";
import { createWorkoutPhotoReadUrl } from "@/lib/b2";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const key = searchParams.get("key");
    if (!key || !key.startsWith("workouts/")) {
      return NextResponse.json({ error: "Invalid object key" }, { status: 400 });
    }
    const url = await createWorkoutPhotoReadUrl(key);
    return NextResponse.json({ url });
  } catch (err) {
    console.error("B2 view URL error:", err);
    return NextResponse.json({ error: "Failed to sign B2 read URL" }, { status: 500 });
  }
}
