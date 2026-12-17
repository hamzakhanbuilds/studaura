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

  const headers = new Headers({
    "Content-Type":
      response.headers.get("Content-Type") ?? "application/octet-stream",
    // Uploaded files are untrusted: never let the browser guess a type or run scripts.
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  });
  const disposition = response.headers.get("Content-Disposition");
  if (disposition) headers.set("Content-Disposition", disposition);
  return new Response(response.body, { status: response.status, headers });
}
