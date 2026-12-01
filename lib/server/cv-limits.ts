import "server-only";
import { adminDb } from "@/lib/server/db";
import { ApiError } from "@/lib/server/http";

export async function reserveCVOperation(userId: string, kind: "upload" | "review") {
  const { data, error } = await adminDb().rpc("reserve_workspace_cv_operation", { p_user_id: userId, p_kind: kind });
  if (error || typeof data !== "string") {
    const message = error?.message || "";
    if (message.includes("cv_original_limit")) throw new ApiError(409, "Guest workspaces can store two original CVs. Delete an unused original before uploading another.");
    if (message.includes("cv_version_limit")) throw new ApiError(409, "This guest workspace has reached its limit of 20 CV versions. Download your materials before deleting and restarting the workspace.");
    if (message.includes("cv_rate_limit")) throw new ApiError(429, "Too many CV updates. Please try again later.");
    if (message.includes("workspace_inactive")) throw new ApiError(403, "This workspace has expired. Start a new private workspace.");
    throw new ApiError(503, "Private CV storage limits could not be checked. Please try again.");
  }
  return data;
}

export async function finishCVOperation(userId: string, id: string, completed: boolean) {
  // An inserted CV with this claim ID is counted even if this best-effort update fails.
  try {
    await adminDb().from("workspace_cv_claims").update({ state: completed ? "completed" : "released" }).eq("owner_id", userId).eq("id", id);
  } catch { /* The short-lived reservation expires automatically. */ }
}
