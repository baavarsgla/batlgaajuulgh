import { NextResponse } from "next/server";
import {
  AUTH_COOKIE_NAME,
  AUTH_COOKIE_OPTIONS,
  createAuthSession,
} from "@/lib/auth";

export async function POST(request: Request) {
  let body: {
    username?: string;
    password?: string;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Нэвтрэх хүсэлт буруу байна." },
      { status: 400 },
    );
  }

  try {
    const session = await createAuthSession(
      body.username?.trim() ?? "",
      body.password ?? "",
    );

    if (!session) {
      return NextResponse.json(
        { error: "Нэвтрэх нэр эсвэл нууц үг буруу байна." },
        { status: 401 },
      );
    }

    const response = NextResponse.json({ ok: true, user: session.user });
    response.cookies.set(
      AUTH_COOKIE_NAME,
      session.token,
      AUTH_COOKIE_OPTIONS,
    );
    return response;
  } catch (error) {
    console.error("[firebase] Login session creation failed", error);
    return NextResponse.json(
      { error: "Өгөгдлийн сантай холбогдож чадсангүй." },
      { status: 503 },
    );
  }
}
