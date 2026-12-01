import { NextResponse } from "next/server";
import { verifyServiceIdentity } from "@/lib/server/task-queue";
import { adminDb } from "@/lib/server/db";
import { collectJobs } from "@/lib/server/collector";
import { syncActiveGuestCatalogues } from "@/lib/server/shared-catalogue";
import { assertActiveWorkspace, purgeExpiredGuestWorkspaces } from "@/lib/server/workspaces";
import { scheduledSlot } from "@/lib/schedule";
import { ApiError, jsonError } from "@/lib/server/http";
import { NATIVE_CRON_HEADERS, verifyNativeCronRequest } from "@/lib/server/scheduler-auth";
export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: Request) {
  try {
    const native = request.headers.has(NATIVE_CRON_HEADERS.signature)
      ? await verifyNativeCronRequest(request)
      : null;
    if (!native) {
      const audience = process.env.SCHEDULER_AUDIENCE;
      const serviceAccount = process.env.SCHEDULER_SERVICE_ACCOUNT_EMAIL;
      if (!audience || !serviceAccount)
        throw new ApiError(503, "Authenticated scheduling is not configured.");
      await verifyServiceIdentity(request, audience, serviceAccount);
    }
    // Use server receipt time, never an arbitrary caller-supplied slot key.
    const slot = scheduledSlot(new Date());
    if (!slot)
      return NextResponse.json({
        skipped: true,
        message: "Outside the configured Europe/Paris collection slots.",
      });
    const db = adminDb();
    if (native) {
      // The signature is short-lived; this durable receipt also rejects replay within its lifetime.
      const { error } = await db.from('scheduler_nonces').insert({ nonce: native.nonce, slot_key: slot });
      if (error?.code === '23505') return NextResponse.json({ skipped: true, message: 'This signed scheduler request was already received.' });
      if (error) throw new ApiError(503, 'The scheduler receipt could not be stored.');
    }
    const ownerId = process.env.OWNER_USER_ID?.trim();
    if (!ownerId) throw new ApiError(503, "The primary workspace must be configured before scheduled collection.");
    const owner = await assertActiveWorkspace(ownerId);
    if (owner.kind !== "owner") throw new ApiError(503, "The source collection target must be the primary owner.");
    const run = await collectJobs(ownerId, slot);
    let shared: { synchronised: number; failed: number } | { warning: string };
    try { shared = await syncActiveGuestCatalogues(slot); }
    catch { shared = { warning: "Source collection was recorded. Visitor synchronisation will retry on the next search." }; }
    // Cleanup is bounded and cannot turn a completed provider run into a replay.
    try { await purgeExpiredGuestWorkspaces(3); } catch { /* Retry cleanup at the next scheduled slot. */ }
    // Provider failures are recorded; do not replay a claimed slot and duplicate work.
    return NextResponse.json({ run, shared });
  } catch (error) {
    return jsonError(error);
  }
}
