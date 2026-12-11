"use client";

import { useState } from "react";
import type { SetupStatus } from "@/lib/types";

function CopyCommand({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-2 flex items-center gap-2">
      <code className="font-mono-code flex-1 overflow-x-auto whitespace-nowrap rounded-md bg-[#18181B] px-3 py-2 text-xs text-emerald-200">
        {command}
      </code>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard?.writeText(command).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          });
        }}
        className="shrink-0 rounded-md border border-[#D6D0C4] bg-white px-3 py-2 text-xs font-medium text-[#18181B] transition hover:border-[#14532D] hover:text-[#14532D] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D]"
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

interface SetupGuideProps {
  status: SetupStatus | null;
  checking: boolean;
  onRefresh: () => void;
  /** Collapse finished steps into a single line (used inside the workspace). */
  compact?: boolean;
}

export function SetupGuide({ status, checking, onRefresh, compact = false }: SetupGuideProps) {
  if (!status) {
    return (
      <div className="rounded-xl border border-[#E5E0D5] bg-white p-5 text-sm text-[#57534E]">
        Checking your computer…
      </div>
    );
  }

  const done = status.steps.filter((s) => s.state === "done").length;
  const visible = compact ? status.steps.filter((s) => s.state === "todo") : status.steps;

  return (
    <section
      aria-labelledby="setup-heading"
      className="rounded-xl border border-[#E5E0D5] bg-white p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="setup-heading" className="text-base font-semibold text-[#18181B]">
            {status.headline}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-[#57534E]">{status.detail}</p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={checking}
          className="rounded-md border border-[#D6D0C4] bg-white px-3 py-1.5 text-xs font-medium text-[#18181B] transition hover:border-[#14532D] hover:text-[#14532D] disabled:opacity-50"
        >
          {checking ? "Checking…" : "Check again"}
        </button>
      </div>

      {status.steps.length > 1 && (
        <div
          className="mt-4 h-1.5 overflow-hidden rounded-full bg-[#F2EFE9]"
          role="progressbar"
          aria-label="Setup progress"
          aria-valuemin={0}
          aria-valuemax={status.steps.length}
          aria-valuenow={done}
        >
          <div
            className="h-full rounded-full bg-[#14532D] transition-all"
            style={{ width: `${(done / status.steps.length) * 100}%` }}
          />
        </div>
      )}

      <ol className="mt-4 space-y-3">
        {visible.map((step, idx) => (
          <li key={step.id} className="flex gap-3">
            <span
              aria-hidden="true"
              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                step.state === "done"
                  ? "bg-emerald-100 text-[#14532D]"
                  : "border border-[#D6D0C4] bg-white text-[#57534E]"
              }`}
            >
              {step.state === "done" ? "✓" : idx + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p
                className={`text-sm font-medium ${
                  step.state === "done" ? "text-[#57534E]" : "text-[#18181B]"
                }`}
              >
                {step.title}
                <span className="sr-only">{step.state === "done" ? " (done)" : " (to do)"}</span>
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-[#6E685F]">{step.help}</p>
              {step.command && <CopyCommand command={step.command} />}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
