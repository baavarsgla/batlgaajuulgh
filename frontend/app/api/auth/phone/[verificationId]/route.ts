import { NextResponse } from "next/server";
import {
  AUTH_COOKIE_NAME,
  AUTH_COOKIE_OPTIONS,
  createPhoneAuthSession,
  findPhoneUser,
  registerPhoneUser,
} from "@/lib/auth";
import {
  consumeAuthVerification,
  getAuthVerification,
  refreshAuthVerification,
} from "@/lib/auth-verification-store";
import { VerifyMnError } from "@/lib/verify-mn";

export async function GET(
  _request: Request,
  context: { params: Promise<{ verificationId: string }> },
) {
  const { verificationId } = await context.params;
  const existing = await getAuthVerification(verificationId);
  if (!existing || !["LOGIN", "REGISTER"].includes(existing.purpose)) {
    return NextResponse.json(
      { error: "Нэвтрэх баталгаажуулалт олдсонгүй." },
      { status: 404 },
    );
  }

  try {
    const verification =
      (await refreshAuthVerification(verificationId)) ?? existing;
    if (verification.status !== "VERIFIED") {
      return NextResponse.json({
        status: verification.status,
        expiresAt: verification.expiresAt,
        authenticated: false,
      });
    }
    if (verification.consumedAt) {
      return NextResponse.json(
        { error: "Энэ баталгаажуулалтыг аль хэдийн ашигласан байна." },
        { status: 409 },
      );
    }

    const user =
      verification.purpose === "REGISTER"
        ? await registerPhoneUser(verification.phone)
        : await findPhoneUser(verification.phone);
    if (!user) {
      return NextResponse.json(
        { error: "Аккаунт олдсонгүй. Дахин оролдоно уу." },
        { status: 404 },
      );
    }

    const session = await createPhoneAuthSession(user, verification.remember);
    await consumeAuthVerification(verification.id);
    const response = NextResponse.json({
      status: "VERIFIED",
      authenticated: true,
      created: verification.purpose === "REGISTER",
      user,
    });
    response.cookies.set(
      AUTH_COOKIE_NAME,
      session.token,
      {
        ...AUTH_COOKIE_OPTIONS,
        maxAge: session.maxAge,
      },
    );
    return response;
  } catch (error) {
    const status = error instanceof VerifyMnError ? error.status : 500;
    return NextResponse.json(
      { error: "Нэвтрэх төлөвийг шалгаж чадсангүй." },
      { status },
    );
  }
}
