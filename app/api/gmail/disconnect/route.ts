import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/server/auth";
import { assertSameOrigin, jsonError } from "@/lib/server/http";
import { disconnectGmail } from "@/lib/server/gmail";
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const owner = await requireOwner();
    return NextResponse.json(await disconnectGmail(owner.id));
  } catch (error) {
    return jsonError(error);
  }
}
