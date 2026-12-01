import "server-only";
import { adminDb } from "./db";
import { ApiError } from "./http";
import { fromRunRow } from "./collector";
import { DEFAULT_AUTOMATED_SOURCES } from "../sources";
import { prepareSharedCatalogue, SHARED_CATALOGUE_LIMIT, type SharedCatalogueRow } from "../shared-catalogue";
import type { Job, SearchRun } from "../types";

function masterWorkspaceId(): string {
  const id = process.env.OWNER_USER_ID?.trim();
  if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))
    throw new ApiError(503, "The shared job catalogue has not been configured.");
  return id;
}

async function catalogueSnapshot(): Promise<{ rows: SharedCatalogueRow[]; checkedAt: string | null }> {
  const db = adminDb();
  const masterId = masterWorkspaceId();
  const [jobs, history] = await Promise.all([
    db.from("jobs").select("id,canonical_key,data").eq("owner_id", masterId)
      .in("data->>source", DEFAULT_AUTOMATED_SOURCES).eq("data->>demo", "false")
      .order("created_at", { ascending: false }).limit(SHARED_CATALOGUE_LIMIT),
    db.from("search_runs").select("completed_at").eq("owner_id", masterId)
      .eq("source", "All sources").in("status", ["completed", "partial"])
      .order("started_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (jobs.error || history.error) throw new ApiError(503, "The shared job catalogue could not be loaded. Existing private results were preserved.");
  return { rows: prepareSharedCatalogue((jobs.data ?? []) as { id: string; canonical_key: string; data: Job }[]), checkedAt: history.data?.completed_at ?? null };
}

async function applySnapshot(userId: string, snapshot: Awaited<ReturnType<typeof catalogueSnapshot>>, slot: string): Promise<SearchRun & { duplicate?: boolean }> {
  if (userId === masterWorkspaceId()) throw new ApiError(403, "The master catalogue cannot be replaced by a visitor synchronisation.");
  const { data, error } = await adminDb().rpc("sync_guest_job_catalogue", {
    p_user_id: userId, p_rows: snapshot.rows, p_slot: slot, p_source_checked_at: snapshot.checkedAt,
  });
  if (error || !data?.run) throw new ApiError(503, "The shared jobs could not be synchronised. Your private CV and saved applications were preserved.");
  return { ...fromRunRow(data.run), ...(data.duplicate ? { duplicate: true } : {}) };
}

/** Identity is supplied by the verified server session, never by request JSON. */
export async function syncSharedCatalogue(userId: string, slot = `shared:${new Date().toISOString().slice(0, 16)}`): Promise<SearchRun & { duplicate?: boolean }> {
  return applySnapshot(userId, await catalogueSnapshot(), slot);
}

/** One source fetch serves up to 50 active workspaces; provider traffic is not multiplied. */
export async function syncActiveGuestCatalogues(slot: string): Promise<{ synchronised: number; failed: number }> {
  const { data, error } = await adminDb().from("workspace_accounts").select("user_id")
    .eq("kind", "guest").is("deletion_started_at", null).gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: true }).limit(50);
  if (error) throw new ApiError(503, "Active visitor workspaces could not be checked.");
  if (!data?.length) return { synchronised: 0, failed: 0 };
  const snapshot = await catalogueSnapshot();
  let synchronised = 0, failed = 0, next = 0;
  async function worker() {
    for (;;) {
      const workspace = data?.[next++];
      if (!workspace) return;
      try { await applySnapshot(workspace.user_id, snapshot, `shared:${slot}`); synchronised++; }
      catch { failed++; }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  return { synchronised, failed };
}
