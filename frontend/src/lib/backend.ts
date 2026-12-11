import { NextResponse } from "next/server";

export const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:8000";

/** JSON error body in the same `{ detail }` shape FastAPI uses. */
export function backendUnavailable(error: unknown): NextResponse {
  const reason = error instanceof Error ? error.message : "unknown error";
  return NextResponse.json(
    {
      detail: `StudAura backend is unreachable at ${BACKEND_URL} (${reason}). Is it running?`,
    },
    { status: 503 },
  );
}

/**
 * Forward a request to the FastAPI backend and relay its JSON body and status.
 * Network failures and non-JSON error pages become a clean `{ detail }` JSON error
 * instead of an unhandled exception in the route handler.
 */
export async function proxyJson(
  path: string,
  init?: RequestInit,
): Promise<NextResponse> {
  let response: Response;
  try {
    response = await fetch(`${BACKEND_URL}${path}`, {
      cache: "no-store",
      ...init,
    });
  } catch (error) {
    return backendUnavailable(error);
  }

  const text = await response.text();
  try {
    return NextResponse.json(text ? (JSON.parse(text) as unknown) : null, {
      status: response.status,
    });
  } catch {
    return NextResponse.json(
      {
        detail:
          text.slice(0, 300) || `Backend returned HTTP ${response.status}`,
      },
      { status: response.ok ? 502 : response.status },
    );
  }
}
