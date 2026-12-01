import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { ApplicationDraft } from "@/lib/types";
import { requireWorkspaceUser } from "@/lib/server/auth";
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
    const owner = await requireWorkspaceUser();
    const parsed = z
      .object({ jobId: z.uuid(), language: z.enum(["en", "fr"]) })
      .safeParse(await readJson(request));
    if (!parsed.success)
      throw new ApiError(
        400,
        "Select a stored job and an English or French letter.",
      );
    if (owner.kind === "guest") {
      // Reopening a guest letter reuses its editable draft. A reviewed/sending
      // application is never overwritten by another generation request.
      const [existing, total] = await Promise.all([
        adminDb().from("applications").select("data,status")
          .eq("owner_id", owner.id).eq("job_id", parsed.data.jobId)
          .eq("data->>language", parsed.data.language).neq("status", "failed")
          .order("created_at", { ascending: false }).limit(1).maybeSingle(),
        adminDb().from("applications").select("id", { count: "exact", head: true }).eq("owner_id", owner.id),
      ]);
      if (existing.error || total.error) throw new ApiError(503, "Your private application drafts could not be checked. No AI request was made.");
      if (existing.data?.status === "draft") {
        return NextResponse.json({ draft: { ...existing.data.data, status: "draft" }, reused: true }, { headers: { "Cache-Control": "private, no-store" } });
      }
      if (existing.data) throw new ApiError(409, "An application in this language is already reviewed or submitted. Open the existing application instead of generating over it.");
      if ((total.count || 0) >= 30) throw new ApiError(409, "This guest workspace has reached its limit of 30 application drafts. Existing drafts remain available to review.");
    }
    const [cv, job, preferences] = await Promise.all([
      latestVerifiedCV(owner.id),
      ownerJob(owner.id, parsed.data.jobId),
      ownerPreferences(owner.id),
    ]);
    if (job.status === "expired")
      throw new ApiError(409, "This offer is confirmed closed.");
    const materials = await prepareMaterials(job, cv, parsed.data.language, preferences, owner.id);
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
    if (error) {
      if (owner.kind === "guest" && error.code === "P0001") throw new ApiError(409, "The guest application limit was reached while preparing this letter. Review an existing draft.");
      throw new ApiError(500, "Could not save the application draft.");
    }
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
