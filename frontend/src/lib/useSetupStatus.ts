"use client";

import { useCallback, useEffect, useState } from "react";
import type { SetupStatus } from "@/lib/types";

/** What the welcome screens show when the StudAura engine itself is not running. */
export const ENGINE_OFFLINE: SetupStatus = {
  ready: false,
  can_answer: false,
  headline: "StudAura's engine isn't running yet",
  detail:
    "Start it once, then come back to this page. Your notes stay on this computer.",
  steps: [
    {
      id: "app",
      title: "Start StudAura",
      state: "todo",
      help: "In the StudAura folder, open Terminal (Mac) or Command Prompt (Windows), paste this line and press Enter. The first start takes a few minutes.",
      command: "docker compose up",
    },
  ],
};

export function useSetupStatus() {
  const [status, setStatus] = useState<SetupStatus | null>(null);
  const [checking, setChecking] = useState(true);

  const refresh = useCallback(async () => {
    setChecking(true);
    try {
      const res = await fetch("/api/setup", { cache: "no-store" });
      setStatus(res.ok ? ((await res.json()) as SetupStatus) : ENGINE_OFFLINE);
    } catch {
      setStatus(ENGINE_OFFLINE);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { status, checking, refresh };
}
