import { NextRequest } from "next/server";
import { proxyJson } from "@/lib/backend";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return proxyJson(`/api/sources/${encodeURIComponent(id)}/suggestions`);
}
