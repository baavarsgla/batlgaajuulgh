import { NextResponse } from "next/server";
import { findPhoneUser, getCurrentUser } from "@/lib/auth";
import {
  createAuthVerification,
  getAuthVerification,
  verificationResponse,
} from "@/lib/auth-verification-store";
import { normalizePhone, VerifyMnError } from "@/lib/verify-mn";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Нэвтрэх шаардлагатай." },
      { status: 401 },
    );
  }

  let body: {
    stage?: "current" | "new";
    phone?: string;
    proofId?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Утас солих хүсэлт буруу байна." },
      { status: 400 },
    );
  }

  try {
    const phone = normalizePhone(body.phone ?? "");
    if (body.stage === "current") {
      if (!user.phone || phone !== user.phone) {
        return NextResponse.json(
          { error: "Одоогийн утасны дугаар тохирохгүй байна." },
          { status: 400 },
        );
      }
      const verification = await createAuthVerification({
        phone,
        purpose: "PHONE_CURRENT",
        ownerId: user.id,
      });
      return NextResponse.json(verificationResponse(verification));
    }

    if (body.stage !== "new") {
      return NextResponse.json(
        { error: "Баталгаажуулалтын шат буруу байна." },
        { status: 400 },
      );
    }
    if (phone === user.phone) {
      return NextResponse.json(
        { error: "Шинэ дугаар хуучин дугаараас өөр байна." },
        { status: 400 },
      );
    }
    if (await findPhoneUser(phone)) {
      return NextResponse.json(
        { error: "Энэ дугаар өөр аккаунтад бүртгэлтэй байна." },
        { status: 409 },
      );
    }

    let proofId: string | undefined;
    if (user.phone) {
      const proof = body.proofId
        ? await getAuthVerification(body.proofId)
        : null;
      if (
        !proof ||
        proof.ownerId !== user.id ||
        proof.purpose !== "PHONE_CURRENT" ||
        proof.phone !== user.phone ||
        proof.status !== "VERIFIED" ||
        proof.consumedAt
      ) {
        return NextResponse.json(
          { error: "Эхлээд хуучин дугаараа баталгаажуулна уу." },
          { status: 403 },
        );
      }
      proofId = proof.id;
    }

    const verification = await createAuthVerification({
      phone,
      purpose: "PHONE_NEW",
      ownerId: user.id,
      proofId,
    });
    return NextResponse.json(verificationResponse(verification));
  } catch (error) {
    const status = error instanceof VerifyMnError ? error.status : 500;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Баталгаажуулалт эхэлсэнгүй.",
      },
      { status },
    );
  }
}
