import { NextRequest } from "next/server";
import { BACKEND_URL, backendUnavailable } from "@/lib/backend";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  let response: Response;
  try {
    response = await fetch(
      `${BACKEND_URL}/api/sources/${encodeURIComponent(id)}/file`,
      { cache: "no-store" },
    );
  } catch (error) {
    return backendUnavailable(error);
  }

  return new Response(response.body, {
    status: response.status,
    headers: {
      "Content-Type":
        response.headers.get("Content-Type") ?? "application/octet-stream",
    },
  });
}
