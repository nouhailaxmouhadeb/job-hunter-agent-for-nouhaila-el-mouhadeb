import test from "node:test";
import assert from "node:assert/strict";
import { ApiError } from "../lib/server/http";
import {
  evaluationFailureDecision,
  runPendingEvaluations,
  type PendingEvaluation,
  type EvaluationWorkerDependencies,
} from "../lib/server/evaluation-queue";
import type { Evaluation } from "../lib/types";

const now = new Date("2030-06-01T12:00:00Z");
const evaluation: Evaluation = { score: null, confidence: "low", summary: "Synthetic worker-test result", matchingSkills: [], missingSkills: [], unknowns: [], conflicts: [], breakdown: [] };
function memoryWorker(total: number, options: { preflight?: () => Promise<void>; evaluate?: (jobId: string) => Promise<Evaluation> } = {}) {
  const rows: PendingEvaluation[] = Array.from({ length: total }, (_, index) => ({ id: `queue-${index}`, owner_id: "owner", job_id: `job-${index}`, status: "pending", attempts: 0, next_attempt_at: now.toISOString(), lease_expires_at: null, last_error: null, created_at: now.toISOString(), updated_at: now.toISOString() }));
  let claimCalls = 0;
  const dependencies: EvaluationWorkerDependencies = {
    now: () => now,
    preflight: async () => options.preflight?.(),
    evaluate: async (_owner, jobId) => options.evaluate ? options.evaluate(jobId) : evaluation,
    store: {
      claim: async (_owner, limit) => {
        claimCalls++;
        const picked = rows.filter(row => row.status === "pending").slice(0, limit);
        for (const row of picked) { row.status = "running"; row.attempts++; row.lease_expires_at = "2030-06-01T12:10:00Z"; }
        return picked.map(row => ({ ...row }));
      },
      isCurrent: async claimed => {
        const row = rows.find(item => item.id === claimed.id)!;
        return row.status === "running" && row.lease_expires_at === claimed.lease_expires_at && row.attempts === claimed.attempts;
      },
      settle: async (claimed, patch) => {
        const row = rows.find(item => item.id === claimed.id)!;
        if (row.status !== "running" || row.lease_expires_at !== claimed.lease_expires_at || row.attempts !== claimed.attempts) return false;
        Object.assign(row, patch); return true;
      },
      deferReady: async (_owner, decision) => {
        const pending = rows.filter(row => row.status === "pending" && (decision.status === "blocked" || Date.parse(row.next_attempt_at) <= now.getTime()));
        for (const row of pending) Object.assign(row, { status: decision.status === "failed" ? "pending" : decision.status, next_attempt_at: decision.nextAttemptAt, last_error: decision.message });
        return pending.length;
      },
    },
  };
  return { rows, dependencies, claimCalls: () => claimCalls };
}

test("A native batch claims at most five jobs and runs only two evaluations concurrently", async () => {
  let active = 0, maximum = 0, calls = 0;
  const memory = memoryWorker(7, { evaluate: async () => {
    calls++; active++; maximum = Math.max(maximum, active);
    await new Promise(resolve => setTimeout(resolve, 2)); active--; return evaluation;
  } });
  const result = await runPendingEvaluations("owner", memory.dependencies);
  assert.equal(result.claimed, 5); assert.equal(result.completed, 5); assert.equal(calls, 5); assert.equal(maximum, 2);
  assert.equal(memory.rows.filter(row => row.status === "pending").length, 2);
});

test("Missing or unverified CV blocks the queue before claiming or contacting Gemini", async () => {
  let calls = 0;
  const memory = memoryWorker(4, { preflight: async () => { throw new ApiError(409, "Upload and verify your CV first."); }, evaluate: async () => { calls++; return evaluation; } });
  const result = await runPendingEvaluations("owner", memory.dependencies);
  assert.equal(memory.claimCalls(), 0); assert.equal(calls, 0); assert.equal(result.blocked, 4);
  assert.ok(memory.rows.every(row => row.status === "blocked" && row.attempts === 0));
});

test("An insufficient-credits response stops subsequent work and leaves no fabricated scores", async () => {
  let calls = 0;
  const memory = memoryWorker(7, { evaluate: async () => { calls++; throw new ApiError(402, "AI Gateway credits unavailable."); } });
  const result = await runPendingEvaluations("owner", memory.dependencies);
  assert.equal(calls, 2); assert.equal(result.completed, 0); assert.equal(result.blocked, 7);
  assert.ok(memory.rows.every(row => row.status === "blocked"));
  assert.equal(memory.rows[0].attempts, 1); assert.equal(memory.rows[2].attempts, 0); assert.equal(memory.rows[6].attempts, 0);
});

test("Transient failures use bounded exponential backoff and stop after three actual attempts", () => {
  const first = evaluationFailureDecision(new ApiError(502, "Temporary provider failure"), 1, now);
  const second = evaluationFailureDecision(new ApiError(502, "Temporary provider failure"), 2, now);
  const third = evaluationFailureDecision(new ApiError(502, "Temporary provider failure"), 3, now);
  assert.equal(first.status, "pending"); assert.equal(first.nextAttemptAt, "2030-06-01T12:05:00.000Z");
  assert.equal(second.nextAttemptAt, "2030-06-01T12:10:00.000Z"); assert.equal(third.status, "failed");
  assert.equal(evaluationFailureDecision(new ApiError(404, "Job removed"), 1, now).status, "failed");
});

test("A newer CV/preferences reset supersedes an old worker's completion lease", async () => {
  const memory = memoryWorker(1, { evaluate: async () => {
    memory.rows[0].status = "pending"; memory.rows[0].attempts = 0; memory.rows[0].lease_expires_at = null;
    return evaluation;
  } });
  const result = await runPendingEvaluations("owner", memory.dependencies);
  assert.equal(result.completed, 0); assert.equal(result.superseded, 1); assert.equal(memory.rows[0].status, "pending");
});

test("Rate limits defer untouched jobs rather than spending their retry allowance", async () => {
  const memory = memoryWorker(6, { evaluate: async () => { throw new ApiError(429, "Provider rate limit"); } });
  const result = await runPendingEvaluations("owner", memory.dependencies);
  assert.equal(result.completed, 0); assert.equal(result.pending, 6); assert.equal(memory.rows[2].attempts, 0);
  assert.ok(memory.rows.every(row => row.status === "pending"));
  assert.ok(memory.rows.every(row => row.next_attempt_at === "2030-06-01T12:05:00.000Z"));
});

test("A verified profile edit does not block the newly queued version", () => {
  const decision = evaluationFailureDecision(new ApiError(409, "Your CV or preferences changed during evaluation. Evaluate the current verified version."), 1, now);
  assert.equal(decision.status, "pending");
  assert.equal(decision.haltBatch, false);
});
