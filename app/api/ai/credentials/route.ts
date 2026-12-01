import { NextResponse } from "next/server";
import { z } from "zod";
import { requireWorkspaceUser } from "@/lib/server/auth";
import { deleteGeminiKey, googleApiKeySchema, saveGeminiKey } from "@/lib/server/ai-credentials";
import { ApiError, assertSameOrigin, jsonError, readJson } from "@/lib/server/http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const owner = await requireWorkspaceUser();
    const parsed = z.object({ apiKey: googleApiKeySchema }).strict().safeParse(await readJson(request, 2048));
    if (!parsed.success) throw new ApiError(400, "Enter a valid Google AI Studio API key.");
    await saveGeminiKey(owner.id, parsed.data.apiKey);
    return NextResponse.json({
      hasOwnerKey: true,
      hasWorkspaceKey: true,
      message: "Your Google key was encrypted and saved privately. Direct Gemini is now selected. Test the connection before evaluating your CV.",
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return jsonError(error); }
}

export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const owner = await requireWorkspaceUser();
    await deleteGeminiKey(owner.id);
    return NextResponse.json({
      hasOwnerKey: false,
      hasWorkspaceKey: false,
      message: owner.kind === "guest"
        ? "Your private Google key was removed. Add your own key again before using AI evaluations. No other workspace connection is available to this space."
        : "The private Google key was removed. The server's configured provider is selected again; test access before resuming evaluations.",
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return jsonError(error); }
}
