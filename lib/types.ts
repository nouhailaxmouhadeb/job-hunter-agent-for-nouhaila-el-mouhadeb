export type SourceName =
  | "Welcome to the Jungle"
  | "APEC"
  | "Bayt"
  | "GulfTalent"
  | "Adzuna"
  | "Lever"
  | "Ashby"
  | "Greenhouse"
  | "SmartRecruiters"
  | "Recruitee";
export type ApplicationStatus =
  | "saved"
  | "preparing"
  | "applied"
  | "interviewing"
  | "rejected"
  | "offer";
export type Language = "en" | "fr";
export interface Preferences {
  locations: string[];
  roles: string[];
  sectors: string[];
  startDate: string;
  durationMonths: number;
  language: Language;
  minScore: number;
}
export interface ScoreDimension {
  key: string;
  label: string;
  weight: number;
  earned: number | null;
  evidence: string;
}
export interface Evaluation {
  score: number | null;
  confidence: "high" | "medium" | "low";
  summary: string;
  matchingSkills: string[];
  missingSkills: string[];
  unknowns: string[];
  conflicts: string[];
  breakdown: ScoreDimension[];
  model?: string;
  cvVersion?: string;
  rubricVersion?: string;
}
export interface Job {
  id: string;
  title: string;
  company: string;
  companyInitials: string;
  color: string;
  sector: string;
  location: string;
  country: string;
  contract: string;
  startDate: string | null;
  startDatePrecision?: "month" | "day";
  detailsEvidence?: string[];
  durationMonths: number | null;
  role: string;
  description: string;
  source: SourceName;
  sourceUrl: string | null;
  applicationUrl?: string | null;
  sourceLinks?: { source: SourceName; url: string | null }[];
  postedAt: string | null;
  discoveredAt: string;
  lastVerifiedAt: string | null;
  status: "active" | "unknown" | "expired";
  demo: boolean;
  evaluation?: Evaluation;
}
export interface CVProfile {
  id: string;
  fileName: string;
  text: string;
  facts: {
    education: string[];
    experience: string[];
    skills: string[];
    languages: string[];
  };
  verified: boolean;
  uploadedAt: string;
}
export interface ApplicationDraft {
  id: string;
  jobId: string;
  language: Language;
  recipient: string;
  recipientSource: string;
  subject: string;
  body: string;
  coverLetter: string;
  attachmentPaths: string[];
  status: "draft" | "approved" | "sending" | "sent" | "uncertain" | "failed";
  approvedHash?: string;
  createdAt: string;
}
export interface SearchRun {
  id: string;
  startedAt: string;
  completedAt: string | null;
  status: "running" | "completed" | "partial" | "failed";
  source: string;
  found: number;
  added: number;
  message: string;
}
export const DEFAULT_PREFERENCES: Preferences = {
  locations: ["Dubai", "Paris"],
  roles: [
    "CRM",
    "Lifecycle marketing",
    "Email marketing",
    "Customer analytics",
    "Digital marketing",
    "Paid media",
    "UX",
  ],
  sectors: ["Luxury", "Hospitality", "Beauty", "Premium retail"],
  startDate: "2027-01-01",
  durationMonths: 6,
  language: "en",
  minScore: 7,
};
