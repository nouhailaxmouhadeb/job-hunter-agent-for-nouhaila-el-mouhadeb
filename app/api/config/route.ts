import { NextResponse } from "next/server";
import { databaseConfigured } from "@/lib/server/db";
import { resolvedGeminiConfiguration } from "@/lib/server/ai-config";

export async function GET() {
  const database = databaseConfigured();
  let gemini = false;
  try { gemini = (await resolvedGeminiConfiguration()).configured; }
  catch { /* Private credential availability is exposed only as a boolean. */ }
  return NextResponse.json({
    demo: !database,
    services: {
      database,
      gemini,
      gmail: Boolean(
        process.env.GOOGLE_OAUTH_CLIENT_ID &&
          process.env.GOOGLE_OAUTH_CLIENT_SECRET &&
          process.env.TOKEN_ENCRYPTION_KEY,
      ),
      collector: database,
    },
  });
}
