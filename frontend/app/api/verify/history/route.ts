import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { listVerificationRecords } from "@/lib/verification-store";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Нэвтрэх шаардлагатай." }, { status: 401 });
  }

  const ownerIds = [user.id, user.username, user.phone].filter(
    (value): value is string => Boolean(value),
  );
  const records = await listVerificationRecords(ownerIds);

  return NextResponse.json({
    records: records.map((record) => ({
      id: record.id,
      orderId: record.orderId,
      sessionId: record.sessionId,
      phone: record.phone,
      status: record.status,
      callbackStatus: record.callbackStatus,
      createdAt: record.createdAt,
      expiresAt: record.expiresAt,
      verifiedAt: record.verifiedAt,
    })),
  });
}
