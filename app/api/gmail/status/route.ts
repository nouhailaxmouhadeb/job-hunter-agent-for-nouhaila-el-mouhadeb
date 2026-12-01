import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/server/auth";
import { adminDb } from "@/lib/server/db";
import { ApiError, jsonError } from "@/lib/server/http";
import { gmailConfigured } from "@/lib/server/gmail";
export async function GET() {
  try {
    const owner = await requireOwner();
    if (owner.kind === "guest") return NextResponse.json({ configured: false, connected: false, webCompose: true, scope: "gmail.send" });
    const { data, error } = await adminDb()
      .from("oauth_tokens")
      .select("provider")
      .eq("owner_id", owner.id)
      .eq("provider", "gmail")
      .maybeSingle();
    if (error) throw new ApiError(500, "Could not check the Gmail connection.");
    return NextResponse.json({
      configured: gmailConfigured(),
      connected: Boolean(data),
      scope: "gmail.send",
    });
  } catch (error) {
    return jsonError(error);
  }
}
