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
    const { data: candidates, error: claimError } = await db.rpc("claim_next_evaluation_workspace");
    if (claimError) throw new ApiError(503, "The private workspace evaluation scheduler is unavailable.");
    const workspace = candidates?.[0] as { workspace_id: string; lease_token: string } | undefined;
    if (!workspace) return NextResponse.json({ skipped: true, message: "No eligible private workspace is ready, or another native batch is running." });
    try {
      return NextResponse.json({ result: await runPendingEvaluations(workspace.workspace_id) }, { headers: { "Cache-Control": "private, no-store" } });
    } finally {
      // An unmatched or expired token cannot release a newer worker's lease.
      // A failed release is recovered by the ten-minute crash-safe lease.
      await db.rpc("release_evaluation_workspace", { p_workspace_id: workspace.workspace_id, p_lease_token: workspace.lease_token });
    }
  } catch (error) { return jsonError(error); }
}
