import { after, NextResponse } from "next/server";
import { findRecordByCallbackToken } from "@/lib/verification-store";
import { refreshVerification } from "@/lib/verification-service";

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token");
  const record = token ? await findRecordByCallbackToken(token) : null;

  if (record?.sessionId) {
    after(async () => {
      try {
        await refreshVerification(record.sessionId!);
      } catch (error) {
        console.error("[verify.mn] Callback refresh failed", {
          sessionId: record.sessionId,
          message: error instanceof Error ? error.message : "Unknown error",
        });
      }
    });
  }

  return NextResponse.json({ ok: true });
}
