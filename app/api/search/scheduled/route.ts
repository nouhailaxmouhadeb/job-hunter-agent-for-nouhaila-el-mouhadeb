import { NextResponse } from "next/server";
import { verifyServiceIdentity } from "@/lib/server/task-queue";
import { adminDb } from "@/lib/server/db";
import { collectJobs } from "@/lib/server/collector";
import { scheduledSlot } from "@/lib/schedule";
import { ApiError, jsonError } from "@/lib/server/http";
export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: Request) {
  try {
    const audience = process.env.SCHEDULER_AUDIENCE;
    const serviceAccount = process.env.SCHEDULER_SERVICE_ACCOUNT_EMAIL;
    if (!audience || !serviceAccount)
      throw new ApiError(503, "Authenticated scheduling is not configured.");
    await verifyServiceIdentity(request, audience, serviceAccount);
    // Use server receipt time, never an arbitrary caller-supplied slot key.
    const slot = scheduledSlot(new Date());
    if (!slot)
      return NextResponse.json({
        skipped: true,
        message: "Outside the configured Europe/Paris collection slots.",
      });
    const db = adminDb();
    const expectedEmail = process.env.OWNER_EMAIL?.trim().toLowerCase();
    let ownerId: string | undefined;
    for (let page = 1; page <= 10 && !ownerId; page++) {
      const { data, error } = await db.auth.admin.listUsers({
        page,
        perPage: 100,
      });
      if (error)
        throw new ApiError(500, "Could not resolve the workspace owner.");
      ownerId = data.users.find(
        (user) => user.email?.toLowerCase() === expectedEmail,
      )?.id;
      if (data.users.length < 100) break;
    }
    if (!ownerId)
      throw new ApiError(
        409,
        "The workspace owner must sign in once before scheduled collection.",
      );
    const run = await collectJobs(ownerId, slot);
    // Provider failures are recorded; do not replay a claimed slot and duplicate work.
    return NextResponse.json({ run });
  } catch (error) {
    return jsonError(error);
  }
}
