import { NextResponse } from "next/server";
import {
  createSessionToken,
  getExpectedCredentials,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  timingSafeEqualStr,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { username?: string; password?: string };
    const username = (body.username || "").trim();
    const password = (body.password || "").trim();

    if (!username || !password) {
      return NextResponse.json(
        { error: "Username and passcode are required." },
        { status: 400 }
      );
    }

    const expected = getExpectedCredentials();
    const userOk = timingSafeEqualStr(username.toLowerCase(), expected.username.toLowerCase());
    const passOk = timingSafeEqualStr(password, expected.password);

    if (!userOk || !passOk) {
      return NextResponse.json(
        { error: "Invalid credentials. Access denied." },
        { status: 401 }
      );
    }

    const token = await createSessionToken();
    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SESSION_MAX_AGE_SECONDS,
    });
    return res;
  } catch (err) {
    console.error("Login API error:", err);
    return NextResponse.json({ error: "Login failed" }, { status: 500 });
  }
}
