"use client";

import Link from "next/link";
import type { Analysis, FitAnalysisResult } from "@/types";

const TYPE_LABELS: Record<string, string> = {
  fit_analysis: "Fit Analysis",
  doc_generation: "Document Generation",
};

interface Props {
  analysis: Analysis;
  sessionId: string;
}

function StatusDot({ status }: { status: Analysis["status"] }) {
  const colors: Record<Analysis["status"], string> = {
    pending: "bg-amber-400 animate-pulse",
    running: "bg-blue-400 animate-pulse",
    done: "bg-green-500",
    error: "bg-red-500",
  };
  return (
    <span
      className={`inline-block w-2 h-2 rounded-full ${colors[status]}`}
    />
  );
}

function SummaryLine({ analysis }: { analysis: Analysis }) {
  if (analysis.status === "pending" || analysis.status === "running") {
    return (
      <span className="text-xs text-gray-500 font-mono animate-pulse">
        Processing…
      </span>
    );
  }
  if (analysis.status === "error") {
    return (
      <span className="text-xs text-red-500 font-mono">
        {analysis.error_msg ?? "Analysis failed"}
      </span>
    );
  }
  if (!analysis.result) return null;

  if (analysis.type === "fit_analysis") {
    const r = analysis.result as FitAnalysisResult;
    const fit = r.candidates.filter((c) => c.verdict === "fit").length;
    const total = r.candidates.length;
    return (
      <span className="text-xs text-gray-500 font-mono">
        {fit}/{total} documents matched
      </span>
    );
  }

  return (
    <span className="text-xs text-gray-500 font-mono">
      Document generated
    </span>
  );
}

export function AnalysisTimelineCard({ analysis, sessionId }: Props) {
  const label = TYPE_LABELS[analysis.type] ?? analysis.type;
  const isDone = analysis.status === "done";
  const isError = analysis.status === "error";

  return (
    <div className="flex justify-center mb-4">
      <div
        className={`w-full max-w-sm border rounded-lg px-4 py-3 text-sm ${
          isError
            ? "border-red-200 bg-red-50"
            : "border-gray-200 bg-white"
        }`}
      >
        <div className="flex items-center gap-2 mb-1">
          <StatusDot status={analysis.status} />
          <span className="font-mono font-semibold text-xs text-gray-700">
            {label}
          </span>
          <span className="text-xs font-mono text-gray-400 ml-auto">
            {new Date(analysis.created_at).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <SummaryLine analysis={analysis} />
          {(isDone || isError) && (
            <Link
              href={`/chat/${sessionId}/analysis/${analysis.id}`}
              className="text-xs font-mono text-blue-600 hover:underline ml-2 shrink-0"
            >
              View Full →
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
