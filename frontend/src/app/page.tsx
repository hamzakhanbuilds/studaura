"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

interface ComponentStatus {
  status: string;
}

interface HealthResponse {
  status: string;
  sqlite?: ComponentStatus;
  qdrant?: ComponentStatus;
  ollama?: ComponentStatus;
}

function RuntimeDot({
  label,
  status,
  loading,
}: {
  label: string;
  status?: string;
  loading: boolean;
}) {
  const dotColor = loading
    ? "bg-stone-400"
    : status === "ok"
      ? "bg-emerald-700"
      : "bg-amber-600";

  return (
    <div className="flex items-center gap-2 text-xs text-[#57534E]">
      <span className={`h-2 w-2 rounded-full ${dotColor}`} />
      <span className="font-medium text-[#18181B]">{label}</span>
      <span className="font-mono-code text-[11px] uppercase tracking-wide text-[#78716C]">
        {loading ? "checking" : (status ?? "offline")}
      </span>
    </div>
  );
}

export default function HomePage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function loadHealth() {
      try {
        const res = await fetch("/api/health", { cache: "no-store" });
        const data = (await res.json()) as HealthResponse;
        if (active) setHealth(data);
      } catch {
        if (active) setHealth({ status: "unreachable" });
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadHealth();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#18181B]">
      <header className="mx-auto flex max-w-5xl items-center justify-between border-b border-[#E5E0D5] px-6 py-4">
        <div className="flex items-baseline gap-3">
          <span className="font-editorial text-xl font-semibold tracking-tight">
            VeriScholar
          </span>
          <span className="font-mono-code text-[11px] uppercase tracking-widest text-[#78716C]">
            Local-First
          </span>
        </div>
        <Link
          href="/workspace"
          className="rounded-md bg-[#14532D] px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-[#166534]"
        >
          Open Workspace
        </Link>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-20">
        <div className="max-w-2xl">
          <p className="font-mono-code text-xs uppercase tracking-widest text-[#78716C]">
            Citation-Verified Research Copilot
          </p>
          <h1 className="font-editorial mt-4 text-5xl font-medium leading-[1.08] tracking-tight text-[#18181B] sm:text-6xl">
            Read deeply.
            <br />
            Cite every claim.
          </h1>
          <p className="mt-6 text-base leading-relaxed text-[#57534E]">
            Drop textbooks, lecture slides, or scanned notes. Every sentence is
            deterministically verified against retrieved page and paragraph
            spans—or refused cleanly when evidence is missing.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link
              href="/workspace"
              className="inline-flex items-center gap-2 rounded-md bg-[#18181B] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-zinc-800"
            >
              Open Study Workspace
              <span aria-hidden="true">→</span>
            </Link>
            <span className="font-mono-code text-xs text-[#78716C]">
              100% offline · Zero cloud APIs
            </span>
          </div>
        </div>

        <section className="mt-20 grid grid-cols-1 gap-8 border-t border-[#E5E0D5] pt-10 md:grid-cols-3">
          <div>
            <span className="font-mono-code text-xs text-[#78716C]">01</span>
            <h2 className="mt-2 text-sm font-semibold text-[#18181B]">
              Messy Input Ingestion
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#57534E]">
              Parses PDFs, PowerPoint decks, and scanned pages with automatic
              offline OCR fallback and exact bounding-box provenance.
            </p>
          </div>
          <div>
            <span className="font-mono-code text-xs text-[#78716C]">02</span>
            <h2 className="mt-2 text-sm font-semibold text-[#18181B]">
              Hybrid RRF + Citation Gate
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#57534E]">
              Fuses SQLite FTS5 BM25 and local Qdrant vectors, then validates
              every <code className="font-mono-code text-xs">[cN]</code> marker
              before display.
            </p>
          </div>
          <div>
            <span className="font-mono-code text-xs text-[#78716C]">03</span>
            <h2 className="mt-2 text-sm font-semibold text-[#18181B]">
              Bilingual Bridge &amp; Anki
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#57534E]">
              Preserves English technical terms while explaining intuition in
              Hindi, Spanish, or French, and exports verified cards to{" "}
              <code className="font-mono-code text-xs">.apkg</code>.
            </p>
          </div>
        </section>

        <section className="mt-14 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#E5E0D5] bg-white px-5 py-3.5">
          <span className="font-mono-code text-xs uppercase tracking-wider text-[#78716C]">
            Local Runtime
          </span>
          <div className="flex flex-wrap items-center gap-6">
            <RuntimeDot
              label="Backend"
              status={health?.status}
              loading={loading}
            />
            <RuntimeDot
              label="SQLite FTS5"
              status={health?.sqlite?.status}
              loading={loading}
            />
            <RuntimeDot
              label="Qdrant"
              status={health?.qdrant?.status}
              loading={loading}
            />
            <RuntimeDot
              label="Ollama"
              status={health?.ollama?.status}
              loading={loading}
            />
          </div>
        </section>
      </main>
    </div>
  );
}
