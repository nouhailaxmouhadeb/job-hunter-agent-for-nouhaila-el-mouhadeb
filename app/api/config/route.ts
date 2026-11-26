import { NextResponse } from "next/server";
import { databaseConfigured } from "@/lib/server/db";
import { geminiConfiguration } from "@/lib/server/ai-config";

export async function GET() {
  const database = databaseConfigured();
  return NextResponse.json({
    demo: !database,
    services: {
      database,
      gemini: geminiConfiguration().configured,
      gmail: Boolean(
        process.env.GOOGLE_OAUTH_CLIENT_ID &&
          process.env.GOOGLE_OAUTH_CLIENT_SECRET &&
          process.env.TOKEN_ENCRYPTION_KEY,
      ),
      collector: database,
    },
  });
}
