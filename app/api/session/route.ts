import { NextResponse } from "next/server";
import { databaseConfigured } from "@/lib/server/db";
import { requireOwner } from "@/lib/server/auth";
import { ApiError, jsonError } from "@/lib/server/http";

export async function GET() {
  if (!databaseConfigured())
    return NextResponse.json({ user: null, configured: false });
  try {
    return NextResponse.json({ user: await requireOwner(), configured: true });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401)
      return NextResponse.json({ user: null, configured: true });
    return jsonError(error);
  }
}
