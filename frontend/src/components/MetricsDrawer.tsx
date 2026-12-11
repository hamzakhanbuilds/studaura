"use client";

import { useEffect, useState } from "react";
import type { LatencyStats, MetricsSummary } from "@/lib/types";

interface MetricsDrawerProps {
  /** Bump to re-fetch (for example after each finished query). */
  refreshKey: number;
}

function formatMs(stats: LatencyStats): string {
  return `${stats.p50_ms.toFixed(1)} / ${stats.p95_ms.toFixed(1)} ms`;
}

/**
 * Collapsible drawer showing local query telemetry from GET /api/metrics:
 * p50/p95 latencies per pipeline stage and the refusal rate.
 */
export function MetricsDrawer({ refreshKey }: MetricsDrawerProps) {
  const [open, setOpen] = useState(false);
  const [metrics, setMetrics] = useState<MetricsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    async function load() {
      try {
        const res = await fetch("/api/metrics", { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as MetricsSummary;
        if (active) {
          setMetrics(data);
          setError(null);
        }
      } catch {
        if (active) setError("Metrics unavailable");
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [open, refreshKey]);

  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="studaura-metrics-panel"
        onClick={() => setOpen((v) => !v)}
        className="rounded-md border border-[#E5E0D5] bg-white px-2.5 py-1.5 text-xs font-medium text-[#57534E] transition hover:text-[#18181B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D]"
      >
        Metrics
      </button>

      {open && (
        <div
          id="studaura-metrics-panel"
          className="absolute right-0 z-20 mt-2 w-72 rounded-lg border border-[#E5E0D5] bg-white p-4 text-xs text-[#27272A] shadow-lg"
        >
          <p className="font-mono-code text-[11px] uppercase tracking-wider text-[#78716C]">
            Local Telemetry (p50 / p95)
          </p>
          {error && <p className="mt-2 text-amber-800">{error}</p>}
          {!error && !metrics && (
            <p className="mt-2 text-[#78716C]">Loading…</p>
          )}
          {metrics && (
            <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5">
              <dt className="text-[#57534E]">Queries</dt>
              <dd className="font-mono-code text-right">
                {metrics.total_queries}
              </dd>
              <dt className="text-[#57534E]">Verified</dt>
              <dd className="font-mono-code text-right">
                {metrics.verified_count}
              </dd>
              <dt className="text-[#57534E]">Refusal rate</dt>
              <dd className="font-mono-code text-right">
                {(metrics.refusal_rate * 100).toFixed(1)}%
              </dd>
              <dt className="text-[#57534E]">Retrieval</dt>
              <dd className="font-mono-code text-right">
                {formatMs(metrics.retrieval_latency)}
              </dd>
              <dt className="text-[#57534E]">Generation</dt>
              <dd className="font-mono-code text-right">
                {formatMs(metrics.generation_latency)}
              </dd>
              <dt className="text-[#57534E]">Verification</dt>
              <dd className="font-mono-code text-right">
                {formatMs(metrics.verification_latency)}
              </dd>
            </dl>
          )}
        </div>
      )}
    </div>
  );
}
