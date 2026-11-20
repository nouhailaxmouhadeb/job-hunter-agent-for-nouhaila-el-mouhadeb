import { NextResponse } from "next/server";
import { adminDb } from "@/lib/server/db";
import { requireOwner } from "@/lib/server/auth";
import { ApiError, jsonError } from "@/lib/server/http";

export async function GET() {
  try {
    const owner = await requireOwner();
    const { data, error } = await adminDb()
      .from("jobs")
      .select("id,data")
      .eq("owner_id", owner.id)
      .order("created_at", { ascending: false })
      .limit(500);
    if (error)
      throw new ApiError(
        502,
        "Jobs could not be loaded. Check the database migration.",
      );
    return NextResponse.json({
      jobs: (data || []).map((row) => ({ ...row.data, id: row.id })),
    });
  } catch (error) {
    return jsonError(error);
  }
}
