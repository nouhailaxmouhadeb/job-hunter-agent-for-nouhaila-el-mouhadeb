import type { CVProfile } from "@/lib/types";
import { ApiError } from "./http";

export const MAX_CV_BYTES = 4 * 1024 * 1024;
const MAX_TEXT_LENGTH = 120_000;

export function safeFileName(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120) || "cv";
}

function validateDocxArchive(bytes: Buffer) {
  let totalExpanded = 0;
  let entries = 0;
  let hasDocument = false;
  // ZIP directory metadata allows rejecting huge expansions before Mammoth reads them.
  for (let offset = 0; offset + 46 <= bytes.length; offset++) {
    if (bytes.readUInt32LE(offset) !== 0x02014b50) continue;
    entries++;
    const expanded = bytes.readUInt32LE(offset + 24);
    const nameLength = bytes.readUInt16LE(offset + 28);
    const extraLength = bytes.readUInt16LE(offset + 30);
    const commentLength = bytes.readUInt16LE(offset + 32);
    const nameEnd = offset + 46 + nameLength;
    if (nameEnd > bytes.length || expanded === 0xffffffff)
      throw new ApiError(
        400,
        "Unsupported Word archive. Save the CV as a standard DOCX file.",
      );
    const entryName = bytes.subarray(offset + 46, nameEnd).toString("utf8");
    if (entryName === "word/document.xml") hasDocument = true;
    totalExpanded += expanded;
    if (entries > 1000 || totalExpanded > 25 * 1024 * 1024)
      throw new ApiError(
        413,
        "This Word document expands beyond the processing limit. Export a smaller DOCX or PDF.",
      );
    offset = nameEnd + extraLength + commentLength - 1;
  }
  if (!hasDocument || entries === 0)
    throw new ApiError(400, "This file is not a valid Word DOCX document.");
}

export function extractSections(text: string): CVProfile["facts"] {
  const facts: CVProfile["facts"] = {
    education: [],
    experience: [],
    skills: [],
    languages: [],
  };
  let current: keyof CVProfile["facts"] | null = null;
  const headings: [keyof CVProfile["facts"], RegExp][] = [
    [
      "education",
      /^(education|formation|formations|academic background|parcours académique)\s*:?$/i,
    ],
    [
      "experience",
      /^(experience|experiences|expérience|expériences|professional experience|work experience|expériences professionnelles|expérience professionnelle)\s*:?$/i,
    ],
    [
      "skills",
      /^(skills|technical skills|compétences|compétences techniques|expertise)\s*:?$/i,
    ],
    ["languages", /^(languages|langues|language skills)\s*:?$/i],
  ];
  for (const line of text
    .split("\n")
    .map((value) => value.trim())
    .filter(Boolean)) {
    const heading = headings.find(([, pattern]) => pattern.test(line));
    if (heading) {
      current = heading[0];
      continue;
    }
    if (
      /^(contact|profile|profil|summary|interests|centres d'intérêt|hobbies|references)\s*:?$/i.test(
        line,
      )
    ) {
      current = null;
      continue;
    }
    if (current && facts[current].length < 40)
      facts[current].push(line.slice(0, 1000));
  }
  return facts;
}

export function factsSupportedByText(facts: CVProfile["facts"], text: string) {
  const normalize = (value: string) =>
    value.normalize("NFKC").replace(/\s+/g, " ").trim().toLocaleLowerCase();
  const evidence = normalize(text);
  return Object.values(facts).every((values) =>
    values.every((value) => evidence.includes(normalize(value))),
  );
}

export async function parseCV(file: File) {
  if (!file.size) throw new ApiError(400, "Choose a non-empty CV file.");
  if (file.size > MAX_CV_BYTES)
    throw new ApiError(413, "Choose a CV smaller than 4 MB.");
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (extension === "doc")
    throw new ApiError(
      422,
      "Legacy .doc files require isolated conversion. Please use Word → Save As → DOCX or export your CV as PDF, then upload it.",
    );
  if (!["pdf", "docx"].includes(extension || ""))
    throw new ApiError(415, "Upload a PDF or Word DOCX file.");
  const bytes = Buffer.from(await file.arrayBuffer());
  let text = "";
  try {
    if (extension === "pdf") {
      if (!bytes.subarray(0, 5).equals(Buffer.from("%PDF-")))
        throw new ApiError(
          400,
          "The file extension does not match a PDF document.",
        );
      const { PDFParse } = await import("pdf-parse");
      const parser = new PDFParse({ data: bytes });
      try {
        text = (await parser.getText()).text;
      } finally {
        await parser.destroy();
      }
    } else {
      if (bytes.length < 4 || bytes.readUInt32LE(0) !== 0x04034b50)
        throw new ApiError(
          400,
          "The file extension does not match a Word DOCX document.",
        );
      validateDocxArchive(bytes);
      const mammoth = await import("mammoth");
      text = (await mammoth.extractRawText({ buffer: bytes })).value;
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(
      422,
      "Text could not be extracted. Remove password protection or export a text-based PDF/DOCX and try again.",
    );
  }
  text = text.replace(/\0/g, "").trim();
  if (text.length < 30)
    throw new ApiError(
      422,
      "This CV contains too little readable text. Scanned PDFs need OCR; export a text-based PDF or DOCX first.",
    );
  if (text.length > MAX_TEXT_LENGTH)
    throw new ApiError(
      413,
      "This document is too long for a CV. Please upload a shorter version.",
    );
  return {
    text,
    facts: extractSections(text),
    fileName: safeFileName(file.name),
    bytes,
    contentType:
      extension === "pdf"
        ? "application/pdf"
        : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  };
}
