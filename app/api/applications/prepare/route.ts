import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { ApplicationDraft } from "@/lib/types";
import { requireOwner } from "@/lib/server/auth";
import { adminDb } from "@/lib/server/db";
import {
  ApiError,
  assertSameOrigin,
  jsonError,
  readJson,
} from "@/lib/server/http";
import { latestVerifiedCV, ownerJob, ownerPreferences } from "@/lib/server/application-data";
import { prepareMaterials } from "@/lib/server/gemini";
export const runtime = "nodejs";
export const maxDuration = 120;
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const owner = await requireOwner();
    const parsed = z
      .object({ jobId: z.uuid(), language: z.enum(["en", "fr"]) })
      .safeParse(await readJson(request));
    if (!parsed.success)
      throw new ApiError(
        400,
        "Select a stored job and an English or French letter.",
      );
    const [cv, job, preferences] = await Promise.all([
      latestVerifiedCV(owner.id),
      ownerJob(owner.id, parsed.data.jobId),
      ownerPreferences(owner.id),
    ]);
    if (job.status === "expired")
      throw new ApiError(409, "This offer is confirmed closed.");
    const materials = await prepareMaterials(job, cv, parsed.data.language, preferences);
    const draft: ApplicationDraft = {
      id: randomUUID(),
      jobId: job.id,
      language: parsed.data.language,
      ...materials,
      recipient: "",
      recipientSource: "",
      attachmentPaths: [cv.storagePath],
      status: "draft",
      createdAt: new Date().toISOString(),
    };
    const { error } = await adminDb()
      .from("applications")
      .insert({
        id: draft.id,
        owner_id: owner.id,
        job_id: job.id,
        data: draft,
        status: draft.status,
      });
    if (error) throw new ApiError(500, "Could not save the application draft.");
    await adminDb()
      .from("saved_jobs")
      .upsert(
        { owner_id: owner.id, job_id: job.id, status: "preparing" },
        { onConflict: "owner_id,job_id" },
      );
    return NextResponse.json({ draft });
  } catch (error) {
    return jsonError(error);
  }
}
