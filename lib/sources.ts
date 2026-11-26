import type { SourceName } from "./types";

export interface SourceDefinition {
  id: string;
  name: SourceName;
  regions: string[];
  mode: "api" | "manual" | "blocked";
  status: "ready" | "not_configured" | "manual_only" | "permission_required";
  description: string;
  termsUrl: string;
  automatic?: boolean;
  documentationUrl?: string;
}

export const DEFAULT_AUTOMATED_SOURCES: SourceName[] = ["Lever", "Ashby", "Greenhouse", "SmartRecruiters", "Recruitee"];

export const SOURCE_DEFINITIONS: SourceDefinition[] = [
  {
    id: "lever", name: "Lever", regions: ["Paris"], mode: "api", status: "ready", automatic: true,
    description: "Documented public employer feeds: Vestiaire Collective, Ekimetrics and Deliverect. Actual city and internship evidence are preserved; first collection is verified in search history.",
    termsUrl: "https://github.com/lever/postings-api", documentationUrl: "https://github.com/lever/postings-api",
  },
  {
    id: "ashby", name: "Ashby", regions: ["Paris", "Dubai"], mode: "api", status: "ready", automatic: true,
    description: "Public listed-job feeds: Back Market, Voodoo, Ziina and Checkout.com. Unlisted jobs are excluded. Full-time alone never means a permanent contract.",
    termsUrl: "https://developers.ashbyhq.com/docs/public-job-posting-api", documentationUrl: "https://developers.ashbyhq.com/docs/public-job-posting-api",
  },
  {
    id: "greenhouse", name: "Greenhouse", regions: ["Paris", "Dubai"], mode: "api", status: "ready", automatic: true,
    description: "Documented public job-board API: Artefact, Deliveroo, Sotheby's and Mirakl. Published descriptions and original application links only; no candidate data.",
    termsUrl: "https://docs.greenhouse.io/job-board", documentationUrl: "https://docs.greenhouse.io/job-board",
  },
  {
    id: "smartrecruiters", name: "SmartRecruiters", regions: ["Paris", "Dubai"], mode: "api", status: "ready", automatic: true,
    description: "Accor public Posting API, filtered to Paris, Issy-les-Moulineaux and Dubai. Nearby Paris keeps its actual city; bounded pagination and incomplete coverage are reported.",
    termsUrl: "https://developers.smartrecruiters.com/docs/posting-api", documentationUrl: "https://developers.smartrecruiters.com/docs/authentication",
  },
  {
    id: "recruitee", name: "Recruitee", regions: ["Paris"], mode: "api", status: "ready", automatic: true,
    description: "Official published XML feeds from AMI PARIS and Focus Entertainment. XML is exempt from the Careers API token deadline; mailbox and candidate fields are discarded.",
    termsUrl: "https://support.recruitee.com/en/articles/8213076-faq-api", documentationUrl: "https://docs.recruitee.com/reference/authentication-1",
  },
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
  Lever: ["jobs.lever.co", "jobs.eu.lever.co"],
  Ashby: ["jobs.ashbyhq.com"],
  Greenhouse: ["boards.greenhouse.io", "job-boards.greenhouse.io", "boards.eu.greenhouse.io"],
  SmartRecruiters: ["jobs.smartrecruiters.com"],
  Recruitee: ["recruitee.com"],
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
    return SOURCE_HOSTS[source]?.some(
      (host) =>
        parsed.hostname === host || parsed.hostname.endsWith(`.${host}`),
    ) ?? false;
  } catch {
    return false;
  }
}
