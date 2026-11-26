import { NextResponse } from "next/server";
import { adminDb } from "@/lib/server/db";
import { runPendingEvaluations } from "@/lib/server/evaluation-queue";
import { ApiError, jsonError } from "@/lib/server/http";
import { NATIVE_EVALUATION_PATH, verifyNativeCronRequest } from "@/lib/server/scheduler-auth";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: Request) {
  try {
    const verified = await verifyNativeCronRequest(request, { path: NATIVE_EVALUATION_PATH });
    const db = adminDb();
    const { error: receiptError } = await db.from("scheduler_nonces").insert({ nonce: verified.nonce, slot_key: verified.slot });
    if (receiptError?.code === "23505") return NextResponse.json({ skipped: true, message: "This evaluation worker request was already received." });
    if (receiptError) throw new ApiError(503, "The evaluation worker receipt could not be stored.");
    const email = process.env.OWNER_EMAIL?.trim().toLowerCase();
    if (!email) throw new ApiError(503, "Configure the workspace owner before enabling automatic evaluation.");
    let ownerId: string | undefined;
    for (let page = 1; page <= 10 && !ownerId; page++) {
      const { data, error } = await db.auth.admin.listUsers({ page, perPage: 100 });
      if (error) throw new ApiError(503, "The evaluation worker could not resolve the workspace owner.");
      ownerId = data.users.find(user => user.email?.toLowerCase() === email)?.id;
      if (data.users.length < 100) break;
    }
    if (!ownerId) throw new ApiError(409, "Sign in to your workspace and verify your CV before automatic evaluation can begin.");
    return NextResponse.json({ result: await runPendingEvaluations(ownerId) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return jsonError(error); }
}
