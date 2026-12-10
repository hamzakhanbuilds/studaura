import { NextRequest } from "next/server";
import { proxyJson } from "@/lib/backend";

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return proxyJson(`/api/sources/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}
