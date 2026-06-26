import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { settleSalaryEntry } from "@/lib/salary";

export async function PATCH(request: Request) {
  if (!(await getAdminSession())) {
    return NextResponse.json(
      { error: "Админ эрх шаардлагатай." },
      { status: 401 },
    );
  }

  let body: {
    runId?: unknown;
    userId?: unknown;
    action?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Цалингийн хүсэлт буруу байна." },
      { status: 400 },
    );
  }

  if (
    typeof body.runId !== "string" ||
    typeof body.userId !== "string" ||
    (body.action !== "paid" && body.action !== "postponed")
  ) {
    return NextResponse.json(
      { error: "Цалингийн мөр эсвэл үйлдэл буруу байна." },
      { status: 400 },
    );
  }

  try {
    return NextResponse.json({
      ok: true,
      entry: await settleSalaryEntry({
        runId: body.runId,
        userId: body.userId,
        action: body.action,
      }),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Цалингийн төлөв шинэчилж чадсангүй.",
      },
      { status: 400 },
    );
  }
}
