import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/server/auth";
import { adminDb } from "@/lib/server/db";
import { resumeBlockedEvaluations } from "@/lib/server/evaluation-queue";
import { ApiError, assertSameOrigin, jsonError } from "@/lib/server/http";

export async function GET() {
  try {
    const owner = await requireOwner();
    const { data, error } = await adminDb().from("pending_evaluations").select("job_id,status,attempts,last_error,next_attempt_at,updated_at").eq("owner_id", owner.id).order("updated_at", { ascending: false }).limit(500);
    if (error) throw new ApiError(503, "The evaluation queue could not be loaded.");
    const counts: Record<string, number> = {};
    for (const item of data || []) counts[item.status] = (counts[item.status] || 0) + 1;
    return NextResponse.json({ items: data || [], counts, boundedTo: 500 }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return jsonError(error); }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const owner = await requireOwner();
    const resumed = await resumeBlockedEvaluations(owner.id);
    return NextResponse.json({ resumed, message: "Blocked evaluations are ready for the configured worker. This does not purchase credits or confirm model access." });
  } catch (error) { return jsonError(error); }
}
