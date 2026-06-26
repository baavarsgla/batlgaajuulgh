import { NextResponse } from "next/server";
import {
  createAuthVerification,
  verificationResponse,
} from "@/lib/auth-verification-store";
import { findPhoneUser } from "@/lib/auth";
import { normalizePhone, VerifyMnError } from "@/lib/verify-mn";

export async function POST(request: Request) {
  let body: { phone?: string; createAccount?: boolean; remember?: boolean };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Нэвтрэх хүсэлт буруу байна." },
      { status: 400 },
    );
  }

  try {
    const phone = normalizePhone(body.phone ?? "");
    const user = await findPhoneUser(phone);
    if (user?.blocked) {
      return NextResponse.json(
        { error: "Таны аккаунтын нэвтрэх эрх хаагдсан байна." },
        { status: 403 },
      );
    }
    if (!user && !body.createAccount) {
      return NextResponse.json({ needsRegistration: true, phone });
    }

    const verification = await createAuthVerification({
      phone,
      purpose: user ? "LOGIN" : "REGISTER",
      remember: Boolean(body.remember),
    });
    return NextResponse.json({
      needsRegistration: false,
      ...verificationResponse(verification),
    });
  } catch (error) {
    const status = error instanceof VerifyMnError ? error.status : 500;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Нэвтрэх баталгаажуулалт эхэлсэнгүй.",
      },
      { status },
    );
  }
}
