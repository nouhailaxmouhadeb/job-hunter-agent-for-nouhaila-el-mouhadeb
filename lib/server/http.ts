import { NextResponse } from "next/server";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function jsonError(error: unknown) {
  if (error instanceof ApiError)
    return NextResponse.json(
      { error: error.message },
      { status: error.status },
    );
  return NextResponse.json(
    { error: "The request could not be completed. Please try again." },
    { status: 500 },
  );
}

export function appOrigin(request?: Request) {
  const configured = process.env.APP_URL?.replace(/\/$/, "");
  if (configured) {
    const parsed = new URL(configured);
    if (
      parsed.protocol !== "https:" &&
      !["localhost", "127.0.0.1"].includes(parsed.hostname)
    ) {
      throw new ApiError(503, "APP_URL must use HTTPS.");
    }
    return parsed.origin;
  }
  if (process.env.NODE_ENV !== "production" && request)
    return new URL(request.url).origin;
  throw new ApiError(503, "Configure APP_URL before enabling account access.");
}

export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== appOrigin(request))
    throw new ApiError(
      403,
      "This action must be performed from the application.",
    );
}

export async function readJson(
  request: Request,
  maxBytes = 64_000,
): Promise<unknown> {
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > maxBytes) throw new ApiError(413, "The request is too large.");
  const text = await request.text();
  if (Buffer.byteLength(text) > maxBytes)
    throw new ApiError(413, "The request is too large.");
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError(400, "Invalid JSON request.");
  }
}
