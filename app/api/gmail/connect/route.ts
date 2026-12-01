import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requirePrimaryOwner } from "@/lib/server/auth";
import { jsonError } from "@/lib/server/http";
import { createOAuthState, gmailConnectURL } from "@/lib/server/gmail";
export async function GET() {
  try {
    const owner = await requirePrimaryOwner(),
      state = createOAuthState(owner.id);
    const url = gmailConnectURL(state);
    (await cookies()).set("gmail_oauth_state", state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/api/gmail",
      maxAge: 600,
    });
    return NextResponse.json({ url });
  } catch (error) {
    return jsonError(error);
  }
}
