"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { SetupGuide } from "@/components/SetupGuide";
import { useSetupStatus } from "@/lib/useSetupStatus";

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

const STEPS = [
  {
    title: "Add your notes",
    body: "Textbook PDFs, lecture slides, a phone photo of handwritten pages, or lecture subtitles. Drag them in.",
  },
  {
    title: "Ask in your own words",
    body: "“What is osmosis?” or “Explain chapter 3 simply.” You can also get explanations in Hindi, Spanish or French.",
  },
  {
    title: "See exactly where it came from",
    body: "Every sentence has a number you can click to jump to the page. Turn good answers into flashcards in one click.",
  },
];

export default function HomePage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const setup = useSetupStatus();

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
        <span className="font-editorial text-xl font-semibold tracking-tight">StudAura</span>
        <Link
          href="/workspace"
          className="rounded-md bg-[#14532D] px-3.5 py-1.5 text-sm font-medium text-white transition hover:bg-[#166534]"
        >
          Open my study space
        </Link>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-14 sm:py-20">
        <div className="grid gap-12 lg:grid-cols-[1.15fr_1fr] lg:items-start">
          <div>
            <h1 className="font-editorial text-4xl font-medium leading-[1.1] tracking-tight sm:text-6xl">
              Study from your own notes.
              <br />
              <span className="text-[#14532D]">No made-up answers.</span>
            </h1>
            <p className="mt-6 text-base leading-relaxed text-[#57534E] sm:text-lg">
              Add your textbook, slides or a photo of your notes and ask anything. StudAura
              answers only from what you gave it and shows the exact page for every
              sentence. If your notes don&apos;t say it, StudAura tells you instead of
              guessing.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/workspace"
                className="inline-flex items-center gap-2 rounded-lg bg-[#18181B] px-5 py-3 text-sm font-medium text-white transition hover:bg-zinc-800"
              >
                Start studying <span aria-hidden="true">→</span>
              </Link>
              <Link
                href="/workspace?sample=photosynthesis"
                className="inline-flex items-center gap-2 rounded-lg border border-[#D6D0C4] bg-white px-5 py-3 text-sm font-medium text-[#18181B] transition hover:border-[#14532D] hover:text-[#14532D]"
              >
                Try it with sample notes
              </Link>
            </div>
            <p className="mt-4 text-sm text-[#6E685F]">
              Free and open source · Works without internet · Your notes never leave your
              computer
            </p>
          </div>

          <SetupGuide
            status={setup.status}
            checking={setup.checking}
            onRefresh={() => void setup.refresh()}
          />
        </div>

        <section aria-labelledby="how-heading" className="mt-20 border-t border-[#E5E0D5] pt-10">
          <h2 id="how-heading" className="text-sm font-semibold uppercase tracking-wider text-[#57534E]">
            How it works
          </h2>
          <ol className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-3">
            {STEPS.map((step, idx) => (
              <li key={step.title} className="rounded-xl border border-[#E5E0D5] bg-white p-5">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#14532D]/10 text-sm font-semibold text-[#14532D]">
                  {idx + 1}
                </span>
                <h3 className="mt-3 text-base font-semibold">{step.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[#57534E]">{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <details className="mt-14 rounded-lg border border-[#E5E0D5] bg-white px-5 py-3.5">
          <summary className="cursor-pointer text-xs font-medium text-[#6E685F]">
            Technical status (for developers)
          </summary>
          <div className="mt-3 flex flex-wrap items-center gap-6">
            <RuntimeDot label="Backend" status={health?.status} loading={loading} />
            <RuntimeDot label="SQLite FTS5" status={health?.sqlite?.status} loading={loading} />
            <RuntimeDot label="Qdrant" status={health?.qdrant?.status} loading={loading} />
            <RuntimeDot label="Ollama" status={health?.ollama?.status} loading={loading} />
          </div>
        </details>
      </main>
    </div>
  );
}
