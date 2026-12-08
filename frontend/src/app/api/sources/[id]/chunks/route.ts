import { NextRequest, NextResponse } from "next/server";

const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:8000";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const response = await fetch(`${BACKEND_URL}/api/sources/${id}/chunks`, {
    cache: "no-store",
  });
  const data: unknown = await response.json();
  return NextResponse.json(data, { status: response.status });
}
