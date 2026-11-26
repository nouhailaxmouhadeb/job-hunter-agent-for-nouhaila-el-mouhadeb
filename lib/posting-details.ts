/** Conservative extraction of explicit posting logistics; never fills a missing year or guesses a day. */
export interface PostingDetails {
  contract: "Internship" | null;
  startDate: string | null;
  startDatePrecision?: "month" | "day";
  durationMonths: number | null;
  detailsEvidence: string[];
}

const COUNTS: Record<string, number> = {
  one: 1,
  a: 1,
  un: 1,
  une: 1,
  two: 2,
  deux: 2,
  three: 3,
  trois: 3,
  four: 4,
  quatre: 4,
  five: 5,
  cinq: 5,
  six: 6,
  seven: 7,
  sept: 7,
  eight: 8,
  huit: 8,
  nine: 9,
  neuf: 9,
  ten: 10,
  dix: 10,
  eleven: 11,
  onze: 11,
  twelve: 12,
  douze: 12,
};
const MONTHS: Record<string, number> = {
  january: 1,
  janvier: 1,
  jan: 1,
  janv: 1,
  february: 2,
  février: 2,
  fevrier: 2,
  feb: 2,
  fév: 2,
  fev: 2,
  march: 3,
  mars: 3,
  mar: 3,
  april: 4,
  avril: 4,
  apr: 4,
  avr: 4,
  may: 5,
  mai: 5,
  june: 6,
  juin: 6,
  jun: 6,
  july: 7,
  juillet: 7,
  jul: 7,
  juil: 7,
  august: 8,
  août: 8,
  aout: 8,
  aug: 8,
  september: 9,
  septembre: 9,
  sept: 9,
  sep: 9,
  october: 10,
  octobre: 10,
  oct: 10,
  november: 11,
  novembre: 11,
  nov: 11,
  december: 12,
  décembre: 12,
  decembre: 12,
  dec: 12,
  déc: 12,
};
const MONTH_PATTERN = Object.keys(MONTHS)
  .sort((a, b) => b.length - a.length)
  .join("|");
const COUNT_PATTERN = `(?:[1-9]|[12]\\d|3[0-6]|${Object.keys(COUNTS).join("|")})`;
const DURATION_PATTERN = new RegExp(
  `\\b(${COUNT_PATTERN})[\\s-]+(?:months?|mois)\\b`,
  "gi",
);
const RANGE_BEFORE_DURATION = new RegExp(
  `${COUNT_PATTERN}\\s*(?:[-–—/]|to|and|or|[àa]|et|ou)\\s*$`,
  "i",
);
const RANGE_AFTER_DURATION = new RegExp(
  `^\\s*(?:[-–—/]|to|or|and|[àa]|ou|et)\\s*${COUNT_PATTERN}\\b`,
  "i",
);
const DATE_PATTERN = new RegExp(
  `(?:(\\d{1,2})(?:st|nd|rd|th|er)?\\s+)?(${MONTH_PATTERN})\\.?\\s*(?:(\\d{1,2})(?:st|nd|rd|th)?\\s*,?\\s*)?(20\\d{2})`,
  "i",
);
const START_CONTEXT =
  /\b(?:start(?:ing|s)?(?:\s+date)?|commenc(?:ing|es)|beginning|date\s+de\s+d[ée]but|d[ée]but(?:\s+pr[ée]vu)?|d[ée]marrage)|à\s+partir\s+(?:de|du)|[àa]\s+pourvoir/gi;
const FLEXIBLE =
  /\b(?:flexib\w*|negotiable|n[ée]gociable|tbc|between|entre)\b|to be (?:confirmed|agreed)|[àa] convenir/i;

function toDate(year: number, month: number, day = 1): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  )
    return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function contractEvidence(text: string, title: string): string | null {
  const titleMatch = title.match(/\b(?:internship|stage|stagiaire)\b/i);
  if (titleMatch && !/\b(?:not|no|non)\b/i.test(title)) return titleMatch[0];
  const patterns = [
    /\b(?:this|an?|our|the)\s+(?:(?:paid|unpaid|full[- ]time|six[- ]month|6[- ]month)\s+){0,3}internship\b/gi,
    /\b(?:internship|stage)\s+(?:de|of|for|lasting|starts?|starting|commencing|beginning|d['’]une|duration|dur[ée]e|[àa]|d[ée]but)\b/gi,
    /\b(?:contrat|type\s+de\s+contrat|poste)\s*(?::|-|de)?\s*(?:de\s+)?(?:stage|stagiaire)\b/gi,
    new RegExp(
      `\\b${COUNT_PATTERN}[\\s-]+(?:months?|mois)[\\s-]+(?:internship|stage)\\b`,
      "gi",
    ),
    /\b(?:contract(?:\s+type)?)\s*[:=-]\s*internship\b/gi,
  ];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const before = text.slice(Math.max(0, match.index! - 35), match.index);
      const after = text.slice(
        match.index! + match[0].length,
        match.index! + match[0].length + 35,
      );
      if (
        /\b(?:previous|prior|past|not|no|non)\b|pas\s+(?:de|un)/i.test(
          before,
        ) ||
        /^\s*(?:experience|exp[ée]rience)\b/i.test(after)
      )
        continue;
      return match[0];
    }
  }
  return null;
}

export function extractPostingDetails(
  input: string,
  title = "",
): PostingDetails {
  const text = input.slice(0, 25_000);
  const details: PostingDetails = {
    contract: null,
    startDate: null,
    durationMonths: null,
    detailsEvidence: [],
  };
  const contract = contractEvidence(text, title);
  if (contract) {
    details.contract = "Internship";
    details.detailsEvidence.push(`Contract: ${contract}`);
  }

  const durations: { value: number; evidence: string }[] = [];
  let ambiguousDuration = false;
  for (const match of text.matchAll(DURATION_PATTERN)) {
    const index = match.index!;
    const before = text.slice(Math.max(0, index - 75), index);
    const after = text.slice(
      index + match[0].length,
      index + match[0].length + 75,
    );
    // Reject ranges, minimum/maximum bounds, approximations, and required prior experience.
    if (
      RANGE_BEFORE_DURATION.test(before) ||
      RANGE_AFTER_DURATION.test(after) ||
      /(?:between|entre|up to|at least|at most|au moins|au plus|minim(?:um|ale?)|maxim(?:um|ale?)|environ|approximately|about)(?:\s+(?:of|de|d['’]))?\s*$/i.test(
        before,
      ) ||
      /^\s*(?:minimum|maximum|at least|or more|ou plus|ou moins|environ|approximately)\b/i.test(
        after,
      )
    ) {
      ambiguousDuration = true;
      continue;
    }
    if (
      /\b(?:experience|exp[ée]rience|previous|prior)\b[^.;:]{0,35}$/i.test(
        before,
      ) ||
      /^\s*(?:(?:of|d['’])\s*)?(?:previous\s+|prior\s+)?(?:experience|exp[ée]rience|probation)\b/i.test(
        after,
      )
    )
      continue;
    const around = `${before} ${match[0]} ${after}`;
    if (!/\b(?:internship|stage|stagiaire|duration|dur[ée]e)\b/i.test(around))
      continue;
    const value = /^\d+$/.test(match[1])
      ? Number(match[1])
      : COUNTS[match[1].toLowerCase()];
    if (value) durations.push({ value, evidence: match[0] });
  }
  const uniqueDurations = [...new Set(durations.map((item) => item.value))];
  if (!ambiguousDuration && uniqueDurations.length === 1) {
    details.durationMonths = uniqueDurations[0];
    details.detailsEvidence.push(`Duration: ${durations[0].evidence}`);
  }

  const starts: {
    value: string;
    precision: "day" | "month";
    evidence: string;
  }[] = [];
  for (const context of text.matchAll(START_CONTEXT)) {
    const tail = text.slice(
      context.index! + context[0].length,
      context.index! + context[0].length + 100,
    );
    const prefix =
      tail.match(
        /^\s*(?:[:=-]\s*)?(?:(?:in|on|from|as of|le|en|au|[àa]\s+partir\s+de|de)\s+)?(?:(?:early|mid|late|d[ée]but|mi|fin)\s*[- ]\s*)?/i,
      )?.[0] ?? "";
    const dateText = tail.slice(prefix.length);
    const iso = dateText.match(/^(20\d{2})-(\d{2})-(\d{2})(?!\d)/);
    const named = dateText.match(DATE_PATTERN);
    let value: string | null = null;
    let precision: "day" | "month" = "month";
    let dateEvidence = "";
    if (iso) {
      value = toDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
      precision = "day";
      dateEvidence = iso[0];
    } else if (named?.index === 0) {
      const day = named[1] || named[3];
      value = toDate(
        Number(named[4]),
        MONTHS[named[2].toLowerCase()],
        day ? Number(day) : 1,
      );
      precision = day ? "day" : "month";
      dateEvidence = named[0];
    }
    if (!value) continue;
    const startIndex = context.index!;
    const endIndex =
      startIndex + context[0].length + prefix.length + dateEvidence.length;
    const before = text.slice(Math.max(0, startIndex - 35), startIndex);
    const after = text.slice(endIndex, endIndex + 65);
    const sentence = text.slice(startIndex, endIndex + 65).split(/[.!?\n]/)[0];
    const alternativeDate = new RegExp(
      `^\\s*(?:[-–—/]|or|ou|to|and|et|[àa])\\s*(?:\\d|${MONTH_PATTERN})`,
      "i",
    );
    if (
      FLEXIBLE.test(before) ||
      FLEXIBLE.test(sentence) ||
      alternativeDate.test(after) ||
      /^(?:\s*[-–—/]\s*20\d{2})/.test(after)
    )
      continue;
    starts.push({
      value,
      precision,
      evidence: text.slice(startIndex, endIndex),
    });
  }
  const uniqueStarts = [
    ...new Set(starts.map((item) => `${item.value}:${item.precision}`)),
  ];
  if (uniqueStarts.length === 1) {
    details.startDate = starts[0].value;
    details.startDatePrecision = starts[0].precision;
    details.detailsEvidence.push(`Start: ${starts[0].evidence}`);
  }
  return details;
}
