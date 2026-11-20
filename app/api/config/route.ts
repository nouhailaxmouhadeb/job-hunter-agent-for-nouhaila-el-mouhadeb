import { NextResponse } from "next/server";
import { databaseConfigured } from "@/lib/server/db";

export async function GET() {
  const database = databaseConfigured();
  return NextResponse.json({
    demo: !database,
    services: {
      database,
      gemini: Boolean(process.env.GEMINI_API_KEY),
      gmail: Boolean(
        process.env.GOOGLE_OAUTH_CLIENT_ID &&
          process.env.GOOGLE_OAUTH_CLIENT_SECRET &&
          process.env.TOKEN_ENCRYPTION_KEY,
      ),
      collector: Boolean(
        database &&
          process.env.ADZUNA_ENABLED === "true" &&
          process.env.ADZUNA_LICENSE_CONFIRMED === "true" &&
          process.env.ADZUNA_APP_ID &&
          process.env.ADZUNA_APP_KEY,
      ),
    },
  });
}
