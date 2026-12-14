export interface WorkspaceUser {
  id: string;
  email: string | null;
  kind: "owner" | "guest";
  expiresAt: string | null;
}

export interface WorkspaceAccount {
  user_id: string;
  kind: "owner" | "guest";
  expires_at: string | null;
  deletion_started_at?: string | null;
}

export const GUEST_RETENTION_DAYS = 7;
export const MAX_GUEST_WORKSPACES = 50;
export const MAX_GUEST_CVS = 2;
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isPrimaryOwner(
  user: { id: string; email?: string | null },
  environment: { OWNER_USER_ID?: string; OWNER_EMAIL?: string } = { OWNER_USER_ID: process.env.OWNER_USER_ID, OWNER_EMAIL: process.env.OWNER_EMAIL },
) {
  return Boolean(
    UUID_PATTERN.test(user.id) && user.id === environment.OWNER_USER_ID?.trim() && user.email &&
    user.email.toLowerCase() === environment.OWNER_EMAIL?.trim().toLowerCase(),
  );
}

export function activeGuestAccount(account: WorkspaceAccount | null, userId: string, now = Date.now()) {
  return Boolean(
    UUID_PATTERN.test(userId) && account?.user_id === userId && account.kind === "guest" &&
    !account.deletion_started_at && account.expires_at &&
    Number.isFinite(Date.parse(account.expires_at)) && Date.parse(account.expires_at) > now,
  );
}

export function isManagedGuest(user: { id: string; email?: string | null; app_metadata?: Record<string, unknown> }) {
  const reservation = user.app_metadata?.guest_reservation_id;
  const tag = reservation === undefined ? user.id : typeof reservation === "string" && UUID_PATTERN.test(reservation) ? reservation : null;
  return UUID_PATTERN.test(user.id) && tag !== null && user.email === `guest-${tag}@guest.job-hunter.invalid` &&
    user.app_metadata?.workspace_kind === "guest";
}

export function guestIdentity(
  user: { id: string; email?: string | null; app_metadata?: Record<string, unknown> },
  account: WorkspaceAccount | null,
  now = Date.now(),
): WorkspaceUser | null {
  if (!isManagedGuest(user) || !activeGuestAccount(account, user.id, now)) return null;
  return { id: user.id, email: null, kind: "guest", expiresAt: account!.expires_at };
}

export function ownedDocumentPath(userId: string, path: string) {
  if (!UUID_PATTERN.test(userId) || path.length > 1000 || path.includes("\\") || /[\u0000-\u001f]/.test(path)) return false;
  const parts = path.split("/");
  return parts.length === 3 && parts[0] === userId && UUID_PATTERN.test(parts[1]) &&
    Boolean(parts[2]) && parts.every(part => part !== "." && part !== "..");
}
