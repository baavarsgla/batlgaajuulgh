import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE,
  ADMIN_COOKIE_OPTIONS,
  registerAdminAccount,
  validateAdminPassword,
  validateAdminUsername,
} from "@/lib/admin-auth";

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
  const usernameError = validateAdminUsername(username);
  const passwordError = validateAdminPassword(password);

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
    const session = await registerAdminAccount(username, password);
    if (!session) {
      return NextResponse.json(
        { error: "Энэ нэвтрэх нэр бүртгэлтэй байна." },
        { status: 409 },
      );
    }

    const response = NextResponse.json(
      { ok: true, username: session.username },
      { status: 201 },
    );
    response.cookies.set(
      ADMIN_COOKIE,
      session.token,
      ADMIN_COOKIE_OPTIONS,
    );
    return response;
  } catch (error) {
    console.error("[admin] Admin registration failed", error);
    return NextResponse.json(
      { error: "Админ бүртгэл үүсгэж чадсангүй. Дахин оролдоно уу." },
      { status: 503 },
    );
  }
}
