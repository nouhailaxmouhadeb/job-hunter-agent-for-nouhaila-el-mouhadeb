import { NextResponse } from "next/server";
import { z } from "zod";
import { adminDb } from "@/lib/server/db";
import { requireOwner } from "@/lib/server/auth";
import {
  ApiError,
  assertSameOrigin,
  jsonError,
  readJson,
} from "@/lib/server/http";

export async function GET() {
  try {
    const owner = await requireOwner();
    const { data, error } = await adminDb()
      .from("saved_jobs")
      .select("job_id,status")
      .eq("owner_id", owner.id);
    if (error) throw new ApiError(502, "Saved jobs could not be loaded.");
    return NextResponse.json({
      saved: Object.fromEntries(
        (data || []).map((row) => [row.job_id, row.status]),
      ),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PUT(request: Request) {
  try {
    assertSameOrigin(request);
    const owner = await requireOwner();
    const parsed = z
      .object({
        jobId: z.uuid(),
        status: z
          .enum([
            "saved",
            "preparing",
            "applied",
            "interviewing",
            "rejected",
            "offer",
          ])
          .nullable(),
      })
      .safeParse(await readJson(request, 1000));
    if (!parsed.success)
      throw new ApiError(400, "Invalid saved job or application status.");
    const db = adminDb();
    const { data: job, error: jobError } = await db
      .from("jobs")
      .select("id")
      .eq("id", parsed.data.jobId)
      .eq("owner_id", owner.id)
      .maybeSingle();
    if (jobError || !job)
      throw new ApiError(404, "Job not found in your workspace.");
    const { error } =
      parsed.data.status === null
        ? await db
            .from("saved_jobs")
            .delete()
            .eq("owner_id", owner.id)
            .eq("job_id", parsed.data.jobId)
        : await db
            .from("saved_jobs")
            .upsert(
              {
                owner_id: owner.id,
                job_id: parsed.data.jobId,
                status: parsed.data.status,
                updated_at: new Date().toISOString(),
              },
              { onConflict: "owner_id,job_id" },
            );
    if (error) throw new ApiError(502, "The job status could not be saved.");
    return NextResponse.json({ saved: true });
  } catch (error) {
    return jsonError(error);
  }
}
