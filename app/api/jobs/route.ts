import { NextResponse } from "next/server";
import { adminDb } from "@/lib/server/db";
import { requireOwner } from "@/lib/server/auth";
import { ApiError, jsonError } from "@/lib/server/http";
import { DEFAULT_PREFERENCES, type CVProfile, type Job } from "@/lib/types";
import { withCurrentEvaluation } from "@/lib/server/evaluation-visibility";

export async function GET() {
  try {
    const owner = await requireOwner();
    const db = adminDb();
    const [jobsResult, cvResult, preferencesResult] = await Promise.all([
      db.from("jobs").select("id,data").eq("owner_id", owner.id)
        .order("created_at", { ascending: false }).limit(500),
      db.from("cvs").select("id,file_name,text,facts,verified,created_at").eq("owner_id", owner.id)
        .order("created_at", { ascending: false }).limit(1).maybeSingle(),
      db.from("preferences").select("data").eq("owner_id", owner.id).maybeSingle(),
    ]);
    if (jobsResult.error || cvResult.error || preferencesResult.error)
      throw new ApiError(
        502,
        "Jobs could not be loaded. Check the database migration.",
      );
    const row = cvResult.data;
    const cv: CVProfile | null = row ? {
      id: row.id, fileName: row.file_name, text: row.text, facts: row.facts,
      verified: row.verified, uploadedAt: row.created_at,
    } : null;
    return NextResponse.json({
      jobs: (jobsResult.data || []).map(row => withCurrentEvaluation(
        { ...row.data, id: row.id } as Job, cv, preferencesResult.data?.data || DEFAULT_PREFERENCES,
      )),
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return jsonError(error);
  }
}
