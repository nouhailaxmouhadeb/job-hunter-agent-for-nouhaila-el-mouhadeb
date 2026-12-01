import type { Evaluation } from "../types";
import { ApiError } from "./http";
import { resolvedGeminiConfiguration } from "./ai-config";

export type EvaluationQueueStatus = "pending" | "running" | "blocked" | "completed" | "failed";
export interface PendingEvaluation {
  id: string;
  owner_id: string;
  job_id: string;
  status: EvaluationQueueStatus;
  attempts: number;
  next_attempt_at: string;
  lease_expires_at: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}
export interface EvaluationQueueUpdate {
  status: Exclude<EvaluationQueueStatus, "running">;
  attempts?: number;
  next_attempt_at: string;
  lease_expires_at: null;
  last_error: string | null;
  updated_at: string;
}
export interface EvaluationFailureDecision {
  status: "pending" | "blocked" | "failed";
  message: string;
  nextAttemptAt: string;
  haltBatch: boolean;
}

export function evaluationFailureDecision(error: unknown, attempts: number, now = new Date()): EvaluationFailureDecision {
  const status = error instanceof ApiError ? error.status : 502;
  const message = error instanceof ApiError ? error.message : "The evaluation could not be completed. No result was saved.";
  const nextAttemptAt = new Date(now.getTime() + Math.min(30, 5 * 2 ** Math.max(0, attempts - 1)) * 60_000).toISOString();
  if (status === 402 || status === 503 || (status === 409 && /\bCV\b/i.test(message) && !/changed during evaluation/i.test(message) && /upload|review|verify|unverified|before continuing/i.test(message))) {
    return { status: "blocked", message, nextAttemptAt: now.toISOString(), haltBatch: true };
  }
  if (status === 413) return { status: "blocked", message, nextAttemptAt: now.toISOString(), haltBatch: false };
  const retryable = [409, 429, 500, 502, 504].includes(status);
  if (!retryable || attempts >= 3) return { status: "failed", message, nextAttemptAt: retryable ? nextAttemptAt : now.toISOString(), haltBatch: status === 429 };
  return { status: "pending", message, nextAttemptAt, haltBatch: status === 429 };
}

export interface EvaluationQueueStore {
  claim(ownerId: string, limit: number): Promise<PendingEvaluation[]>;
  // A false result means a newer CV/preferences change replaced this lease.
  settle(item: PendingEvaluation, update: EvaluationQueueUpdate): Promise<boolean>;
  isCurrent?(item: PendingEvaluation): Promise<boolean>;
  deferReady(ownerId: string, decision: EvaluationFailureDecision): Promise<number>;
}
export interface EvaluationWorkerDependencies {
  store: EvaluationQueueStore;
  preflight(ownerId: string): Promise<void>;
  evaluate(ownerId: string, jobId: string): Promise<Evaluation>;
  now(): Date;
}

async function defaultDependencies(): Promise<EvaluationWorkerDependencies> {
  const [{ adminDb }, { latestVerifiedCV }, { evaluateStoredJob }] = await Promise.all([
    import("./db"), import("./application-data"), import("./evaluations"),
  ]);
  const db = adminDb();
  return {
    now: () => new Date(),
    preflight: async ownerId => {
      const config = await resolvedGeminiConfiguration(ownerId);
      if (!config.configured) throw new ApiError(503, "Add your own Google AI Studio key in Settings before resuming evaluations. No AI request was made and no other workspace credentials were used.");
      await latestVerifiedCV(ownerId);
    },
    evaluate: evaluateStoredJob,
    store: {
      async claim(ownerId, limit) {
        const { data, error } = await db.rpc("claim_pending_evaluations", { p_owner_id: ownerId, p_limit: Math.min(5, limit) });
        if (error) throw new ApiError(503, "The durable evaluation queue is unavailable. Apply its database migration before enabling the worker.");
        return (data || []) as PendingEvaluation[];
      },
      async isCurrent(item) {
        let query = db.from("pending_evaluations").select("id").eq("id", item.id).eq("owner_id", item.owner_id).eq("status", "running").eq("attempts", item.attempts);
        query = item.lease_expires_at ? query.eq("lease_expires_at", item.lease_expires_at) : query.is("lease_expires_at", null);
        const { data, error } = await query.maybeSingle();
        if (error) throw new ApiError(500, "The worker could not verify its evaluation lease.");
        return Boolean(data);
      },
      async settle(item, update) {
        let query = db.from("pending_evaluations").update(update).eq("id", item.id).eq("owner_id", item.owner_id).eq("status", "running").eq("attempts", item.attempts);
        query = item.lease_expires_at ? query.eq("lease_expires_at", item.lease_expires_at) : query.is("lease_expires_at", null);
        const { data, error } = await query.select("id").maybeSingle();
        if (error) throw new ApiError(500, "The evaluation worker could not save its progress. Its lease will expire before another attempt.");
        return Boolean(data);
      },
      async deferReady(ownerId, decision) {
        let query = db.from("pending_evaluations").update({
          status: decision.status === "failed" ? "pending" : decision.status,
          next_attempt_at: decision.nextAttemptAt,
          last_error: decision.message,
          lease_expires_at: null,
          updated_at: new Date().toISOString(),
        }).eq("owner_id", ownerId).eq("status", "pending");
        // Keep future backoff times intact and do not count rows already
        // rescheduled by this batch a second time.
        if (decision.status !== "blocked") query = query.lte("next_attempt_at", new Date().toISOString());
        const { data, error } = await query.select("id");
        if (error) throw new ApiError(500, "The evaluation worker could not pause pending jobs safely.");
        return data?.length || 0;
      },
    },
  };
}

export interface EvaluationWorkerResult {
  claimed: number;
  completed: number;
  pending: number;
  blocked: number;
  failed: number;
  superseded: number;
  errors: { jobId: string; message: string }[];
  notice?: string;
}

/** No emails or applications are prepared/sent by this worker. */
export async function runPendingEvaluations(ownerId: string, dependencies?: EvaluationWorkerDependencies): Promise<EvaluationWorkerResult> {
  const deps = dependencies || await defaultDependencies();
  const result: EvaluationWorkerResult = { claimed: 0, completed: 0, pending: 0, blocked: 0, failed: 0, superseded: 0, errors: [] };
  try { await deps.preflight(ownerId); }
  catch (error) {
    const decision = evaluationFailureDecision(error, 0, deps.now());
    if (decision.status !== "blocked") throw error;
    result.blocked = await deps.store.deferReady(ownerId, decision);
    result.notice = decision.message;
    return result;
  }
  const items = await deps.store.claim(ownerId, 5);
  result.claimed = items.length;
  let index = 0;
  let stop: EvaluationFailureDecision | undefined;
  async function settle(item: PendingEvaluation, status: Exclude<EvaluationQueueStatus, "running">, message: string | null, nextAttemptAt: string, attempted: boolean) {
    const current = deps.now().toISOString();
    const saved = await deps.store.settle(item, {
      status,
      ...(attempted ? {} : { attempts: Math.max(0, item.attempts - 1) }),
      next_attempt_at: nextAttemptAt,
      lease_expires_at: null,
      last_error: message,
      updated_at: current,
    });
    if (!saved) { result.superseded++; return; }
    result[status]++;
    if (message) result.errors.push({ jobId: item.job_id, message });
  }
  async function worker() {
    for (;;) {
      const item = items[index++];
      if (!item) return;
      if (stop) {
        // Claiming a row is not a model attempt. Return untouched rows without
        // burning their retry allowance after a shared quota/setup failure.
        await settle(item, stop.status === "failed" ? "pending" : stop.status, stop.message, stop.nextAttemptAt, false);
        continue;
      }
      try {
        if (deps.store.isCurrent && !await deps.store.isCurrent(item)) {
          result.superseded++;
          continue;
        }
        await deps.evaluate(ownerId, item.job_id);
        await settle(item, "completed", null, deps.now().toISOString(), true);
      } catch (error) {
        const decision = evaluationFailureDecision(error, item.attempts, deps.now());
        if (decision.haltBatch) stop = decision;
        await settle(item, decision.status, decision.message, decision.nextAttemptAt, true);
      }
    }
  }
  await Promise.all([worker(), worker()]);
  if (stop) {
    const deferred = await deps.store.deferReady(ownerId, stop);
    if (stop.status === "blocked") result.blocked += deferred;
    else result.pending += deferred;
    result.notice = stop.message;
  }
  return result;
}

export async function enqueuePendingEvaluation(ownerId: string, jobId: string): Promise<void> {
  const { adminDb } = await import("./db");
  const { error } = await adminDb().rpc("enqueue_job_evaluation", { p_owner_id: ownerId, p_job_id: jobId });
  if (error) throw new ApiError(503, "The job was stored, but its evaluation could not be queued. Check the evaluation queue migration and resume pending jobs.");
}

export async function queueAllOwnerJobs(ownerId: string): Promise<number> {
  const { adminDb } = await import("./db");
  const { data, error } = await adminDb().rpc("enqueue_owner_job_evaluations", { p_owner_id: ownerId });
  if (error) throw new ApiError(503, "Your changes were saved, but automatic reevaluation could not be queued. Check the database queue migration.");
  return typeof data === "number" ? data : 0;
}

export async function resumeBlockedEvaluations(ownerId: string): Promise<number> {
  const { adminDb } = await import("./db");
  if (!(await resolvedGeminiConfiguration(ownerId)).configured) throw new ApiError(503, "Add your own Google AI Studio key in Settings before resuming blocked evaluations.");
  const { latestVerifiedCV } = await import("./application-data");
  await latestVerifiedCV(ownerId);
  const { data, error } = await adminDb().from("pending_evaluations").update({ status: "pending", attempts: 0, next_attempt_at: new Date().toISOString(), lease_expires_at: null, last_error: null, updated_at: new Date().toISOString() }).eq("owner_id", ownerId).eq("status", "blocked").select("id");
  if (error) throw new ApiError(503, "Blocked evaluations could not be resumed.");
  return data?.length || 0;
}
