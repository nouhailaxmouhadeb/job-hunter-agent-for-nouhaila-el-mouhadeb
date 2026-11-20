import { NextResponse } from "next/server";
import { z } from "zod";
import { adminDb } from "@/lib/server/db";
import { evaluateStoredJob } from "@/lib/server/evaluations";
import { verifyServiceIdentity } from "@/lib/server/task-queue";
import { ApiError, jsonError, readJson } from "@/lib/server/http";
export const runtime = "nodejs";
export const maxDuration = 180;
const schema = z.object({ ownerId: z.uuid(), jobId: z.uuid() });
export async function POST(request: Request) {
  try {
    await verifyServiceIdentity(
      request,
      process.env.TASKS_AUDIENCE,
      process.env.TASKS_SERVICE_ACCOUNT_EMAIL,
    );
    const parsed = schema.safeParse(await readJson(request, 2000));
    if (!parsed.success) throw new ApiError(400, "Invalid evaluation task.");
    const {
      data: { user },
      error: ownerError,
    } = await adminDb().auth.admin.getUserById(parsed.data.ownerId);
    if (
      ownerError ||
      user?.email?.toLowerCase() !==
        process.env.OWNER_EMAIL?.trim().toLowerCase()
    )
      throw new ApiError(
        403,
        "The evaluation target is not the workspace owner.",
      );
    const evaluation = await evaluateStoredJob(
      parsed.data.ownerId,
      parsed.data.jobId,
    );
    return NextResponse.json({ evaluation });
  } catch (error) {
    if (error instanceof ApiError && [400, 404, 409].includes(error.status)) {
      // Permanent preconditions (for example no verified CV) are acknowledged rather than retried indefinitely.
      return NextResponse.json({ skipped: true, message: error.message });
    }
    return jsonError(error);
  }
}
