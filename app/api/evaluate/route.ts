import { NextResponse } from "next/server";
import { z } from "zod";
import { requireOwner } from "@/lib/server/auth";
import {
  ApiError,
  assertSameOrigin,
  jsonError,
  readJson,
} from "@/lib/server/http";
import { evaluateStoredJob } from "@/lib/server/evaluations";
export const runtime = "nodejs";
export const maxDuration = 120;
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const owner = await requireOwner();
    const parsed = z
      .object({ jobId: z.uuid() })
      .safeParse(await readJson(request));
    if (!parsed.success)
      throw new ApiError(400, "Select a real stored job for evaluation.");
    return NextResponse.json({
      evaluation: await evaluateStoredJob(owner.id, parsed.data.jobId),
    });
  } catch (error) {
    return jsonError(error);
  }
}
