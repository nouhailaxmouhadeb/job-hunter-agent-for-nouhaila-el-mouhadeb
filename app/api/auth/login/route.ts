import { NextResponse } from "next/server";
import { userDb } from "@/lib/server/db";
import {
  ApiError,
  appOrigin,
  assertSameOrigin,
  jsonError,
  readJson,
} from "@/lib/server/http";
import { z } from "zod";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const parsed = z
      .object({ email: z.email().max(254) })
      .safeParse(await readJson(request, 1000));
    if (!parsed.success)
      throw new ApiError(400, "Enter a valid email address.");
    const email = parsed.data.email.trim().toLowerCase();
    if (email !== process.env.OWNER_EMAIL?.trim().toLowerCase())
      throw new ApiError(
        403,
        "This private workspace is reserved for its owner.",
      );
    const db = await userDb();
    const { error } = await db.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: false,
        emailRedirectTo: `${appOrigin(request)}/auth/callback`,
      },
    });
    if (error)
      throw new ApiError(
        502,
        "The sign-in link could not be sent. Check your Supabase account and try again.",
      );
    return NextResponse.json({
      message: "Check your email for a private sign-in link.",
    });
  } catch (error) {
    return jsonError(error);
  }
}
