import { NextResponse } from "next/server";
import { getSourceDefinitions } from "@/lib/sources";
import { nativeCronConfigured } from "@/lib/server/scheduler-auth";
import { adzunaConfigured } from "@/lib/server/collector";
import { nextSearchAt, SEARCH_CRON, SEARCH_TIMEZONE } from "@/lib/schedule";
export async function GET() {
  return NextResponse.json(
    {
      sources: getSourceDefinitions({
        adzunaConfigured: adzunaConfigured(),
        apecPermission: process.env.APEC_PERMISSION_GRANTED === "true",
      }),
      schedule: {
        cron: SEARCH_CRON,
        timezone: SEARCH_TIMEZONE,
        nextScheduledAt: nextSearchAt().toISOString(),
        configured: nativeCronConfigured() || Boolean(process.env.SCHEDULER_AUDIENCE && process.env.SCHEDULER_SERVICE_ACCOUNT_EMAIL),
        provider: nativeCronConfigured() ? "Supabase Cron" : "Google Cloud Scheduler",
        note: "Configuration values do not prove a scheduler is installed or running. Verify Supabase Cron or the scheduler console and actual completed search history.",
      },
      alertIngestion: "Manual import only. No mailbox is read automatically.",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
