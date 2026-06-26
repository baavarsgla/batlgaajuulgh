import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE,
  ADMIN_COOKIE_OPTIONS,
  createAdminSession,
} from "@/lib/admin-auth";

export async function POST(request: Request) {
  let body: { username?: string; password?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Хүсэлт буруу байна." }, { status: 400 });
  }

  try {
    const token = await createAdminSession(
      body.username ?? "",
      body.password ?? "",
    );
    if (!token) {
      return NextResponse.json(
        { error: "Нэвтрэх нэр эсвэл нууц үг буруу байна." },
        { status: 401 },
      );
    }
    const response = NextResponse.json({ ok: true });
    response.cookies.set(ADMIN_COOKIE, token, ADMIN_COOKIE_OPTIONS);
    return response;
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Админ нэвтрэлт тохируулагдаагүй байна.",
      },
      { status: 503 },
    );
  }
}
