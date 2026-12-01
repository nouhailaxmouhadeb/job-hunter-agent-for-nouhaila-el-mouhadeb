import { NextResponse } from "next/server";
import { requirePrimaryOwner } from "@/lib/server/auth";
import { adminDb } from "@/lib/server/db";
import { ApiError, assertSameOrigin, jsonError } from "@/lib/server/http";
import { ownerDraft, ownedAttachments } from "@/lib/server/application-data";
import {
  APPROVAL_TTL_MS,
  draftHash,
  newApprovalToken,
  tokenHash,
  validateDraftForSend,
} from "@/lib/approval";
import { gmailAccessToken } from "@/lib/server/gmail";
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const owner = await requirePrimaryOwner(),
      { id } = await context.params;
    const { row, draft } = await ownerDraft(owner.id, id);
    if (!["draft", "approved", "failed"].includes(draft.status))
      throw new ApiError(409, "This application cannot be approved again.");
    try {
      validateDraftForSend(draft);
    } catch (error) {
      throw new ApiError(400, (error as Error).message);
    }
    await ownedAttachments(owner.id, draft.attachmentPaths);
    await gmailAccessToken(owner.id); // Fail before granting approval when Gmail is disconnected.
    const approvalToken = newApprovalToken(),
      hash = draftHash(draft),
      db = adminDb();
    // A new explicit approval replaces all earlier unconsumed tokens for this draft.
    const { error: invalidateError } = await db
      .from("approvals")
      .update({ expires_at: new Date().toISOString() })
      .eq("owner_id", owner.id)
      .eq("application_id", id)
      .is("consumed_at", null);
    if (invalidateError)
      throw new ApiError(500, "Could not invalidate the previous approval.");
    const { data: approval, error: insertError } = await db
      .from("approvals")
      .insert({
        owner_id: owner.id,
        application_id: id,
        content_hash: hash,
        token_hash: tokenHash(approvalToken),
        expires_at: new Date(Date.now() + APPROVAL_TTL_MS).toISOString(),
      })
      .select("id")
      .single();
    if (insertError)
      throw new ApiError(500, "Could not create a secure approval.");
    const approvedDraft = {
      ...draft,
      status: "approved" as const,
      approvedHash: hash,
    };
    const { data: updated, error } = await db
      .from("applications")
      .update({
        data: approvedDraft,
        status: "approved",
        approval_hash: hash,
        approved_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("owner_id", owner.id)
      .eq("updated_at", row.updated_at)
      .in("status", ["draft", "approved", "failed"])
      .select("id")
      .maybeSingle();
    if (error || !updated) {
      await db
        .from("approvals")
        .delete()
        .eq("id", approval.id)
        .eq("owner_id", owner.id);
      throw new ApiError(
        409,
        "The draft changed during approval. Review it again.",
      );
    }
    return NextResponse.json({
      draft: approvedDraft,
      approvalToken,
      expiresInSeconds: APPROVAL_TTL_MS / 1000,
    });
  } catch (error) {
    return jsonError(error);
  }
}
