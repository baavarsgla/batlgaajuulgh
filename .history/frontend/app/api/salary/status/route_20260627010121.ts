import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getUserSalaryStatus, markSalaryEventsRead } from "@/lib/salary";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Нэвтрэх шаардлагатай." },
      { status: 401 },
    );
  }

  try {
    return NextResponse.json(await getUserSalaryStatus(user));
  } catch (error) {
    console.error("[firebase] Salary status lookup failed", error);
    return NextResponse.json(
      { error: "Цалингийн мэдээллийг авч чадсангүй." },
      { status: 503 },
    );
  }
}

export async function PATCH() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "ÐÑÐ²Ñ‚Ñ€ÑÑ… ÑˆÐ°Ð°Ñ€Ð´Ð»Ð°Ð³Ð°Ñ‚Ð°Ð¹." },
      { status: 401 },
    );
  }

  try {
    await markSalaryEventsRead(user);
    return NextResponse.json(await getUserSalaryStatus(user));
  } catch (error) {
    console.error("[firebase] Salary notification read failed", error);
    return NextResponse.json(
      { error: "ÐœÑÐ´ÑÐ³Ð´Ð»Ð¸Ð¹Ð³ ÑƒÐ½ÑˆÑÐ°Ð½ Ð±Ð¾Ð»Ð³Ð¾Ð¶ Ñ‡Ð°Ð´ÑÐ°Ð½Ð³Ò¯Ð¹." },
      { status: 503 },
    );
  }
}
