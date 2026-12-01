import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePrimaryOwner } from "@/lib/server/auth";
import { adminDb } from "@/lib/server/db";
import {
  ApiError,
  assertSameOrigin,
  jsonError,
  readJson,
} from "@/lib/server/http";
import { ownerDraft, ownedAttachments } from "@/lib/server/application-data";
import { draftHash, tokenHash, validateDraftForSend } from "@/lib/approval";
import { gmailAccessToken, sendApprovedEmail } from "@/lib/server/gmail";
export const runtime = "nodejs";
export const maxDuration = 120;
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const owner = await requirePrimaryOwner(),
      { id } = await context.params;
    const parsed = z
      .object({ approvalToken: z.string().min(32).max(100) })
      .safeParse(await readJson(request));
    if (!parsed.success)
      throw new ApiError(
        400,
        "Explicit approval is required for this exact email.",
      );
    const { draft } = await ownerDraft(owner.id, id);
    if (draft.status !== "approved")
      throw new ApiError(
        409,
        "Review and explicitly approve the current draft before sending.",
      );
    try {
      validateDraftForSend(draft);
    } catch (error) {
      throw new ApiError(400, (error as Error).message);
    }
    const [attachments, accessToken] = await Promise.all([
      ownedAttachments(owner.id, draft.attachmentPaths, true),
      gmailAccessToken(owner.id),
    ]);
    const db = adminDb();
    const { data: claim, error: claimError } = await db.rpc(
      "claim_application_send",
      {
        p_application_id: id,
        p_owner_id: owner.id,
        p_token_hash: tokenHash(parsed.data.approvalToken),
        p_content_hash: draftHash(draft),
      },
    );
    if (claimError || !claim || (Array.isArray(claim) && !claim.length))
      throw new ApiError(
        409,
        "Approval expired, was already used, or the draft changed. Review it again.",
      );
    try {
      const messageId = await sendApprovedEmail(
        accessToken,
        draft,
        attachments,
      );
      const sent = { ...draft, status: "sent" as const };
      const { error } = await db
        .from("applications")
        .update({
          data: sent,
          status: "sent",
          sent_at: new Date().toISOString(),
          gmail_message_id: messageId,
          updated_at: new Date().toISOString(),
        })
        .eq("id", id)
        .eq("owner_id", owner.id)
        .eq("status", "sending");
      if (error)
        throw new Error(
          "Gmail sent the email but local confirmation could not be saved.",
        );
      await db
        .from("saved_jobs")
        .upsert(
          { owner_id: owner.id, job_id: draft.jobId, status: "applied" },
          { onConflict: "owner_id,job_id" },
        );
      return NextResponse.json({ draft: sent });
    } catch {
      const uncertain = { ...draft, status: "uncertain" as const };
      await db
        .from("applications")
        .update({
          data: uncertain,
          status: "uncertain",
          updated_at: new Date().toISOString(),
        })
        .eq("id", id)
        .eq("owner_id", owner.id)
        .eq("status", "sending");
      return NextResponse.json(
        {
          draft: uncertain,
          error:
            "Sending was not conclusively confirmed. Check Gmail Sent Mail before taking further action. Automatic retries are disabled.",
        },
        { status: 502 },
      );
    }
  } catch (error) {
    return jsonError(error);
  }
}
