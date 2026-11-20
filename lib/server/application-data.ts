import type { ApplicationDraft, CVProfile, Job, Preferences } from "../types";
import { DEFAULT_PREFERENCES } from "../types";
import { adminDb } from "./db";
import { ApiError } from "./http";
import type { MailAttachment } from "./gmail";

export async function latestVerifiedCV(
  ownerId: string,
): Promise<CVProfile & { storagePath: string }> {
  const { data, error } = await adminDb()
    .from("cvs")
    .select("*")
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new ApiError(500, "Could not load your CV.");
  if (!data || !data.verified)
    throw new ApiError(
      409,
      "Upload, review, and verify your latest CV before continuing.",
    );
  return {
    id: data.id,
    fileName: data.file_name,
    text: data.text,
    facts: data.facts,
    verified: data.verified,
    uploadedAt: data.created_at,
    storagePath: data.storage_path,
  };
}
export async function ownerJobRecord(
  ownerId: string,
  jobId: string,
): Promise<{ job: Job; updatedAt: string }> {
  const { data, error } = await adminDb()
    .from("jobs")
    .select("data,updated_at")
    .eq("id", jobId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (error || !data) throw new ApiError(404, "Job not found.");
  if (data.data.demo)
    throw new ApiError(
      400,
      "Demonstration listings cannot be used for real applications or AI evaluations.",
    );
  return { job: data.data as Job, updatedAt: data.updated_at };
}
export async function ownerJob(ownerId: string, jobId: string): Promise<Job> {
  return (await ownerJobRecord(ownerId, jobId)).job;
}
export async function ownerPreferences(ownerId: string): Promise<Preferences> {
  const { data, error } = await adminDb()
    .from("preferences")
    .select("data")
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (error) throw new ApiError(500, "Could not load search preferences.");
  return data?.data || DEFAULT_PREFERENCES;
}
export async function ownerDraft(ownerId: string, id: string) {
  const { data, error } = await adminDb()
    .from("applications")
    .select("*")
    .eq("id", id)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (error || !data) throw new ApiError(404, "Application draft not found.");
  return {
    row: data,
    draft: { ...data.data, status: data.status } as ApplicationDraft,
  };
}
export async function ownedAttachments(
  ownerId: string,
  paths: string[],
  download = false,
): Promise<MailAttachment[]> {
  if (!paths.length || paths.length > 5 || new Set(paths).size !== paths.length)
    throw new ApiError(
      400,
      "Select between one and five distinct CV attachments.",
    );
  const { data, error } = await adminDb()
    .from("cvs")
    .select("storage_path,file_name,verified")
    .eq("owner_id", ownerId)
    .eq("verified", true)
    .in("storage_path", paths)
    .order("created_at", { ascending: false });
  if (error || !data)
    throw new ApiError(
      400,
      "All attachments must be your reviewed, verified CV files.",
    );
  // Verification creates immutable metadata versions sharing the original object.
  const uniqueFiles = paths.map((path) =>
    data.find((cv) => cv.storage_path === path),
  );
  if (uniqueFiles.some((cv) => !cv))
    throw new ApiError(
      400,
      "All attachments must be your reviewed, verified CV files.",
    );
  if (!download) return [];
  const attachments: MailAttachment[] = [];
  let size = 0;
  for (const item of uniqueFiles) {
    const cv = item!;
    if (!cv.storage_path.startsWith(`${ownerId}/`))
      throw new ApiError(403, "Attachment access denied.");
    const result = await adminDb()
      .storage.from("cv-documents")
      .download(cv.storage_path);
    if (result.error || !result.data)
      throw new ApiError(500, "Could not retrieve an approved attachment.");
    size += result.data.size;
    if (size > 15_000_000)
      throw new ApiError(
        400,
        "The combined attachments exceed the sending limit.",
      );
    const extension = cv.file_name.split(".").pop()?.toLowerCase();
    const contentType =
      extension === "pdf"
        ? "application/pdf"
        : extension === "docx"
          ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          : "application/msword";
    attachments.push({
      fileName: cv.file_name,
      contentType,
      bytes: Buffer.from(await result.data.arrayBuffer()),
    });
  }
  return attachments;
}
