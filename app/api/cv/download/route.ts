import { NextResponse } from "next/server";
import { z } from "zod";
import { requireOwner } from "@/lib/server/auth";
import { adminDb } from "@/lib/server/db";
import { ApiError, jsonError } from "@/lib/server/http";

export async function GET(request: Request) {
  try {
    const owner = await requireOwner();
    const params = new URL(request.url).searchParams;
    const id = params.get("id");
    const path = params.get("path");
    if (
      (!id && !path) ||
      (id && !z.uuid().safeParse(id).success) ||
      (path && (path.length > 300 || !path.startsWith(`${owner.id}/`)))
    )
      throw new ApiError(
        400,
        "Select an original CV from your private workspace.",
      );
    const db = adminDb();
    let query = db
      .from("cvs")
      .select("storage_path,file_name")
      .eq("owner_id", owner.id);
    query = id ? query.eq("id", id) : query.eq("storage_path", path!);
    const { data, error } = await query.limit(1).maybeSingle();
    if (error || !data)
      throw new ApiError(
        404,
        "This original CV was not found in your workspace.",
      );
    const { data: signed, error: storageError } = await db.storage
      .from("cv-documents")
      .createSignedUrl(data.storage_path, 60, { download: data.file_name });
    if (storageError || !signed)
      throw new ApiError(
        502,
        "The original CV download could not be prepared.",
      );
    return NextResponse.redirect(signed.signedUrl, {
      status: 307,
      headers: {
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
