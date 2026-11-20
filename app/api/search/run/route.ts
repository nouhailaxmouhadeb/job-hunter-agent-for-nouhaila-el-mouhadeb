import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/server/auth";
import { collectJobs } from "@/lib/server/collector";
import { assertSameOrigin, jsonError } from "@/lib/server/http";
export const runtime = "nodejs";
export const maxDuration = 300;
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const owner = await requireOwner();
    // A minute-level claim also prevents accidental double-clicks from doubling API traffic.
    const minute = new Date().toISOString().slice(0, 16);
    const run = await collectJobs(owner.id, `manual:${minute}`);
    return NextResponse.json(
      { run },
      { status: run.status === "failed" ? 502 : 200 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
