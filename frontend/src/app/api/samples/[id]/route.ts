import { NextRequest } from "next/server";
import { proxyJson } from "@/lib/backend";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return proxyJson(`/api/samples/${encodeURIComponent(id)}`, { method: "POST" });
}
