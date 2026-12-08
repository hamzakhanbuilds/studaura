import { NextRequest } from "next/server";

const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:8000";

export async function POST(request: NextRequest) {
  const body = await request.text();
  const response = await fetch(`${BACKEND_URL}/api/export/anki`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });

  return new Response(response.body, {
    status: response.status,
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition":
        response.headers.get("Content-Disposition") ??
        'attachment; filename="verischolar-deck.apkg"',
    },
  });
}
