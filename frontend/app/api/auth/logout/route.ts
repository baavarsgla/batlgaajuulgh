import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  AUTH_COOKIE_NAME,
  AUTH_COOKIE_OPTIONS,
  destroyAuthSession,
} from "@/lib/auth";

export async function DELETE() {
  const token = (await cookies()).get(AUTH_COOKIE_NAME)?.value;
  try {
    await destroyAuthSession(token);
  } catch (error) {
    console.error("[firebase] Login session removal failed", error);
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(AUTH_COOKIE_NAME, "", {
    ...AUTH_COOKIE_OPTIONS,
    maxAge: 0,
  });
  return response;
}
