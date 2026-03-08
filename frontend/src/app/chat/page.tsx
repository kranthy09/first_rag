"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { listSessions, listDocuments, createSession, deleteSession } from "@/lib/api";
import type { Session, Document } from "@/types";
import { PageLayout } from "@/components/layout/PageLayout";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import { DocumentSelector } from "@/components/chat/DocumentSelector";
import { ToastContainer } from "@/components/ui/Toast";

interface ToastItem {
  id: number;
  message: string;
  type: "success" | "error";
}
let toastSeq = 0;

export default function ChatPage() {
  const router = useRouter();
  const [showModal, setShowModal] = useState(false);
  const [newName, setNewName] = useState("");
  const [selectedDocs, setSelectedDocs] = useState<number[]>([]);
  const [creating, setCreating] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  function addToast(message: string, type: "success" | "error") {
    const id = ++toastSeq;
    setToasts((t) => [...t, { id, message, type }]);
  }

  const { data: sessions = [], isLoading: sessionsLoading, mutate: mutateSessions } = useSWR<Session[]>(
    "sessions",
    listSessions,
    { dedupingInterval: 5000 }
  );

  const { data: documents = [], isLoading: docsLoading } = useSWR<Document[]>(
    "documents",
    listDocuments,
    { dedupingInterval: 10000 }
  );

  const loading = sessionsLoading || docsLoading;

  async function handleCreate() {
    if (!newName.trim() || selectedDocs.length === 0) return;
    setCreating(true);
    try {
      const session = await createSession(newName.trim(), selectedDocs);
      router.push(`/chat/${session.id}`);
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Failed to create session", "error");
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      await deleteSession(id);
      mutateSessions((s = []) => s.filter((x) => x.id !== id), false);
      addToast("Session deleted", "success");
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Delete failed", "error");
    }
  }

  return (
    <PageLayout>
      <div className="px-8 py-6 max-w-4xl">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-lg font-mono font-bold text-gray-900">Chat Sessions</h1>
          <Button onClick={() => setShowModal(true)}>New Session</Button>
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <Spinner size="lg" />
          </div>
        ) : sessions.length === 0 ? (
          <div className="border border-dashed border-gray-200 rounded py-12 text-center text-sm font-mono text-gray-400">
            No sessions yet.{" "}
            <button
              className="underline text-gray-600 hover:text-gray-900"
              onClick={() => setShowModal(true)}
            >
              Create one
            </button>
          </div>
        ) : (
          <div className="grid gap-3">
            {sessions.map((session) => (
              <Card key={session.id} padding="sm" className="hover:border-gray-300">
                <div className="flex items-center justify-between">
                  <div
                    className="flex-1 cursor-pointer"
                    onClick={() => router.push(`/chat/${session.id}`)}
                  >
                    <p className="font-mono font-semibold text-sm text-gray-900">
                      {session.name}
                    </p>
                    <p className="text-xs text-gray-400 font-mono mt-0.5">
                      {(() => {
                        const sd = documents.filter((d) =>
                          session.doc_ids.includes(d.id)
                        );
                        const t = sd.filter((d) => d.role === "template").length;
                        const s = sd.filter((d) => d.role === "source").length;
                        return sd.length > 0
                          ? `${t} template${t !== 1 ? "s" : ""}, ${s} source${s !== 1 ? "s" : ""} · ${new Date(session.updated_at).toLocaleDateString()}`
                          : `${session.doc_ids.length} docs · ${new Date(session.updated_at).toLocaleDateString()}`;
                      })()}
                    </p>
                  </div>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDelete(session.id);
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Modal
        isOpen={showModal}
        onClose={() => { setShowModal(false); setNewName(""); setSelectedDocs([]); }}
        title="New Chat Session"
      >
        <div className="flex flex-col gap-4">
          <Input
            label="Session name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g. Q3 Report Analysis"
          />
          <div>
            <p className="text-xs font-mono font-medium text-gray-600 mb-2">
              Select documents (indexed only)
            </p>
            <DocumentSelector
              documents={documents}
              selected={selectedDocs}
              onChange={setSelectedDocs}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
            <Button
              variant="secondary"
              onClick={() => { setShowModal(false); setNewName(""); setSelectedDocs([]); }}
            >
              Cancel
            </Button>
            <Button
              loading={creating}
              disabled={!newName.trim() || selectedDocs.length === 0}
              onClick={handleCreate}
            >
              Create
            </Button>
          </div>
        </div>
      </Modal>

      <ToastContainer toasts={toasts} onDismiss={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />
    </PageLayout>
  );
}
