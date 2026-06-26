import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import {
  getUserProfile,
  saveUserProfile,
} from "@/lib/profile-store";
import {
  BANK_OPTIONS,
  type BankName,
} from "@/lib/profile-types";

const MAX_PHOTO_DATA_URL_LENGTH = 650_000;

function isBankName(value: unknown): value is BankName {
  return (
    typeof value === "string" &&
    BANK_OPTIONS.includes(value as BankName)
  );
}

function validatePhoto(value: unknown) {
  if (value === null) return null;
  if (
    typeof value !== "string" ||
    value.length > MAX_PHOTO_DATA_URL_LENGTH ||
    !/^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(value)
  ) {
    return undefined;
  }
  return value;
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Нэвтрэх шаардлагатай." },
      { status: 401 },
    );
  }

  try {
    return NextResponse.json({ profile: await getUserProfile(user) });
  } catch (error) {
    console.error("[firebase] Profile lookup failed", error);
    return NextResponse.json(
      { error: "Профайлын мэдээллийг авч чадсангүй." },
      { status: 503 },
    );
  }
}

export async function PUT(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Нэвтрэх шаардлагатай." },
      { status: 401 },
    );
  }

  let body: {
    displayName?: unknown;
    photoDataUrl?: unknown;
    bankName?: unknown;
    bankAccount?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Профайлын хүсэлт буруу байна." },
      { status: 400 },
    );
  }

  const displayName =
    typeof body.displayName === "string" ? body.displayName.trim() : "";
  if (
    displayName.length < 2 ||
    displayName.length > 40 ||
    /[\u0000-\u001f\u007f]/.test(displayName)
  ) {
    return NextResponse.json(
      { error: "Аккаунт нэр 2-40 тэмдэгт байна." },
      { status: 400 },
    );
  }

  const photoDataUrl = validatePhoto(body.photoDataUrl);
  if (photoDataUrl === undefined) {
    return NextResponse.json(
      { error: "Профайл зураг буруу эсвэл хэт том байна." },
      { status: 400 },
    );
  }

  const bankName =
    body.bankName === null || body.bankName === ""
      ? null
      : isBankName(body.bankName)
        ? body.bankName
        : undefined;
  if (bankName === undefined) {
    return NextResponse.json(
      { error: "Банкны сонголт буруу байна." },
      { status: 400 },
    );
  }

  const bankAccount =
    typeof body.bankAccount === "string" ? body.bankAccount.trim() : "";
  if (
    bankAccount &&
    (bankAccount.length < 4 ||
      bankAccount.length > 32 ||
      !/^[0-9 -]+$/.test(bankAccount))
  ) {
    return NextResponse.json(
      { error: "Дансны дугаараа зөв оруулна уу." },
      { status: 400 },
    );
  }
  if ((bankName && !bankAccount) || (!bankName && bankAccount)) {
    return NextResponse.json(
      { error: "Банк болон дансны дугаарыг хамтад нь оруулна уу." },
      { status: 400 },
    );
  }

  try {
    const profile = await saveUserProfile(user, {
      displayName,
      photoDataUrl,
      bankName,
      bankAccount,
      updatedAt: null,
    });
    return NextResponse.json({ ok: true, profile });
  } catch (error) {
    console.error("[firebase] Profile save failed", error);
    return NextResponse.json(
      { error: "Профайлын мэдээллийг хадгалж чадсангүй." },
      { status: 503 },
    );
  }
}
