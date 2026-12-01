import { NextResponse } from "next/server";
import { databaseConfigured } from "@/lib/server/db";
import { requireWorkspaceUser } from "@/lib/server/auth";
import { ApiError, jsonError } from "@/lib/server/http";

export async function GET() {
  if (!databaseConfigured())
    return NextResponse.json({ user: null, configured: false }, { headers: { "Cache-Control": "no-store" } });
  try {
    return NextResponse.json({ user: await requireWorkspaceUser(), configured: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401)
      return NextResponse.json({ user: null, configured: true }, { headers: { "Cache-Control": "no-store" } });
    return jsonError(error);
  }
}
