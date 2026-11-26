import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { CVProfile } from "@/lib/types";
import { adminDb } from "@/lib/server/db";
import { requireOwner } from "@/lib/server/auth";
import { queueAllOwnerJobs } from "@/lib/server/evaluation-queue";
import { factsSupportedByText, MAX_CV_BYTES, parseCV } from "@/lib/server/cv";
import {
  ApiError,
  assertSameOrigin,
  jsonError,
  readJson,
} from "@/lib/server/http";

export const runtime = "nodejs";
export const maxDuration = 60;

const factList = z.array(z.string().trim().min(1).max(1000)).max(100);
const factsSchema = z.object({
  education: factList,
  experience: factList,
  skills: factList,
  languages: factList,
});

function profile(row: Record<string, unknown>): CVProfile {
  return {
    id: String(row.id),
    fileName: String(row.file_name),
    text: String(row.text),
    facts: row.facts as CVProfile["facts"],
    verified: Boolean(row.verified),
    uploadedAt: String(row.created_at),
  };
}

export async function GET() {
  try {
    const owner = await requireOwner();
    const { data, error } = await adminDb()
      .from("cvs")
      .select("id,file_name,text,facts,verified,created_at")
      .eq("owner_id", owner.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new ApiError(502, "Your CV could not be loaded.");
    return NextResponse.json({ cv: data ? profile(data) : null });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const owner = await requireOwner();
    if (
      Number(request.headers.get("content-length") || 0) >
      MAX_CV_BYTES + 32_000
    )
      throw new ApiError(413, "Choose a CV smaller than 4 MB.");
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File))
      throw new ApiError(400, "Choose a CV file first.");
    const parsed = await parseCV(file);
    const db = adminDb();
    const id = randomUUID();
    const path = `${owner.id}/${id}/${parsed.fileName}`;
    const { error: storageError } = await db.storage
      .from("cv-documents")
      .upload(path, parsed.bytes, {
        contentType: parsed.contentType,
        upsert: false,
      });
    if (storageError)
      throw new ApiError(
        502,
        "The original CV could not be stored privately. Check the cv-documents bucket.",
      );
    const record = {
      id,
      owner_id: owner.id,
      file_name: parsed.fileName,
      storage_path: path,
      text: parsed.text,
      facts: parsed.facts,
      verified: false,
    };
    const { data, error } = await db
      .from("cvs")
      .insert(record)
      .select("id,file_name,text,facts,verified,created_at")
      .single();
    if (error) {
      await db.storage.from("cv-documents").remove([path]);
      throw new ApiError(502, "The extracted CV could not be saved.");
    }
    let queuedEvaluations = 0;
    let evaluationWarning: string | undefined;
    try { queuedEvaluations = await queueAllOwnerJobs(owner.id); }
    catch (error) {
      evaluationWarning = error instanceof ApiError ? error.message : "Your CV was stored, but previous evaluations could not be reset. They remain hidden until the current CV is verified and reevaluated.";
    }
    return NextResponse.json(
      {
        cv: profile(data),
        queuedEvaluations,
        ...(evaluationWarning ? { warning: evaluationWarning } : {}),
        message:
          "Review the extracted text and facts before approving this CV for Gemini.",
      },
      { status: 201 },
    );
  } catch (error) {
    return jsonError(error);
  }
}

export async function PUT(request: Request) {
  try {
    assertSameOrigin(request);
    const owner = await requireOwner();
    const parsed = z
      .object({ id: z.uuid(), facts: factsSchema, verified: z.boolean() })
      .safeParse(await readJson(request, 100_000));
    if (!parsed.success)
      throw new ApiError(400, "Check the extracted CV facts and try again.");
    const db = adminDb();
    const { data: original, error: originalError } = await db
      .from("cvs")
      .select("*")
      .eq("owner_id", owner.id)
      .eq("id", parsed.data.id)
      .maybeSingle();
    if (originalError || !original)
      throw new ApiError(404, "CV version not found.");
    if (!factsSupportedByText(parsed.data.facts, original.text))
      throw new ApiError(
        400,
        "Each approved fact must be an excerpt supported by your uploaded CV. Update the source CV to add new information.",
      );
    if (
      parsed.data.verified &&
      !Object.values(parsed.data.facts).some((list) => list.length)
    )
      throw new ApiError(
        400,
        "Add at least one verified excerpt from your CV before approving it.",
      );
    // New version IDs invalidate cached evaluations. The source file and prior facts stay intact.
    const { data, error } = await db
      .from("cvs")
      .insert({
        id: randomUUID(),
        owner_id: owner.id,
        file_name: original.file_name,
        storage_path: original.storage_path,
        text: original.text,
        facts: parsed.data.facts,
        verified: parsed.data.verified,
      })
      .select("id,file_name,text,facts,verified,created_at")
      .single();
    if (error)
      throw new ApiError(502, "The reviewed CV version could not be saved.");
    let queuedEvaluations = 0;
    let evaluationWarning: string | undefined;
    try { queuedEvaluations = await queueAllOwnerJobs(owner.id); }
    catch (error) {
      evaluationWarning = error instanceof ApiError ? error.message : "The reviewed CV was saved, but reevaluation could not be queued. Check evaluation worker setup.";
    }
    return NextResponse.json({ cv: profile(data), queuedEvaluations, ...(evaluationWarning ? { warning: evaluationWarning } : {}) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const owner = await requireOwner();
    const parsed = z
      .object({ id: z.uuid(), confirmation: z.literal("DELETE") })
      .safeParse(await readJson(request, 1000));
    if (!parsed.success)
      throw new ApiError(
        400,
        "Explicitly confirm deletion of this original CV and all its reviewed versions.",
      );
    const db = adminDb();
    const { data: original, error: originalError } = await db
      .from("cvs")
      .select("storage_path")
      .eq("owner_id", owner.id)
      .eq("id", parsed.data.id)
      .maybeSingle();
    if (originalError)
      throw new ApiError(502, "The CV could not be checked before deletion.");
    if (!original || !original.storage_path.startsWith(`${owner.id}/`))
      throw new ApiError(404, "CV version not found in your workspace.");
    // Protect application history and in-flight sends. Metadata versions share one immutable object.
    const { count, error: referenceError } = await db
      .from("applications")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", owner.id)
      .contains("data", { attachmentPaths: [original.storage_path] });
    if (referenceError || count === null)
      throw new ApiError(
        502,
        "Application attachment references could not be checked. Nothing was deleted.",
      );
    if (count > 0)
      throw new ApiError(
        409,
        "This original CV is attached to an application. To preserve approval and application history, deletion is blocked. Remove its application records through a reviewed database cleanup before deleting this CV.",
      );
    const { error: storageError } = await db.storage
      .from("cv-documents")
      .remove([original.storage_path]);
    if (storageError)
      throw new ApiError(
        502,
        "The private CV file could not be deleted. Its metadata has been retained so you can retry.",
      );
    const { error: metadataError } = await db
      .from("cvs")
      .delete()
      .eq("owner_id", owner.id)
      .eq("storage_path", original.storage_path);
    if (metadataError)
      throw new ApiError(
        502,
        "The original file was removed, but CV metadata cleanup failed. Retry this deletion to finish cleanup.",
      );
    let evaluationWarning: string | undefined;
    try { await queueAllOwnerJobs(owner.id); }
    catch (error) {
      evaluationWarning = error instanceof ApiError ? error.message : "The CV was deleted, but reevaluation could not be queued. Previous evaluations remain hidden.";
    }
    const { data: remaining, error: remainingError } = await db
      .from("cvs")
      .select("id,file_name,text,facts,verified,created_at")
      .eq("owner_id", owner.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (remainingError)
      return NextResponse.json({
        deleted: true,
        cv: null,
        warning:
          "The CV was deleted. Refresh the profile to reload any other originals.",
      });
    return NextResponse.json({
      deleted: true,
      cv: remaining ? profile(remaining) : null,
      ...(evaluationWarning ? { warning: evaluationWarning } : {}),
    });
  } catch (error) {
    return jsonError(error);
  }
}
