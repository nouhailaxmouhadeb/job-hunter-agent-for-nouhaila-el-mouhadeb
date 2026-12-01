import { NextResponse } from "next/server";
import { z } from "zod";
import { requireWorkspaceUser } from "@/lib/server/auth";
import { assertSameOrigin, jsonError } from "@/lib/server/http";
import { latestVerifiedCV } from "@/lib/server/application-data";
import {
  generateJSON,
  redactContactDetails,
  redactFacts,
} from "@/lib/server/gemini";
export const maxDuration = 120;
const suggestionsSchema = z.object({
  suggestions: z
    .array(
      z.object({
        section: z.enum([
          "education",
          "experience",
          "skills",
          "languages",
          "formatting",
        ]),
        currentText: z.string().max(1500),
        proposedText: z.string().max(1500),
        reason: z.string().max(600),
        evidence: z.string().min(3).max(1500),
      }),
    )
    .max(6),
});
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const owner = await requireWorkspaceUser(),
      cv = await latestVerifiedCV(owner.id);
    const result = await generateJSON(
      "Suggest at most six conservative CV wording/formatting improvements for analytical marketing internships. Return {suggestions:[{section,currentText,proposedText,reason,evidence}]}. currentText and evidence MUST be exact existing CV excerpts. Never add achievements, tools, metrics, responsibilities, qualifications, fluency, or experience. Rephrase only what is explicitly stated. This is a proposal, not an approved change; do not imply new skills. Keep all text in the language used in the source CV.",
      { facts: redactFacts(cv.facts), text: redactContactDetails(cv.text) },
      suggestionsSchema,
      { credentialWorkspaceId: owner.id },
    );
    const source = `${cv.text}\n${JSON.stringify(cv.facts)}`;
    return NextResponse.json({
      suggestions: result.suggestions.filter(
        (item) =>
          source.includes(item.currentText) && source.includes(item.evidence),
      ),
    });
  } catch (error) {
    return jsonError(error);
  }
}
