import { NextRequest, NextResponse } from "next/server";

const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:8000";

export async function POST(request: NextRequest) {
  const formData = await request.formData();
  const response = await fetch(`${BACKEND_URL}/api/ingest`, {
    method: "POST",
    body: formData,
  });

  const data: unknown = await response.json();
  return NextResponse.json(data, { status: response.status });
}
