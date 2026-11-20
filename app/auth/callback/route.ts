import { NextResponse } from "next/server";
import { userDb } from "@/lib/server/db";
import { appOrigin, jsonError } from "@/lib/server/http";

export async function GET(request: Request) {
  try {
    const code = new URL(request.url).searchParams.get("code");
    if (!code)
      return NextResponse.redirect(`${appOrigin(request)}/?auth=missing-code`);
    const db = await userDb();
    const { error } = await db.auth.exchangeCodeForSession(code);
    if (error)
      return NextResponse.redirect(`${appOrigin(request)}/?auth=expired`);
    const {
      data: { user },
    } = await db.auth.getUser();
    if (
      user?.email?.toLowerCase() !==
      process.env.OWNER_EMAIL?.trim().toLowerCase()
    ) {
      await db.auth.signOut();
      return NextResponse.redirect(`${appOrigin(request)}/?auth=forbidden`);
    }
    return NextResponse.redirect(`${appOrigin(request)}/?auth=success`);
  } catch (error) {
    return jsonError(error);
  }
}
