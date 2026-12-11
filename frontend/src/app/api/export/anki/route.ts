import { NextRequest } from "next/server";
import { BACKEND_URL, backendUnavailable } from "@/lib/backend";

export async function POST(request: NextRequest) {
  const body = await request.text();
  let response: Response;
  try {
    response = await fetch(`${BACKEND_URL}/api/export/anki`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
  } catch (error) {
    return backendUnavailable(error);
  }

  if (!response.ok) {
    return new Response(response.body, {
      status: response.status,
      headers: {
        "Content-Type":
          response.headers.get("Content-Type") ?? "application/json",
      },
    });
  }

  return new Response(response.body, {
    status: response.status,
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition":
        response.headers.get("Content-Disposition") ??
        'attachment; filename="studaura-deck.apkg"',
    },
  });
}
