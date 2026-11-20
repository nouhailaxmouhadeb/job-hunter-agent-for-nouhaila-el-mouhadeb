import "server-only";
import { GoogleAuth, OAuth2Client } from "google-auth-library";
import { ApiError } from "./http";

let queueAuth: GoogleAuth | undefined;

export function evaluationQueueConfigured() {
  return Boolean(
    process.env.GOOGLE_CLOUD_PROJECT &&
      process.env.CLOUD_TASKS_LOCATION &&
      process.env.CLOUD_TASKS_QUEUE &&
      process.env.GCP_SERVICE_ACCOUNT_JSON &&
      process.env.TASKS_SERVICE_ACCOUNT_EMAIL &&
      process.env.TASKS_AUDIENCE,
  );
}

export async function verifyServiceIdentity(
  request: Request,
  audience: string | undefined,
  serviceAccount: string | undefined,
) {
  if (!audience || !serviceAccount)
    throw new ApiError(
      503,
      "The background service identity is not configured.",
    );
  const header = request.headers.get("authorization");
  if (!header?.startsWith("Bearer "))
    throw new ApiError(401, "A background service identity token is required.");
  try {
    const ticket = await new OAuth2Client().verifyIdToken({
      idToken: header.slice(7),
      audience,
    });
    const payload = ticket.getPayload();
    if (
      !payload ||
      payload.email !== serviceAccount ||
      !payload.email_verified ||
      !["accounts.google.com", "https://accounts.google.com"].includes(
        payload.iss,
      )
    )
      throw new Error("Unexpected identity");
  } catch {
    throw new ApiError(
      401,
      "Background service identity could not be verified.",
    );
  }
}

export async function enqueueEvaluation(
  ownerId: string,
  jobId: string,
  revision = "initial",
): Promise<boolean> {
  if (!evaluationQueueConfigured()) return false;
  const project = process.env.GOOGLE_CLOUD_PROJECT!;
  const location = process.env.CLOUD_TASKS_LOCATION!;
  const queue = process.env.CLOUD_TASKS_QUEUE!;
  if (
    ![project, location, queue].every((value) => /^[a-zA-Z0-9_-]+$/.test(value))
  )
    throw new ApiError(503, "Invalid background queue configuration.");
  const workerUrl = process.env.TASKS_AUDIENCE!;
  const appUrl = process.env.APP_URL;
  if (
    !appUrl ||
    workerUrl !== `${appUrl.replace(/\/$/, "")}/api/search/evaluate` ||
    new URL(workerUrl).protocol !== "https:"
  )
    throw new ApiError(
      503,
      "The evaluation audience must exactly match this application’s HTTPS worker URL.",
    );
  let credentials: object;
  try {
    credentials = JSON.parse(process.env.GCP_SERVICE_ACCOUNT_JSON!);
  } catch {
    throw new ApiError(503, "The background queue credential is invalid.");
  }
  queueAuth ??= new GoogleAuth({
    credentials,
    scopes: ["https://www.googleapis.com/auth/cloud-platform"],
  });
  const client = await queueAuth.getClient();
  const token = await client.getAccessToken();
  if (!token.token)
    throw new ApiError(503, "Could not authenticate to the background queue.");
  const endpoint = `https://cloudtasks.googleapis.com/v2/projects/${project}/locations/${location}/queues/${queue}/tasks`;
  // A deterministic task name makes retries of the same enqueue idempotent.
  const safeRevision = revision.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
  const taskName = `projects/${project}/locations/${location}/queues/${queue}/tasks/evaluate-${jobId}-${safeRevision}`;
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token.token}`,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({
        task: {
          name: taskName,
          dispatchDeadline: "180s",
          httpRequest: {
            httpMethod: "POST",
            url: workerUrl,
            headers: { "Content-Type": "application/json" },
            body: Buffer.from(JSON.stringify({ ownerId, jobId })).toString(
              "base64",
            ),
            oidcToken: {
              serviceAccountEmail: process.env.TASKS_SERVICE_ACCOUNT_EMAIL,
              audience: workerUrl,
            },
          },
        },
      }),
    });
  } catch {
    throw new ApiError(
      502,
      "The evaluation task could not be queued. You can evaluate this job manually.",
    );
  }
  if (response.status === 409) return true;
  if (!response.ok)
    throw new ApiError(
      502,
      "The evaluation queue rejected this task. Check IAM permissions and queue configuration.",
    );
  return true;
}
