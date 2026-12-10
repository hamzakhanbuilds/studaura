/** Read `{ detail }` from an error response in the browser, with a fallback. */
export async function readErrorDetail(
  res: Response,
  fallback: string,
): Promise<string> {
  try {
    const data = (await res.json()) as { detail?: unknown };
    if (typeof data.detail === "string") return data.detail;
    if (Array.isArray(data.detail)) return fallback; // FastAPI validation errors
  } catch {
    // not JSON
  }
  return fallback;
}
