import { NextResponse } from "next/server";
import { requireWorkspaceUser } from "@/lib/server/auth";
import { collectJobs } from "@/lib/server/collector";
import { syncSharedCatalogue } from "@/lib/server/shared-catalogue";
import { assertSameOrigin, jsonError } from "@/lib/server/http";
export const runtime = "nodejs";
export const maxDuration = 300;
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const owner = await requireWorkspaceUser();
    // A minute-level claim also prevents accidental double-clicks from doubling API traffic.
    const minute = new Date().toISOString().slice(0, 16);
    // Visitors reuse one five-minute sync claim to bound shared database writes.
    const guestSlot = new Date(Math.floor(Date.now() / 300_000) * 300_000).toISOString().slice(0, 16);
    const run = owner.kind === "guest"
      ? await syncSharedCatalogue(owner.id, `shared:manual:${guestSlot}`)
      : await collectJobs(owner.id, `manual:${minute}`);
    return NextResponse.json(
      { run },
      { status: run.status === "failed" ? 502 : 200 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
