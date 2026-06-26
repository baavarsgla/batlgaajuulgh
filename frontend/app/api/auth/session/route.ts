import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";

export async function GET() {
  try {
    const user = await getCurrentUser();
    return NextResponse.json({ authenticated: Boolean(user), user });
  } catch (error) {
    console.error("[firebase] Login session lookup failed", error);
    return NextResponse.json(
      {
        authenticated: false,
        user: null,
        error: "Өгөгдлийн сантай холбогдож чадсангүй.",
      },
      { status: 503 },
    );
  }
}
