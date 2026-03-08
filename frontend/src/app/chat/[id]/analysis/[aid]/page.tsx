"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { getAnalysis } from "@/lib/api";
import type { Analysis, FitAnalysisResult, DocGenerationResult } from "@/types";
import { PageLayout } from "@/components/layout/PageLayout";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { FitAnalysisResult as FitResult } from "@/components/analysis/FitAnalysisResult";
import { DocGenerationResult as DocResult } from "@/components/analysis/DocGenerationResult";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";

const TYPE_LABELS: Record<string, string> = {
  fit_analysis: "Fit Analysis",
  doc_generation: "Document Generation",
};

export default function AnalysisResultPage() {
  const { id, aid } = useParams<{ id: string; aid: string }>();
  const router = useRouter();
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;

    async function fetch() {
      try {
        const a = await getAnalysis(Number(aid));
        setAnalysis(a);
        setLoading(false);
        if (a.status === "pending" || a.status === "running") {
          interval = setInterval(async () => {
            const updated = await getAnalysis(Number(aid));
            setAnalysis(updated);
            if (updated.status === "done" || updated.status === "error") {
              if (interval) clearInterval(interval);
            }
          }, 4000);
        }
      } catch {
        setLoading(false);
      }
    }

    fetch();
    return () => { if (interval) clearInterval(interval); };
  }, [aid]);

  const isProcessing =
    analysis?.status === "pending" || analysis?.status === "running";

  return (
    <PageLayout>
      <ErrorBoundary>
        <div className="px-8 py-6 max-w-5xl">
          {/* Header */}
          <div className="flex items-center gap-4 mb-6">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => router.push(`/chat/${id}`)}
            >
              ← Back to session
            </Button>
            <div>
              <h1 className="text-lg font-mono font-bold text-gray-900">
                {analysis
                  ? TYPE_LABELS[analysis.type] ?? analysis.type
                  : "Analysis"}
              </h1>
              {analysis && (
                <p className="text-xs font-mono text-gray-400">
                  {new Date(analysis.created_at).toLocaleString()}
                </p>
              )}
            </div>
          </div>

          {/* Content */}
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-40 w-full" />
            </div>
          ) : isProcessing ? (
            <div className="border border-dashed border-gray-200 rounded py-16 text-center">
              <p className="text-sm font-mono text-gray-500 animate-pulse">
                Analysis running… check back in a few seconds.
              </p>
            </div>
          ) : analysis?.status === "error" ? (
            <div className="border border-red-200 rounded p-4 bg-red-50">
              <p className="text-sm font-mono text-red-700 font-semibold mb-1">
                Analysis failed
              </p>
              <p className="text-xs font-mono text-red-600">
                {analysis.error_msg ?? "Unknown error"}
              </p>
            </div>
          ) : analysis?.status === "done" && analysis.result ? (
            analysis.type === "fit_analysis" ? (
              <FitResult result={analysis.result as FitAnalysisResult} />
            ) : (
              <DocResult result={analysis.result as DocGenerationResult} />
            )
          ) : null}
        </div>
      </ErrorBoundary>
    </PageLayout>
  );
}
