import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import type { Job, SourceName } from "@/lib/types";
import { isAllowedSourceUrl } from "@/lib/sources";
import { extractPostingDetails } from "@/lib/posting-details";
import { requirePrimaryOwner } from "@/lib/server/auth";
import {
  normalizedImportedUrl,
  sanitizeImportedText,
  storeJob,
  queueStoredJobEvaluation,
} from "@/lib/server/collector";
import {
  ApiError,
  assertSameOrigin,
  jsonError,
  readJson,
} from "@/lib/server/http";

const schema = z.object({
  url: z.string().url().max(2000),
  text: z.string().min(40).max(25000),
  source: z.enum([
    "Welcome to the Jungle",
    "APEC",
    "Bayt",
    "GulfTalent",
    "Adzuna",
  ]),
  title: z.string().min(3).max(300),
  company: z.string().min(1).max(200),
  location: z.string().max(300).optional(),
  contract: z.string().max(100).optional(),
  startDate: z.iso.date().nullable().optional(),
  durationMonths: z.number().int().min(1).max(36).nullable().optional(),
  permissionConfirmed: z.literal(true),
});

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const owner = await requirePrimaryOwner();
    const parsed = schema.safeParse(await readJson(request, 40_000));
    if (!parsed.success)
      throw new ApiError(
        400,
        "Provide a valid posting URL, title, company, at least 40 characters of posting text, and confirm your right to import it.",
      );
    const input = parsed.data;
    if (
      input.source === "APEC" &&
      process.env.APEC_PERMISSION_GRANTED !== "true"
    )
      throw new ApiError(
        403,
        "APEC import is disabled pending written capture, reuse, AI-processing, and linking permission.",
      );
    if (!isAllowedSourceUrl(input.source as SourceName, input.url))
      throw new ApiError(
        400,
        "The HTTPS URL must belong to the selected job source.",
      );
    const now = new Date().toISOString();
    const title = sanitizeImportedText(input.title);
    const company = sanitizeImportedText(input.company);
    const url = normalizedImportedUrl(input.url);
    const description = sanitizeImportedText(input.text);
    const details = extractPostingDetails(description, title);
    const detailsEvidence = details.detailsEvidence.filter(
      (evidence) =>
        !(evidence.startsWith("Start:") && input.startDate !== undefined) &&
        !(
          evidence.startsWith("Duration:") && input.durationMonths !== undefined
        ) &&
        !(evidence.startsWith("Contract:") && Boolean(input.contract?.trim())),
    );
    const job: Job = {
      id: randomUUID(),
      title,
      company,
      companyInitials: company
        .split(/\s+/)
        .slice(0, 2)
        .map((word) => word[0])
        .join("")
        .toUpperCase(),
      color: "#a9b7f2",
      sector: "Not specified",
      location: input.location
        ? sanitizeImportedText(input.location)
        : "Not specified",
      country: "Not specified",
      contract: input.contract?.trim()
        ? sanitizeImportedText(input.contract)
        : details.contract || "Not specified",
      startDate:
        input.startDate === undefined ? details.startDate : input.startDate,
      startDatePrecision: input.startDate
        ? "day"
        : input.startDate === undefined
          ? details.startDatePrecision
          : undefined,
      durationMonths:
        input.durationMonths === undefined
          ? details.durationMonths
          : input.durationMonths,
      detailsEvidence,
      role: "Imported — review required",
      description,
      source: input.source as SourceName,
      sourceUrl: url,
      applicationUrl: url,
      postedAt: null,
      discoveredAt: now,
      lastVerifiedAt: null,
      status: "unknown",
      demo: false,
    };
    const result = await storeJob(owner.id, job);
    let evaluationQueued = false;
    let warning: string | undefined;
    if (result.changed) {
      try {
        await queueStoredJobEvaluation(owner.id, result.id);
        evaluationQueued = true;
      } catch {
        warning = "The posting was saved, but its evaluation could not be queued. Resume evaluations from your private workspace.";
      }
    }
    return NextResponse.json(
      {
        job: { ...job, id: result.id },
        added: result.added,
        evaluationQueued,
        warning,
        message:
          "Imported supplied text without fetching the URL. Posting activity and completeness have not been verified.",
      },
      { status: result.added ? 201 : 200 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
