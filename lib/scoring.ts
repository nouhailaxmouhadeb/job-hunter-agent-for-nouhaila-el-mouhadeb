import type { Evaluation, Job, Preferences, ScoreDimension } from "./types";

export const RUBRIC_VERSION = "2026-11-v1";
export const RUBRIC = [
  { key: "role", label: "Target role alignment", weight: 30 },
  { key: "analytical", label: "Analytical & technical exposure", weight: 20 },
  { key: "skills", label: "Skills evidenced in your CV", weight: 20 },
  { key: "logistics", label: "Internship & availability fit", weight: 20 },
  { key: "sector", label: "Priority sector alignment", weight: 10 },
] as const;

export interface LogisticsAssessment {
  earned: number | null;
  evidence: string;
  conflicts: string[];
  unknowns: string[];
}
export function assessLogistics(
  job: Job,
  preferences: Preferences,
): LogisticsAssessment {
  const conflicts: string[] = [],
    unknowns: string[] = [],
    evidence: string[] = [];
  const pieces: { weight: number; value: number }[] = [];
  const location = job.location.trim().toLowerCase();
  if (
    !location ||
    /^(unknown|not specified|remote|france|uae|united arab emirates)$/i.test(
      location,
    )
  ) {
    unknowns.push("Exact work location is not confirmed.");
  } else {
    const choice = preferences.locations.findIndex((city) =>
      location.includes(city.toLowerCase()),
    );
    pieces.push({
      weight: 40,
      value: choice < 0 ? 0 : choice === 0 ? 1 : 0.85,
    });
    evidence.push(`Posting location: ${job.location}.`);
    if (choice < 0)
      conflicts.push(
        `Location ${job.location} is outside your selected locations.`,
      );
  }
  if (/\b(internship|intern|stage)\b/i.test(job.contract)) {
    pieces.push({ weight: 20, value: 1 });
    evidence.push(`Contract: ${job.contract}.`);
  } else if (
    /\b(permanent|cdi|freelance|apprenticeship|alternance)\b/i.test(
      job.contract,
    )
  ) {
    pieces.push({ weight: 20, value: 0 });
    evidence.push(`Contract: ${job.contract}.`);
    conflicts.push(
      `The stated contract (${job.contract}) does not confirm the required internship.`,
    );
  } else unknowns.push("An internship contract is not confirmed.");
  if (job.startDate && /^\d{4}-\d{2}/.test(job.startDate)) {
    const sameMonth =
      job.startDate.slice(0, 7) === preferences.startDate.slice(0, 7);
    const statedStart =
      job.startDatePrecision === "month"
        ? job.startDate.slice(0, 7)
        : job.startDate;
    pieces.push({ weight: 20, value: sameMonth ? 1 : 0 });
    evidence.push(
      `Start date: ${statedStart}${job.startDatePrecision === "month" ? " (month only; exact day unknown)" : ""}.`,
    );
    if (!sameMonth)
      conflicts.push(
        `Stated start ${statedStart} conflicts with your requested ${preferences.startDate.slice(0, 7)} start.`,
      );
  } else unknowns.push("Start date is not provided.");
  if (job.durationMonths !== null && Number.isFinite(job.durationMonths)) {
    const durationMatches = job.durationMonths === preferences.durationMonths;
    pieces.push({ weight: 20, value: durationMatches ? 1 : 0 });
    evidence.push(`Duration: ${job.durationMonths} months.`);
    if (!durationMatches)
      conflicts.push(
        `Stated ${job.durationMonths}-month duration conflicts with the requested ${preferences.durationMonths} months.`,
      );
  } else unknowns.push("Internship duration is not provided.");
  if (job.status === "expired")
    conflicts.push("The source confirms this offer is closed.");
  const total = pieces.reduce((sum, x) => sum + x.weight, 0);
  return {
    earned: total
      ? pieces.reduce((sum, x) => sum + x.value * x.weight, 0) / total
      : null,
    evidence: evidence.join(" ") || "No confirmed logistical information.",
    conflicts,
    unknowns,
  };
}

export function calculateScore(
  dimensions: Pick<ScoreDimension, "weight" | "earned">[],
  confirmedConflicts = 0,
) {
  const known = dimensions.filter(
    (d) => d.earned !== null && Number.isFinite(d.earned),
  );
  const coverage = known.reduce((sum, d) => sum + d.weight, 0) / 100;
  if (!known.length) return { score: null, coverage };
  const sum = known.reduce(
    (n, d) => n + Math.min(1, Math.max(0, d.earned!)) * d.weight,
    0,
  );
  const score = Math.round((1 + (9 * sum) / (coverage * 100)) * 10) / 10;
  return { score: confirmedConflicts ? Math.min(3, score) : score, coverage };
}

export function finalizeEvaluation(
  input: Omit<Evaluation, "score" | "confidence">,
  job: Job,
  preferences: Preferences,
): Evaluation {
  const logistics = assessLogistics(job, preferences);
  const breakdown = RUBRIC.map((rule) => {
    if (rule.key === "logistics")
      return {
        ...rule,
        earned: logistics.earned,
        evidence: logistics.evidence,
      };
    const found = input.breakdown.find((x) => x.key === rule.key);
    return {
      ...rule,
      earned: found?.earned ?? null,
      evidence: found?.evidence || "Information not provided.",
    };
  });
  // Only deterministic conflicts from explicit posting fields trigger the score cap.
  const conflicts = [...new Set(logistics.conflicts)];
  const unknowns = [...new Set([...input.unknowns, ...logistics.unknowns])];
  const { score, coverage } = calculateScore(breakdown, conflicts.length);
  const confidence =
    coverage >= 0.9 && !unknowns.length
      ? "high"
      : coverage >= 0.6
        ? "medium"
        : "low";
  return {
    ...input,
    breakdown,
    conflicts,
    unknowns,
    score,
    confidence,
    rubricVersion: RUBRIC_VERSION,
  };
}
