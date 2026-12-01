import "server-only";
import { userDb } from "./db";
import { ApiError } from "./http";
import { guestIdentity, isManagedGuest, isPrimaryOwner, type WorkspaceUser } from "../workspace-policy";
import { touchGuestWorkspace } from "./workspaces";

export async function requireWorkspaceUser(): Promise<WorkspaceUser> {
  const db = await userDb();
  const {
    data: { user },
    error,
  } = await db.auth.getUser();
  if (error || !user) throw new ApiError(401, "Open your private workspace first.");
  if (isPrimaryOwner(user)) return { id: user.id, email: user.email!, kind: "owner", expiresAt: null };
  if (!isManagedGuest(user)) {
    await db.auth.signOut({ scope: "local" });
    throw new ApiError(401, "Create a private guest workspace to continue.");
  }
  const account = await touchGuestWorkspace(user.id);
  const identity = guestIdentity(user, account);
  if (!identity) {
    await db.auth.signOut({ scope: "local" });
    throw new ApiError(401, "This guest workspace has expired. Create a new private workspace.");
  }
  return identity;
}

// Existing routes already bind every query to this returned id. Keep their
// established import while widening access only to registered private guests.
export const requireOwner = requireWorkspaceUser;

export async function requirePrimaryOwner(): Promise<WorkspaceUser & { email: string; kind: "owner" }> {
  const user = await requireWorkspaceUser();
  if (user.kind !== "owner" || !user.email) throw new ApiError(403, "This integration is reserved for the original owner.");
  return { ...user, email: user.email, kind: "owner" };
}
