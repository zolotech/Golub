import { NextRequest, NextResponse } from "next/server";
import { revokeSession, SESSION_COOKIE_NAME } from "@/lib/auth";
import { isSameOrigin } from "@/lib/security";

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!isSameOrigin(origin)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  await revokeSession(token);

  const response = NextResponse.json({ ok: true });
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    expires: new Date(0),
    path: "/"
  });

  return response;
}
