import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { DEFAULT_PREFERENCES } from "@/lib/types";
import { requireWorkspaceUser } from "@/lib/server/auth";
import { adminDb, userDb } from "@/lib/server/db";
import { ApiError, assertSameOrigin, jsonError } from "@/lib/server/http";
import { guestSignupFingerprint } from "@/lib/server/guest-rate-limit";
import { syncSharedCatalogue } from "@/lib/server/shared-catalogue";
import { deleteGuestWorkspace } from "@/lib/server/workspaces";
import { UUID_PATTERN } from "@/lib/workspace-policy";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    try {
      const user = await requireWorkspaceUser();
      return NextResponse.json({ started: true, user, configured: true }, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) throw error;
    }
    const fingerprint = guestSignupFingerprint(request);
    const db = adminDb();
    const { data: reservation, error: reservationError } = await db.rpc("reserve_guest_workspace", { p_fingerprint: fingerprint });
    if (reservationError) throw new ApiError(503, "Private guest access is being prepared. Please try again shortly.");
    if (!reservation?.allowed) throw new ApiError(429, reservation?.reason === "capacity"
      ? "All 50 private guest spaces are currently in use. Please try again later."
      : "Too many new guest spaces were requested. Please try again later.");
    const reservationId = String(reservation.user_id || "");
    if (!UUID_PATTERN.test(reservationId) || reservationId === process.env.OWNER_USER_ID?.trim()) throw new ApiError(503, "A secure guest space could not be reserved.");
    let createdId: string | null = null;
    try {
      const email = `guest-${reservationId}@guest.job-hunter.invalid`;
      const password = randomBytes(48).toString("base64url");
      const { data, error } = await db.auth.admin.createUser({
        email, password,
        // This address belongs to no person and receives no mail. This is an
        // explicitly labelled guest, never a verified human email identity.
        email_confirm: true,
        app_metadata: { workspace_kind: "guest", guest_reservation_id: reservationId },
      });
      // GoTrue owns the Auth UUID. A separate server-only reservation marker
      // joins the atomic database registration to this exact creation request.
      const id = data.user?.id;
      if (error || !id || !UUID_PATTERN.test(id) || id === process.env.OWNER_USER_ID?.trim()
        || data.user?.email !== email || data.user.app_metadata?.workspace_kind !== "guest"
        || data.user.app_metadata?.guest_reservation_id !== reservationId)
        throw new ApiError(502, "Your private guest space could not be created.");
      createdId = id;
      const { error: preferenceError } = await db.from("preferences").insert({ owner_id: id, data: DEFAULT_PREFERENCES });
      if (preferenceError) throw new ApiError(502, "Your private search preferences could not be created.");
      await syncSharedCatalogue(id);
      const sessionDb = await userDb();
      const { data: session, error: signInError } = await sessionDb.auth.signInWithPassword({ email, password });
      if (signInError || session.user?.id !== id) throw new ApiError(502, "The private guest session could not be opened.");
      const user = await requireWorkspaceUser();
      return NextResponse.json({ started: true, user, configured: true }, { status: 201, headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      if (createdId) {
        try { await deleteGuestWorkspace(createdId); }
        catch { /* Account remains bounded and expires for scheduled cleanup. */ }
      }
      throw error;
    } finally {
      // Released/committed attempts still count toward abuse limits. This RPC
      // never deletes an account and cannot release another visitor's slot.
      await db.rpc("release_guest_workspace_reservation", { p_user_id: reservationId });
    }
  } catch (error) { return jsonError(error); }
}
