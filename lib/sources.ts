import type { SourceName } from "./types";

export interface SourceDefinition {
  id: string;
  name: SourceName;
  regions: string[];
  mode: "api" | "manual" | "blocked";
  status: "ready" | "not_configured" | "manual_only" | "permission_required";
  description: string;
  termsUrl: string;
}

export const SOURCE_DEFINITIONS: SourceDefinition[] = [
  {
    id: "wttj",
    name: "Welcome to the Jungle",
    regions: ["Paris"],
    mode: "manual",
    status: "manual_only",
    description:
      "Native alerts and permitted personal imports only. Direct automated searching and full-posting retrieval are not enabled.",
    termsUrl: "https://www.welcometothejungle.com/fr/pages/terms",
  },
  {
    id: "apec",
    name: "APEC",
    regions: ["Paris"],
    mode: "blocked",
    status: "permission_required",
    description:
      "Disabled pending written permission covering capture, reuse, AI processing, and posting links. No scraping.",
    termsUrl: "https://www.apec.fr/infos-legales/infos-cgu.html",
  },
  {
    id: "bayt",
    name: "Bayt",
    regions: ["Dubai"],
    mode: "manual",
    status: "manual_only",
    description:
      "Native daily/weekly alerts and permitted personal imports only. Four collection runs cannot accelerate alert delivery.",
    termsUrl: "https://www.bayt.com/en/pages/terms/",
  },
  {
    id: "gulftalent",
    name: "GulfTalent",
    regions: ["Dubai"],
    mode: "manual",
    status: "manual_only",
    description:
      "Native alerts and permitted personal imports only. Direct automated access has not been authorized.",
    termsUrl: "https://www.gulftalent.com/terms",
  },
  {
    id: "adzuna",
    name: "Adzuna",
    regions: ["Paris"],
    mode: "api",
    status: "not_configured",
    description:
      "Official France job-search API. Requires credentials, confirmed permitted ongoing use, quotas, attribution, and AI-processing rights. UAE coverage is not assumed.",
    termsUrl: "https://developer.adzuna.com/docs/terms_of_service",
  },
];

export function getSourceDefinitions(
  config: { adzunaConfigured?: boolean; apecPermission?: boolean } = {},
): SourceDefinition[] {
  return SOURCE_DEFINITIONS.map((source) => {
    if (source.id === "adzuna" && config.adzunaConfigured)
      return {
        ...source,
        status: "ready",
        description:
          "Official France API enabled. Searches are limited to configured Paris preferences and account quotas; listings retain Adzuna attribution.",
      };
    if (source.id === "apec" && config.apecPermission)
      return {
        ...source,
        mode: "manual",
        status: "manual_only",
        description:
          "Written permission recorded by the operator. Permitted personal import only; no direct crawling is implemented.",
      };
    return { ...source };
  });
}

const SOURCE_HOSTS: Record<SourceName, string[]> = {
  "Welcome to the Jungle": ["welcometothejungle.com"],
  APEC: ["apec.fr"],
  Bayt: ["bayt.com"],
  GulfTalent: ["gulftalent.com"],
  Adzuna: ["adzuna.fr", "adzuna.com", "adzuna.co.uk"],
};

/** Validate links without visiting them. No user-controlled URL is ever fetched. */
export function isAllowedSourceUrl(source: SourceName, input: string): boolean {
  try {
    const parsed = new URL(input);
    if (
      parsed.protocol !== "https:" ||
      parsed.username ||
      parsed.password ||
      parsed.port
    )
      return false;
    return SOURCE_HOSTS[source].some(
      (host) =>
        parsed.hostname === host || parsed.hostname.endsWith(`.${host}`),
    );
  } catch {
    return false;
  }
}
