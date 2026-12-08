import { NextResponse } from "next/server";

const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:8000";

export async function GET() {
  try {
    const response = await fetch(`${BACKEND_URL}/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });

    if (!response.ok) {
      return NextResponse.json(
        {
          status: "unreachable",
          error: `Backend returned HTTP ${response.status}`,
        },
        { status: 502 },
      );
    }

    const data: unknown = await response.json();
    return NextResponse.json(data, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to reach backend";
    return NextResponse.json(
      {
        status: "unreachable",
        error: message,
      },
      { status: 503 },
    );
  }
}
