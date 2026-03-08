"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { getSession, sendMessage, listDocuments } from "@/lib/api";
import type { Message, SessionWithMessages, Document } from "@/types";
import { PageLayout } from "@/components/layout/PageLayout";
import { ChatWindow } from "@/components/chat/ChatWindow";
import { QuestionInput } from "@/components/chat/QuestionInput";
import { Skeleton } from "@/components/ui/Skeleton";
import { ToastContainer } from "@/components/ui/Toast";
import { Button } from "@/components/ui/Button";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";

interface ToastItem {
  id: number;
  message: string;
  type: "success" | "error";
}
let toastSeq = 0;

export default function ChatSessionPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [session, setSession] = useState<SessionWithMessages | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  function addToast(message: string, type: "success" | "error") {
    const tid = ++toastSeq;
    setToasts((t) => [...t, { id: tid, message, type }]);
  }

  useEffect(() => {
    Promise.all([getSession(id), listDocuments()])
      .then(([s, docs]) => {
        setSession(s);
        setMessages(s.messages);
        setDocuments(docs);
      })
      .catch(() => addToast("Failed to load session", "error"))
      .finally(() => setLoading(false));
  }, [id]);

  async function handleQuestion(question: string) {
    setSending(true);
    // Optimistic: append user message immediately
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
      // Replace optimistic with real user msg + append assistant
      setMessages((prev) => {
        const without = prev.filter((m) => m.id !== optimistic.id);
        const userMsg: Message = { ...optimistic, id: reply.id - 1 };
        return [...without, userMsg, reply];
      });
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      addToast(err instanceof Error ? err.message : "Failed to send message", "error");
    } finally {
      setSending(false);
    }
  }

  const sessionDocNames = documents
    .filter((d) => session?.doc_ids.includes(d.id))
    .map((d) => d.name);

  return (
    <PageLayout>
      <ErrorBoundary>
      <div className="flex flex-col h-screen">
        {/* Header */}
        <div className="border-b border-gray-200 px-6 py-3 flex items-center gap-4 bg-white">
          <Button variant="secondary" size="sm" onClick={() => router.push("/chat")}>
            ← Back
          </Button>
          <div>
            <p className="font-mono font-semibold text-sm text-gray-900">
              {session?.name ?? "Loading…"}
            </p>
            {sessionDocNames.length > 0 && (
              <p className="text-xs font-mono text-gray-400 truncate max-w-md">
                {sessionDocNames.join(", ")}
              </p>
            )}
          </div>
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
            <ChatWindow messages={messages} />
            <QuestionInput onSubmit={handleQuestion} loading={sending} />
          </>
        )}
      </div>
      </ErrorBoundary>
      <ToastContainer
        toasts={toasts}
        onDismiss={(tid) => setToasts((t) => t.filter((x) => x.id !== tid))}
      />
    </PageLayout>
  );
}
