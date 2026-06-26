import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import {
  createVerificationDraft,
  linkVerificationSession,
  markVerificationFailed,
} from "@/lib/verification-store";
import {
  normalizePhone,
  VerifyMnClient,
  VerifyMnError,
} from "@/lib/verify-mn";

function buildCallbackUrl(callbackToken: string) {
  const configuredUrl = process.env.VERIFY_MN_CALLBACK_URL?.trim();
  if (!configuredUrl) return undefined;

  const callbackUrl = new URL(configuredUrl);
  if (callbackUrl.protocol !== "https:") {
    throw new Error("VERIFY_MN_CALLBACK_URL must use HTTPS.");
  }

  callbackUrl.searchParams.set("token", callbackToken);
  return callbackUrl.toString();
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Нэвтрэх шаардлагатай." }, { status: 401 });
  }

  let recordId: string | undefined;

  try {
    const body = (await request.json()) as {
      phone?: string;
      orderId?: string;
    };
    const phone = normalizePhone(body.phone ?? "");
    const draft = await createVerificationDraft({
      ownerId: user.id,
      phone,
      orderId: body.orderId,
    });
    recordId = draft.id;

    const session = await new VerifyMnClient().createSession(phone, {
      callback: buildCallbackUrl(draft.callbackToken),
    });
    const record = await linkVerificationSession(draft.id, session);

    return NextResponse.json({
      recordId: record?.id,
      sessionId: session.sessionId,
      phone: session.phone,
      shortcode: session.shortcode,
      text: session.text,
      smsUri: session.smsUri,
      displayInstruction: session.displayInstruction,
      expiresAt: session.expiresAt,
      status: "PENDING",
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Баталгаажуулалт эхэлсэнгүй.";
    if (recordId) await markVerificationFailed(recordId, message);

    console.error("[verify.mn] Session creation failed", {
      status: error instanceof VerifyMnError ? error.status : 500,
      message,
    });

    return NextResponse.json(
      { error: message },
      { status: error instanceof VerifyMnError ? error.status : 500 },
    );
  }
}
