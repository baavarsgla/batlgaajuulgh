import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import {
  getSalaryOverview,
  saveSalarySchedule,
} from "@/lib/salary";

export async function GET() {
  if (!(await getAdminSession())) {
    return NextResponse.json(
      { error: "Админ эрх шаардлагатай." },
      { status: 401 },
    );
  }

  try {
    return NextResponse.json(await getSalaryOverview());
  } catch (error) {
    console.error("[admin] Salary overview failed", error);
    return NextResponse.json(
      { error: "Цалингийн мэдээллийг авч чадсангүй." },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  if (!(await getAdminSession())) {
    return NextResponse.json(
      { error: "Админ эрх шаардлагатай." },
      { status: 401 },
    );
  }

  let body: {
    month?: unknown;
    day?: unknown;
    hour?: unknown;
    minute?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Цалин товлох хүсэлт буруу байна." },
      { status: 400 },
    );
  }

  try {
    return NextResponse.json(await saveSalarySchedule(body));
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Цалин товлож чадсангүй.",
      },
      { status: 400 },
    );
  }
}
