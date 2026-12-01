import { NextResponse } from "next/server";
import { requireWorkspaceUser } from "@/lib/server/auth";
import { userDb } from "@/lib/server/db";
import { ApiError, assertSameOrigin, jsonError, readJson } from "@/lib/server/http";
import { deleteGuestWorkspace } from "@/lib/server/workspaces";

export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireWorkspaceUser();
    if (user.kind !== "guest") throw new ApiError(403, "The original owner's workspace cannot be deleted here.");
    const confirmation = await readJson(request, 1000) as { confirmation?: string };
    if (confirmation?.confirmation !== "DELETE") throw new ApiError(400, "Confirm deletion of your private guest workspace.");
    if (!await deleteGuestWorkspace(user.id)) throw new ApiError(409, "This guest workspace is already being deleted. Try again shortly.");
    const db = await userDb();
    await db.auth.signOut({ scope: "local" });
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
