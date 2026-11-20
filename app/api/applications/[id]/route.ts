import { NextResponse } from "next/server";
import { z } from "zod";
import { requireOwner } from "@/lib/server/auth";
import { adminDb } from "@/lib/server/db";
import { ownerDraft, ownedAttachments } from "@/lib/server/application-data";
import {
  ApiError,
  assertSameOrigin,
  jsonError,
  readJson,
} from "@/lib/server/http";
const editSchema = z
  .object({
    recipient: z.string().max(320).optional(),
    recipientSource: z.string().max(2000).optional(),
    subject: z.string().max(250).optional(),
    body: z.string().max(12000).optional(),
    coverLetter: z.string().max(20000).optional(),
    attachmentPaths: z.array(z.string().max(1000)).max(5).optional(),
  })
  .strict();
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const owner = await requireOwner(),
      { id } = await context.params;
    const parsed = editSchema.safeParse(await readJson(request));
    if (!parsed.success)
      throw new ApiError(400, "The draft edit contains invalid fields.");
    const { row, draft } = await ownerDraft(owner.id, id);
    if (["sending", "sent", "uncertain"].includes(draft.status))
      throw new ApiError(
        409,
        "This application is locked. Check Gmail before creating another application.",
      );
    if (parsed.data.attachmentPaths)
      await ownedAttachments(owner.id, parsed.data.attachmentPaths);
    const updated = {
      ...draft,
      ...parsed.data,
      status: "draft" as const,
      approvedHash: undefined,
    };
    const { data, error } = await adminDb()
      .from("applications")
      .update({
        data: updated,
        status: "draft",
        approval_hash: null,
        approved_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("owner_id", owner.id)
      .eq("updated_at", row.updated_at)
      .in("status", ["draft", "approved", "failed"])
      .select("id")
      .maybeSingle();
    if (error || !data)
      throw new ApiError(
        409,
        "The draft changed. Reload it before editing again.",
      );
    await adminDb()
      .from("approvals")
      .update({ expires_at: new Date().toISOString() })
      .eq("owner_id", owner.id)
      .eq("application_id", id)
      .is("consumed_at", null);
    return NextResponse.json({ draft: updated });
  } catch (error) {
    return jsonError(error);
  }
}
