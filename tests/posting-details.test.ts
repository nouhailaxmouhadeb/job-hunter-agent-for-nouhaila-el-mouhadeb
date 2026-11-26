import test from "node:test";
import assert from "node:assert/strict";
import { extractPostingDetails } from "../lib/posting-details";

test("English explicit internship, six-month duration, and month-only start retain evidence", () => {
  const result = extractPostingDetails(
    "Join our six-month internship starting in January 2027. You will support CRM analytics.",
  );
  assert.equal(result.contract, "Internship");
  assert.equal(result.durationMonths, 6);
  assert.equal(result.startDate, "2027-01-01");
  assert.equal(result.startDatePrecision, "month");
  assert.ok(result.detailsEvidence.includes("Duration: six-month"));
  assert.ok(result.detailsEvidence.includes("Start: starting in January 2027"));
});
test("French stage and explicit month work without inventing a day", () => {
  const result = extractPostingDetails(
    "Stage de 6 mois à partir de janvier 2027. Missions CRM et analyse client.",
  );
  assert.equal(result.contract, "Internship");
  assert.equal(result.durationMonths, 6);
  assert.equal(result.startDate, "2027-01-01");
  assert.equal(result.startDatePrecision, "month");
  assert.equal(
    extractPostingDetails("Début janvier2027. Durée : six mois.", "Stage CRM")
      .durationMonths,
    6,
  );
});
test("exact named and ISO days preserve day precision with calendar validation", () => {
  for (const text of [
    "Start date: January 15, 2027.",
    "Starting on 15 January 2027.",
    "Date de début : le 15 janvier 2027.",
    "Start date: 2027-01-15.",
  ]) {
    assert.equal(extractPostingDetails(text).startDate, "2027-01-15", text);
    assert.equal(extractPostingDetails(text).startDatePrecision, "day");
  }
  assert.equal(
    extractPostingDetails("Starting on February 31, 2027.").startDate,
    null,
  );
});
test("duration ranges, bounds, and prior experience are not confirmed durations", () => {
  for (const text of [
    "Stage de 5–6 mois.",
    "Stage de cinq à six mois.",
    "Stage de 6 mois ou plus.",
    "Internship for six months to one year.",
    "Internship for 5 to 6 months.",
    "Internship duration: 6 months minimum.",
    "Internship for up to 6 months.",
    "Internship for a minimum of six months.",
    "Stage d'une durée minimale de six mois.",
    "Internship requires 6 months of experience.",
    "Internship requires prior experience of 6 months.",
  ]) {
    assert.equal(extractPostingDetails(text).durationMonths, null, text);
  }
});
test("French availability phrases preserve an explicitly stated start day", () => {
  const details = extractPostingDetails("Stage de 6 mois conventionné à pourvoir le 1er MARS 2027.");
  assert.equal(details.startDate, "2027-03-01");
  assert.equal(details.startDatePrecision, "day");
  assert.equal(details.durationMonths, 6);
});
test("ambiguous or flexible starts remain unknown", () => {
  for (const text of [
    "Starting in January 2027 or February 2027.",
    "Start date: January 2027, flexible.",
    "Starting between January and March 2027.",
    "Starting in January 2027. Alternative start date: February 2027.",
  ]) {
    assert.equal(extractPostingDetails(text).startDate, null, text);
  }
});
test("publication dates, missing years, and full-time work do not invent logistics", () => {
  const result = extractPostingDetails(
    "Posted January 2027. Full-time opportunity. The company was founded in 2010.",
  );
  assert.equal(result.contract, null);
  assert.equal(result.startDate, null);
  assert.equal(result.durationMonths, null);
  assert.equal(
    extractPostingDetails("Internship starts in January.").startDate,
    null,
  );
  assert.equal(
    extractPostingDetails("Previous internship experience required.").contract,
    null,
  );
});
