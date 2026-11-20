import { test } from "node:test";
import assert from "node:assert/strict";
import { DEMO_JOBS } from "../lib/demo";
import { calculateScore } from "../lib/scoring";
test("Illustrative scores follow the same published arithmetic and preserve demo boundaries", () => {
  for (const job of DEMO_JOBS) {
    assert.equal(job.demo, true);
    assert.equal(job.sourceUrl, null);
    assert.equal(job.evaluation?.model, "Demonstration — no AI request");
    const evaluation = job.evaluation!;
    assert.equal(
      calculateScore(evaluation.breakdown, evaluation.conflicts.length).score,
      evaluation.score,
    );
    for (const dimension of evaluation.breakdown) {
      assert.ok(
        dimension.earned === null ||
          (dimension.earned >= 0 && dimension.earned <= 1),
      );
    }
  }
});
