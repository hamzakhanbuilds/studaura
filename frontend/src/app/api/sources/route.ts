import { NextResponse } from "next/server";

const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:8000";

export async function GET() {
  const response = await fetch(`${BACKEND_URL}/api/sources`, {
    cache: "no-store",
  });
  const data: unknown = await response.json();
  return NextResponse.json(data, { status: response.status });
}
