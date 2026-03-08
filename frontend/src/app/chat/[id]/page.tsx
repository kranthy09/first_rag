"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { getSession, sendMessage, listDocuments, listAnalyses } from "@/lib/api";
import type { Message, SessionWithMessages, Document, Analysis } from "@/types";
import { PageLayout } from "@/components/layout/PageLayout";
import { ChatWindow, type TimelineItem } from "@/components/chat/ChatWindow";
import { QuestionInput } from "@/components/chat/QuestionInput";
import { Skeleton } from "@/components/ui/Skeleton";
import { ToastContainer } from "@/components/ui/Toast";
import { Button } from "@/components/ui/Button";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { RunAnalysisModal } from "@/components/analysis/RunAnalysisModal";
import { useAnalysis } from "@/hooks/useAnalysis";

interface ToastItem {
  id: number;
  message: string;
  type: "success" | "error";
}
let toastSeq = 0;

function buildTimeline(messages: Message[], analyses: Analysis[]): TimelineItem[] {
  const items: TimelineItem[] = [
    ...messages.map((m) => ({ kind: "message" as const, data: m })),
    ...analyses.map((a) => ({ kind: "analysis" as const, data: a })),
  ];
  items.sort(
    (a, b) =>
      new Date(a.data.created_at).getTime() -
      new Date(b.data.created_at).getTime()
  );
  return items;
}

export default function ChatSessionPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [session, setSession] = useState<SessionWithMessages | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [analyses, setAnalyses] = useState<Analysis[]>([]);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [analysisModalOpen, setAnalysisModalOpen] = useState(false);
  const { loading: analysisRunning, run: runAnalysis } = useAnalysis();

  function addToast(message: string, type: "success" | "error") {
    const tid = ++toastSeq;
    setToasts((t) => [...t, { id: tid, message, type }]);
  }

  useEffect(() => {
    Promise.all([getSession(id), listDocuments(), listAnalyses(id)])
      .then(([s, docs, existing]) => {
        setSession(s);
        setMessages(s.messages);
        setDocuments(docs);
        setAnalyses(existing);
      })
      .catch(() => addToast("Failed to load session", "error"))
      .finally(() => setLoading(false));
  }, [id]);

  // Poll running/pending analyses until they complete
  useEffect(() => {
    const hasActive = analyses.some(
      (a) => a.status === "pending" || a.status === "running"
    );
    if (!hasActive) return;

    const timer = setInterval(async () => {
      try {
        const updated = await listAnalyses(id);
        setAnalyses(updated);
      } catch {
        // ignore
      }
    }, 4000);

    return () => clearInterval(timer);
  }, [analyses, id]);

  async function handleQuestion(question: string) {
    setSending(true);
    const optimistic: Message = {
      id: Date.now(),
      session_id: id,
      role: "user",
      content: question,
      citations: null,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);

    try {
      const reply = await sendMessage(id, question);
      setMessages((prev) => {
        const without = prev.filter((m) => m.id !== optimistic.id);
        const userMsg: Message = { ...optimistic, id: reply.id - 1 };
        return [...without, userMsg, reply];
      });
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      addToast(
        err instanceof Error ? err.message : "Failed to send message",
        "error"
      );
    } finally {
      setSending(false);
    }
  }

  async function handleRunAnalysis(type: "fit_analysis" | "doc_generation") {
    setAnalysisModalOpen(false);
    try {
      const result = await runAnalysis(id, type);
      // Add to local timeline immediately (status will update via polling)
      setAnalyses((prev) => [...prev, result]);
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : "Analysis failed",
        "error"
      );
    }
  }

  const sessionDocNames = documents
    .filter((d) => session?.doc_ids.includes(d.id))
    .map((d) => d.name);

  const timeline = buildTimeline(messages, analyses);

  return (
    <PageLayout>
      <ErrorBoundary>
        <div className="flex flex-col h-screen">
          {/* Header */}
          <div className="border-b border-gray-200 px-6 py-3 flex items-center gap-4 bg-white">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => router.push("/chat")}
            >
              ← Back
            </Button>
            <div className="flex-1 min-w-0">
              <p className="font-mono font-semibold text-sm text-gray-900">
                {session?.name ?? "Loading…"}
              </p>
              {sessionDocNames.length > 0 && (
                <p className="text-xs font-mono text-gray-400 truncate max-w-md">
                  {sessionDocNames.join(", ")}
                </p>
              )}
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setAnalysisModalOpen(true)}
              loading={analysisRunning}
              disabled={loading || analysisRunning}
            >
              Run Analysis
            </Button>
          </div>

          {loading ? (
            <div className="flex-1 overflow-y-auto px-6 py-4 bg-gray-50 flex flex-col gap-4">
              <div className="flex justify-end">
                <Skeleton className="h-10 w-64" />
              </div>
              <div className="flex justify-start">
                <Skeleton className="h-20 w-80" />
              </div>
              <div className="flex justify-end">
                <Skeleton className="h-10 w-48" />
              </div>
              <div className="flex justify-start">
                <Skeleton className="h-16 w-72" />
              </div>
            </div>
          ) : (
            <>
              <ChatWindow items={timeline} sessionId={id} thinking={sending} />
              <QuestionInput onSubmit={handleQuestion} loading={sending} />
            </>
          )}
        </div>
      </ErrorBoundary>

      <RunAnalysisModal
        isOpen={analysisModalOpen}
        onClose={() => setAnalysisModalOpen(false)}
        onConfirm={handleRunAnalysis}
        loading={analysisRunning}
      />

      <ToastContainer
        toasts={toasts}
        onDismiss={(tid) => setToasts((t) => t.filter((x) => x.id !== tid))}
      />
    </PageLayout>
  );
}
