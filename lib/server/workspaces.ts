import "server-only";
import { adminDb } from "./db";
import { ApiError } from "./http";
import { activeGuestAccount, ownedDocumentPath, UUID_PATTERN, type WorkspaceAccount, type WorkspaceUser } from "../workspace-policy";

const accountFields = "user_id,kind,expires_at,deletion_started_at";

export async function touchGuestWorkspace(userId: string): Promise<WorkspaceAccount | null> {
  if (!UUID_PATTERN.test(userId)) return null;
  const { data, error } = await adminDb().rpc("touch_guest_workspace", { p_user_id: userId });
  if (error) throw new ApiError(503, "Private workspace access could not be checked. Please try again.");
  return data?.[0] || null;
}

// For authenticated server workers, never a substitute for checking browser
// credentials. No cookies and no visitor-supplied metadata are trusted here.
export async function assertActiveWorkspace(userId: string): Promise<WorkspaceUser> {
  if (!UUID_PATTERN.test(userId)) throw new ApiError(403, "A registered workspace is required.");
  if (userId === process.env.OWNER_USER_ID?.trim() && process.env.OWNER_EMAIL)
    return { id: userId, email: process.env.OWNER_EMAIL.trim(), kind: "owner", expiresAt: null };
  const { data, error } = await adminDb().from("workspace_accounts").select(accountFields).eq("user_id", userId).maybeSingle();
  if (error) throw new ApiError(503, "Private workspace access could not be checked.");
  if (!activeGuestAccount(data, userId)) throw new ApiError(403, "This guest workspace is no longer active.");
  return { id: userId, email: null, kind: "guest", expiresAt: data!.expires_at };
}

export async function deleteGuestWorkspace(userId: string, expiredOnly = false) {
  if (!UUID_PATTERN.test(userId) || userId === process.env.OWNER_USER_ID?.trim())
    throw new ApiError(403, "Only a private guest workspace can be deleted here.");
  const db = adminDb();
  const { data: identity, error: identityError } = await db.auth.admin.getUserById(userId);
  // Email is mutable through GoTrue's own account API. Cleanup relies on the
  // server-only marker and registered guest row, so changing an address cannot
  // prevent retention cleanup or permanently consume the pilot's capacity.
  if (identityError || identity.user?.id !== userId || identity.user.app_metadata?.workspace_kind !== "guest")
    throw new ApiError(403, "Only a managed guest workspace can be deleted here.");
  const { data: claimed, error: claimError } = await db.rpc("claim_guest_workspace_deletion", { p_user_id: userId, p_expired_only: expiredOnly });
  if (claimError) throw new ApiError(502, "The guest workspace could not be locked for deletion.");
  if (!claimed) return false;
  const { data: documents, error: documentsError } = await db.from("cvs").select("storage_path").eq("owner_id", userId).limit(101);
  if (documentsError || (documents?.length || 0) > 100) throw new ApiError(502, "The guest documents could not be safely checked for deletion.");
  const paths = new Set<string>();
  for (const document of documents || []) {
    if (!ownedDocumentPath(userId, document.storage_path)) throw new ApiError(502, "A guest document path could not be safely checked.");
    paths.add(document.storage_path);
  }
  // Bounded orphan cleanup stays under this exact guest UUID. Draft attachments
  // reference these same files; their database rows cascade with the Auth user.
  const { data: folders, error: folderError } = await db.storage.from("cv-documents").list(userId, { limit: 21 });
  if (folderError) throw new ApiError(502, "The guest storage could not be safely checked for deletion.");
  const moreOrphanFolders = (folders?.length || 0) > 20;
  for (const folder of (folders || []).slice(0, 20)) {
    if (folder.id || !UUID_PATTERN.test(folder.name)) throw new ApiError(502, "An unexpected guest storage path was found.");
    const { data: files, error } = await db.storage.from("cv-documents").list(`${userId}/${folder.name}`, { limit: 6 });
    if (error || (files?.length || 0) > 5) throw new ApiError(502, "The guest storage could not be safely checked for deletion.");
    for (const file of files || []) {
      const path = `${userId}/${folder.name}/${file.name}`;
      if (!file.id || !ownedDocumentPath(userId, path)) throw new ApiError(502, "An unexpected guest document was found.");
      paths.add(path);
    }
  }
  if (paths.size) {
    const { error } = await db.storage.from("cv-documents").remove([...paths]);
    if (error) throw new ApiError(502, "The guest files could not be deleted. Try again shortly.");
  }
  // If many interrupted uploads left orphan folders, remove at most twenty in
  // one run and leave the locked account for the next bounded cleanup pass.
  if (moreOrphanFolders) return false;
  const { error } = await db.auth.admin.deleteUser(userId);
  if (error) throw new ApiError(502, "The guest account could not be deleted. Try again shortly.");
  return true;
}

export async function purgeExpiredGuestWorkspaces(limit = 3) {
  const boundedLimit = Math.max(0, Math.min(Number.isFinite(limit) ? Math.trunc(limit) : 3, 5));
  if (!boundedLimit) return { deleted: 0, failed: 0 };
  const { data, error } = await adminDb().from("workspace_accounts").select("user_id")
    .eq("kind", "guest").lte("expires_at", new Date().toISOString()).order("expires_at").limit(boundedLimit);
  if (error) throw new ApiError(502, "Expired guest cleanup could not be checked.");
  let deleted = 0;
  let failed = 0;
  for (const row of data || []) {
    try { if (await deleteGuestWorkspace(row.user_id, true)) deleted++; }
    catch { failed++; }
  }
  return { deleted, failed };
}
