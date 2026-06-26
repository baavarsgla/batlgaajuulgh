import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { getDashboardData } from "@/lib/admin-data";

export async function GET() {
  if (!(await getAdminSession())) {
    return NextResponse.json(
      { error: "Админ эрх шаардлагатай." },
      { status: 401 },
    );
  }
  try {
    return NextResponse.json(await getDashboardData());
  } catch (error) {
    console.error("[admin] Dashboard load failed", error);
    return NextResponse.json(
      { error: "Хяналтын мэдээллийг авч чадсангүй." },
      { status: 503 },
    );
  }
}
