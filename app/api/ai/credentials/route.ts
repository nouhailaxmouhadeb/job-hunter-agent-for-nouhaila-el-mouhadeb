import { NextResponse } from "next/server";
import { z } from "zod";
import { requireOwner } from "@/lib/server/auth";
import { deleteGeminiKey, googleApiKeySchema, saveGeminiKey } from "@/lib/server/ai-credentials";
import { ApiError, assertSameOrigin, jsonError, readJson } from "@/lib/server/http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const owner = await requireOwner();
    const parsed = z.object({ apiKey: googleApiKeySchema }).strict().safeParse(await readJson(request, 2048));
    if (!parsed.success) throw new ApiError(400, "Enter a valid Google AI Studio API key.");
    await saveGeminiKey(owner.id, parsed.data.apiKey);
    return NextResponse.json({
      hasOwnerKey: true,
      message: "Your Google key was encrypted and saved privately. Direct Gemini is now selected. Test the connection before evaluating your CV.",
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return jsonError(error); }
}

export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const owner = await requireOwner();
    await deleteGeminiKey(owner.id);
    return NextResponse.json({
      hasOwnerKey: false,
      message: "The private Google key was removed. The server's configured provider is selected again; test access before resuming evaluations.",
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return jsonError(error); }
}
