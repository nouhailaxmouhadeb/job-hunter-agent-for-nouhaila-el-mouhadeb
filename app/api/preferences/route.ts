import { NextResponse } from "next/server";
import { z } from "zod";
import { DEFAULT_PREFERENCES } from "@/lib/types";
import { adminDb } from "@/lib/server/db";
import { requireOwner } from "@/lib/server/auth";
import { queueAllOwnerJobs } from "@/lib/server/evaluation-queue";
import {
  ApiError,
  assertSameOrigin,
  jsonError,
  readJson,
} from "@/lib/server/http";

const schema = z.object({
  locations: z.array(z.string().trim().min(1).max(80)).min(1).max(10),
  roles: z.array(z.string().trim().min(1).max(100)).min(1).max(20),
  sectors: z.array(z.string().trim().min(1).max(100)).max(20),
  startDate: z.iso.date(),
  durationMonths: z.number().int().min(1).max(24),
  language: z.enum(["en", "fr"]),
  minScore: z.number().min(1).max(10),
});

export async function GET() {
  try {
    const owner = await requireOwner();
    const { data, error } = await adminDb()
      .from("preferences")
      .select("data")
      .eq("owner_id", owner.id)
      .maybeSingle();
    if (error) throw new ApiError(502, "Preferences could not be loaded.");
    return NextResponse.json({
      preferences: data?.data || DEFAULT_PREFERENCES,
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PUT(request: Request) {
  try {
    assertSameOrigin(request);
    const owner = await requireOwner();
    const body = await readJson(request);
    const parsed = schema.safeParse(
      (body as { preferences?: unknown })?.preferences ?? body,
    );
    if (!parsed.success)
      throw new ApiError(400, "Check the search preferences and try again.");
    const db = adminDb();
    const { data: previous, error: previousError } = await db.from("preferences").select("data").eq("owner_id", owner.id).maybeSingle();
    if (previousError) throw new ApiError(502, "Preferences could not be checked before saving.");
    // jsonb reorders object keys; compare validated shapes rather than wire key order.
    const previousParsed = schema.safeParse(previous?.data || DEFAULT_PREFERENCES);
    const changed = !previousParsed.success || JSON.stringify(previousParsed.data) !== JSON.stringify(parsed.data);
    const { error } = await db
      .from("preferences")
      .upsert({
        owner_id: owner.id,
        data: parsed.data,
        updated_at: new Date().toISOString(),
      });
    if (error) throw new ApiError(502, "Preferences could not be saved.");
    let queuedEvaluations = 0;
    let evaluationWarning: string | undefined;
    if (changed) {
      try { queuedEvaluations = await queueAllOwnerJobs(owner.id); }
      catch (error) {
        evaluationWarning = error instanceof ApiError ? error.message : "Preferences were saved, but reevaluation could not be queued. Check evaluation worker setup.";
      }
    }
    return NextResponse.json({ preferences: parsed.data, queuedEvaluations, ...(evaluationWarning ? { warning: evaluationWarning } : {}) });
  } catch (error) {
    return jsonError(error);
  }
}
