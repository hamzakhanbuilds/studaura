import { NextRequest, NextResponse } from "next/server";
import { proxyJson } from "@/lib/backend";

export async function POST(request: NextRequest) {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { detail: "Expected a multipart upload with a 'file' field." },
      { status: 400 },
    );
  }
  return proxyJson("/api/ingest", { method: "POST", body: formData });
}
