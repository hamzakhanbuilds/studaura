import { NextRequest } from "next/server";
import { BACKEND_URL, backendUnavailable } from "@/lib/backend";

export async function POST(request: NextRequest) {
  const body = await request.text();
  let response: Response;
  try {
    response = await fetch(`${BACKEND_URL}/api/query`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
  } catch (error) {
    return backendUnavailable(error);
  }

  // Validation errors (422) and other failures come back as JSON, not SSE.
  const contentType = response.headers.get("Content-Type") ?? "";
  if (!response.ok || !contentType.includes("text/event-stream")) {
    return new Response(response.body, {
      status: response.ok ? 502 : response.status,
      headers: { "Content-Type": contentType || "application/json" },
    });
  }

  return new Response(response.body, {
    status: response.status,
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
    },
  });
}
