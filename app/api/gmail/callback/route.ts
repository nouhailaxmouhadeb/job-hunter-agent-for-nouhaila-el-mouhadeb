import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requirePrimaryOwner } from "@/lib/server/auth";
import { ApiError, appOrigin, jsonError } from "@/lib/server/http";
import { exchangeGmailCode, verifyOAuthState } from "@/lib/server/gmail";
import { safeEqual } from "@/lib/approval";
export async function GET(request: Request) {
  try {
    const owner = await requirePrimaryOwner(),
      params = new URL(request.url).searchParams;
    const state = params.get("state") || "",
      code = params.get("code");
    const store = await cookies(),
      expected = store.get("gmail_oauth_state")?.value || "";
    store.delete({ name: "gmail_oauth_state", path: "/api/gmail" });
    if (!state || !expected || !safeEqual(state, expected))
      throw new ApiError(
        403,
        "Gmail OAuth state does not match. Reconnect from the dashboard.",
      );
    verifyOAuthState(state, owner.id);
    if (params.has("error") || !code)
      return NextResponse.redirect(`${appOrigin()}/?gmail=cancelled`);
    await exchangeGmailCode(code, owner.id);
    return NextResponse.redirect(`${appOrigin()}/?gmail=connected`);
  } catch (error) {
    return jsonError(error);
  }
}
