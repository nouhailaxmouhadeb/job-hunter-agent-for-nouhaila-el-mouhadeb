import { NextResponse } from "next/server";
import { z } from "zod";
import { DEFAULT_PREFERENCES } from "@/lib/types";
import { adminDb } from "@/lib/server/db";
import { requireOwner } from "@/lib/server/auth";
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
    const { error } = await adminDb()
      .from("preferences")
      .upsert({
        owner_id: owner.id,
        data: parsed.data,
        updated_at: new Date().toISOString(),
      });
    if (error) throw new ApiError(502, "Preferences could not be saved.");
    return NextResponse.json({ preferences: parsed.data });
  } catch (error) {
    return jsonError(error);
  }
}
