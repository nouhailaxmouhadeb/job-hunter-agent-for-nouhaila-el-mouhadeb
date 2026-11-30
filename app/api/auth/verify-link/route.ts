import { NextResponse } from "next/server";
import { z } from "zod";
import { userDb } from "@/lib/server/db";
import { verifyOwnerEmailLink } from "@/lib/server/owner-login";
import { ApiError, assertSameOrigin, jsonError, readJson } from "@/lib/server/http";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const input = z.strictObject({ link: z.string().trim().min(1).max(2048) })
      .safeParse(await readJson(request, 4096));
    if (!input.success) throw new ApiError(400, "Paste the original, unused sign-in link from your email.");
    const db = await userDb();
    await verifyOwnerEmailLink(input.data.link, {
      supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "",
      ownerEmail: process.env.OWNER_EMAIL || "",
      ownerId: process.env.OWNER_USER_ID,
    }, db.auth);
    return NextResponse.json({ authenticated: true, message: "You are signed in to your private workspace." },
      { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return jsonError(error); }
}
