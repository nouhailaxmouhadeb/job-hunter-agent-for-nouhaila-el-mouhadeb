import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/server/auth";
import { adminDb } from "@/lib/server/db";
import { ApiError, jsonError } from "@/lib/server/http";
export async function GET() {
  try {
    const owner = await requireOwner();
    const { data, error } = await adminDb()
      .from("applications")
      .select("data,status")
      .eq("owner_id", owner.id)
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw new ApiError(500, "Could not load application drafts.");
    return NextResponse.json({
      drafts: (data || []).map((row) => ({ ...row.data, status: row.status })),
    });
  } catch (error) {
    return jsonError(error);
  }
}
