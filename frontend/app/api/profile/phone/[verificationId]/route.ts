import { NextResponse } from "next/server";
import { changePhoneForUser, getCurrentUser } from "@/lib/auth";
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
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Нэвтрэх шаардлагатай." },
      { status: 401 },
    );
  }

  const { verificationId } = await context.params;
  const existing = await getAuthVerification(verificationId);
  if (
    !existing ||
    existing.ownerId !== user.id ||
    !["PHONE_CURRENT", "PHONE_NEW"].includes(existing.purpose)
  ) {
    return NextResponse.json(
      { error: "Утасны баталгаажуулалт олдсонгүй." },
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
      });
    }

    if (verification.purpose === "PHONE_CURRENT") {
      return NextResponse.json({
        status: "VERIFIED",
        proofId: verification.id,
      });
    }
    if (verification.consumedAt) {
      return NextResponse.json(
        { error: "Энэ баталгаажуулалтыг аль хэдийн ашигласан байна." },
        { status: 409 },
      );
    }

    const updatedUser = await changePhoneForUser(user, verification.phone);
    if (!updatedUser) {
      return NextResponse.json(
        { error: "Шинэ дугаар өөр аккаунтад бүртгэлтэй байна." },
        { status: 409 },
      );
    }

    await consumeAuthVerification(verification.id);
    if (verification.proofId) {
      await consumeAuthVerification(verification.proofId);
    }
    return NextResponse.json({
      status: "VERIFIED",
      changed: true,
      user: updatedUser,
    });
  } catch (error) {
    const status = error instanceof VerifyMnError ? error.status : 500;
    return NextResponse.json(
      { error: "Утасны дугаарын төлөвийг шалгаж чадсангүй." },
      { status },
    );
  }
}
