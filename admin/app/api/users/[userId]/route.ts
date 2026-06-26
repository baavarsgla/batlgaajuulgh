import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import {
  setUserBlocked,
  updateUserPhone,
} from "@/lib/admin-data";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ userId: string }> },
) {
  if (!(await getAdminSession())) {
    return NextResponse.json(
      { error: "Админ эрх шаардлагатай." },
      { status: 401 },
    );
  }
  const { userId } = await context.params;
  let body: { phone?: string; blocked?: boolean };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Хүсэлт буруу байна." }, { status: 400 });
  }

  try {
    if (typeof body.phone === "string") {
      await updateUserPhone(userId, body.phone);
    }
    if (typeof body.blocked === "boolean") {
      await setUserBlocked(userId, body.blocked);
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Хэрэглэгчийг шинэчилж чадсангүй.",
      },
      { status: 400 },
    );
  }
}
