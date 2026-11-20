import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/server/auth";
import { adminDb } from "@/lib/server/db";
import { fromRunRow } from "@/lib/server/collector";
import { ApiError, jsonError } from "@/lib/server/http";
export async function GET() {
  try {
    const owner = await requireOwner();
    const { data, error } = await adminDb()
      .from("search_runs")
      .select("*")
      .eq("owner_id", owner.id)
      .order("started_at", { ascending: false })
      .limit(100);
    if (error) throw new ApiError(500, "Search history could not be loaded.");
    return NextResponse.json(
      { runs: (data ?? []).map(fromRunRow) },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return jsonError(error);
  }
}
