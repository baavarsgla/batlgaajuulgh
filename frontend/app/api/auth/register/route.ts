import { NextResponse } from "next/server";
import {
  AUTH_COOKIE_NAME,
  AUTH_COOKIE_OPTIONS,
  registerAuthUser,
  validatePassword,
  validateUsername,
} from "@/lib/auth";

export async function POST(request: Request) {
  let body: {
    username?: string;
    password?: string;
    confirmPassword?: string;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Бүртгүүлэх хүсэлт буруу байна." },
      { status: 400 },
    );
  }

  const username = body.username?.trim() ?? "";
  const password = body.password ?? "";
  const usernameError = validateUsername(username);
  const passwordError = validatePassword(password);

  if (usernameError || passwordError) {
    return NextResponse.json(
      { error: usernameError ?? passwordError },
      { status: 400 },
    );
  }

  if (password !== (body.confirmPassword ?? "")) {
    return NextResponse.json(
      { error: "Нууц үгийн давталт тохирохгүй байна." },
      { status: 400 },
    );
  }

  try {
    const session = await registerAuthUser(username, password);
    if (!session) {
      return NextResponse.json(
        { error: "Энэ нэвтрэх нэр бүртгэлтэй байна." },
        { status: 409 },
      );
    }

    const response = NextResponse.json(
      { ok: true, user: session.user },
      { status: 201 },
    );
    response.cookies.set(
      AUTH_COOKIE_NAME,
      session.token,
      AUTH_COOKIE_OPTIONS,
    );
    return response;
  } catch (error) {
    console.error("[firebase] Account registration failed", error);
    return NextResponse.json(
      { error: "Бүртгэл үүсгэж чадсангүй. Дахин оролдоно уу." },
      { status: 503 },
    );
  }
}
