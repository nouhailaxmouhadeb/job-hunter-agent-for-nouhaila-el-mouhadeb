import { NextResponse } from "next/server";
import { isPublicAutomatedPosting, publicPosting, publicSearchRun } from "@/lib/public-discovery";
import { getSourceDefinitions } from "@/lib/sources";
import { databaseConfigured, adminDb } from "@/lib/server/db";
import { ApiError, jsonError } from "@/lib/server/http";
import type { Job } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const ownerId = process.env.OWNER_USER_ID;
    if (!databaseConfigured() || !ownerId || !/^[0-9a-f-]{36}$/i.test(ownerId)) {
      throw new ApiError(503, "The live job feed is not connected yet.");
    }
    const db = adminDb();
    const [postings, history] = await Promise.all([
      db.from("jobs").select("id,data").eq("owner_id", ownerId).order("created_at", { ascending: false }).limit(300),
      db.from("search_runs").select("id,source,status,found,added,started_at,completed_at")
        .eq("owner_id", ownerId).order("started_at", { ascending: false }).limit(36),
    ]);
    if (postings.error || history.error) throw new ApiError(502, "The live job feed could not be loaded. Please try again.");
    const jobs = (postings.data ?? [])
      .filter((row) => row.data && isPublicAutomatedPosting(row.data as Job))
      .map((row) => publicPosting(row.id, row.data as Job));
    const runs = (history.data ?? []).map(publicSearchRun).filter((run) => run !== null);
    return NextResponse.json({
      jobs,
      runs,
      sources: getSourceDefinitions(),
      lastSearchAt: runs.find((run) => run.source === "All sources" && run.completedAt)?.completedAt ?? null,
      privateWorkspace: true,
    }, { headers: { "Cache-Control": "public, max-age=30, s-maxage=60, stale-while-revalidate=60" } });
  } catch (error) { return jsonError(error); }
}
