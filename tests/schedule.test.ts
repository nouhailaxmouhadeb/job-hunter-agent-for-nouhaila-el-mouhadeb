import test from "node:test";
import assert from "node:assert/strict";
import { nextSearchAt, scheduledSlot } from "../lib/schedule";

test("winter and summer runs retain 08:00 Paris wall-clock time", () => {
  assert.equal(
    scheduledSlot(new Date("2027-01-04T07:00:00Z")),
    "2027-01-04T08:00[Europe/Paris]",
  );
  assert.equal(
    scheduledSlot(new Date("2027-07-04T06:00:00Z")),
    "2027-07-04T08:00[Europe/Paris]",
  );
  assert.equal(scheduledSlot(new Date("2027-01-04T06:00:00Z")), null);
});
test("retries share a single slot key; off-hour invocations are ignored", () => {
  assert.equal(
    scheduledSlot(new Date("2027-01-04T07:02:00Z")),
    scheduledSlot(new Date("2027-01-04T07:00:00Z")),
  );
  assert.equal(scheduledSlot(new Date("2027-01-04T08:00:00Z")), null);
});
test("next scheduled run handles spring and autumn DST transitions", () => {
  assert.equal(
    nextSearchAt(new Date("2027-03-27T20:01:00Z")).toISOString(),
    "2027-03-28T06:00:00.000Z",
  );
  assert.equal(
    nextSearchAt(new Date("2027-10-30T20:01:00Z")).toISOString(),
    "2027-10-31T07:00:00.000Z",
  );
});
test("after the evening slot next run falls on next Paris day", () => {
  assert.equal(
    nextSearchAt(new Date("2027-01-04T19:00:00Z")).toISOString(),
    "2027-01-05T07:00:00.000Z",
  );
});
