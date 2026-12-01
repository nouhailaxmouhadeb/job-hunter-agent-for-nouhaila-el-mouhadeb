import { NextResponse } from "next/server";
import { requireWorkspaceUser } from "@/lib/server/auth";
import { assertSameOrigin, jsonError } from "@/lib/server/http";
import { resolvedGeminiConfiguration } from "@/lib/server/ai-config";
import { generateJSON } from "@/lib/server/gemini";
import { z } from "zod";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function GET() {
  try {
    const workspace = await requireWorkspaceUser();
    return NextResponse.json({
      ...await resolvedGeminiConfiguration(workspace.id),
      liveChecked: false,
      notice: "Configuration only. This endpoint does not send CV data or confirm available credits/model access.",
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return jsonError(error); }
}

/** A deliberate workspace-only connectivity check; no CV or job content is sent. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const workspace = await requireWorkspaceUser();
    await generateJSON(
      'Return exactly {"ready":true} for this synthetic connectivity check. No candidate assessment is requested.',
      { purpose: "synthetic-readiness-check", candidateDataIncluded: false },
      z.object({ ready: z.literal(true) }),
      { maxOutputTokens: 128, credentialWorkspaceId: workspace.id },
    );
    return NextResponse.json({
      ...await resolvedGeminiConfiguration(workspace.id),
      liveChecked: true,
      checkedAt: new Date().toISOString(),
      notice: "A synthetic request succeeded. No CV or job content was sent. Available credits may change after this check.",
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return jsonError(error); }
}
