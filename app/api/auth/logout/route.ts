import { NextResponse } from "next/server";
import { userDb } from "@/lib/server/db";
import { assertSameOrigin, jsonError } from "@/lib/server/http";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const db = await userDb();
    await db.auth.signOut({ scope: "local" });
    return NextResponse.json({ message: "Signed out." });
  } catch (error) {
    return jsonError(error);
  }
}
