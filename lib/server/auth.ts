import "server-only";
import { userDb } from "./db";
import { ApiError } from "./http";

export async function requireOwner(): Promise<{ id: string; email: string }> {
  const db = await userDb();
  const {
    data: { user },
    error,
  } = await db.auth.getUser();
  if (error || !user?.email)
    throw new ApiError(401, "Sign in to your private workspace first.");
  if (
    user.email.toLowerCase() !== process.env.OWNER_EMAIL?.trim().toLowerCase()
  )
    throw new ApiError(403, "This workspace is reserved for its owner.");
  return { id: user.id, email: user.email };
}
