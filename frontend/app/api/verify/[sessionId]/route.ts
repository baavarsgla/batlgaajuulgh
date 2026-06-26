import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { findRecordBySessionId } from "@/lib/verification-store";
import { refreshVerification } from "@/lib/verification-service";
import { VerifyMnError } from "@/lib/verify-mn";

export async function GET(
  _request: Request,
  context: { params: Promise<{ sessionId: string }> },
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Нэвтрэх шаардлагатай." }, { status: 401 });
  }

  const { sessionId } = await context.params;
  const record = await findRecordBySessionId(sessionId);
  const allowedOwnerIds = new Set(
    [user.id, user.username, user.phone].filter(
      (value): value is string => Boolean(value),
    ),
  );
  if (
    !record ||
    !allowedOwnerIds.has(record.ownerId)
  ) {
    return NextResponse.json({ error: "Session олдсонгүй." }, { status: 404 });
  }

  try {
    const updated = await refreshVerification(sessionId);
    return NextResponse.json({
      sessionId,
      status: updated?.status ?? record.status,
      callbackStatus: updated?.callbackStatus ?? record.callbackStatus,
      verifiedAt: updated?.verifiedAt ?? record.verifiedAt,
      expiresAt: updated?.expiresAt ?? record.expiresAt,
    });
  } catch (error) {
    const status = error instanceof VerifyMnError ? error.status : 500;
    console.error("[verify.mn] Status refresh failed", { sessionId, status });
    return NextResponse.json(
      { error: "Төлөв шалгаж чадсангүй." },
      { status },
    );
  }
}
