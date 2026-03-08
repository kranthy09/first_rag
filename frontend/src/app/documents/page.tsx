"use client";

import { useEffect, useRef, useState } from "react";
import { listDocuments } from "@/lib/api";
import type { Document } from "@/types";
import { PageLayout } from "@/components/layout/PageLayout";
import { DocumentUploadCard } from "@/components/documents/DocumentUploadCard";
import { DocumentTable } from "@/components/documents/DocumentTable";
import { Skeleton } from "@/components/ui/Skeleton";
import { ToastContainer } from "@/components/ui/Toast";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";

interface ToastItem {
  id: number;
  message: string;
  type: "success" | "error";
}

let toastSeq = 0;

export default function DocumentsPage() {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const pollRef = useRef<NodeJS.Timeout | null>(null);

  function addToast(message: string, type: "success" | "error") {
    const id = ++toastSeq;
    setToasts((t) => [...t, { id, message, type }]);
  }

  function removeToast(id: number) {
    setToasts((t) => t.filter((x) => x.id !== id));
  }

  async function fetchDocuments() {
    try {
      const docs = await listDocuments();
      setDocuments(docs);
      return docs;
    } catch {
      // silently fail on background poll
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchDocuments();
  }, []);

  // Auto-refresh every 5s while any doc is pending/processing
  useEffect(() => {
    const needsPoll = documents.some(
      (d) => d.status === "pending" || d.status === "processing"
    );
    if (needsPoll) {
      pollRef.current = setInterval(fetchDocuments, 5000);
    } else {
      if (pollRef.current) clearInterval(pollRef.current);
    }
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [documents]);

  function handleUploaded(doc: Document) {
    setDocuments((prev) => [doc, ...prev]);
    addToast(`"${doc.name}" uploaded — indexing started`, "success");
  }

  function handleDeleted(id: number) {
    setDocuments((prev) => prev.filter((d) => d.id !== id));
    addToast("Document deleted", "success");
  }

  function handleError(msg: string) {
    addToast(msg, "error");
  }

  return (
    <PageLayout>
      <ErrorBoundary>
      <div className="px-8 py-6 max-w-5xl">
        <h1 className="text-lg font-mono font-bold text-gray-900 mb-6">Documents</h1>
        <div className="mb-6">
          <DocumentUploadCard onUploaded={handleUploaded} onError={handleError} />
        </div>
        <div>
          <h2 className="text-xs font-mono font-semibold text-gray-500 uppercase tracking-wider mb-3">
            All Documents
          </h2>
          {loading ? (
            <div className="border border-gray-100 rounded overflow-hidden">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="flex items-center gap-4 px-4 py-3 border-b border-gray-50 last:border-0"
                >
                  <Skeleton className="h-4 w-48" />
                  <Skeleton className="h-5 w-16" />
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-4 w-14" />
                  <Skeleton className="h-4 w-24" />
                </div>
              ))}
            </div>
          ) : documents.length === 0 ? (
            <div className="border border-dashed border-gray-200 rounded py-12 text-center text-sm font-mono text-gray-400">
              No documents yet. Upload one above.
            </div>
          ) : (
            <DocumentTable
              documents={documents}
              onDeleted={handleDeleted}
              onError={handleError}
            />
          )}
        </div>
      </div>
      </ErrorBoundary>
      <ToastContainer toasts={toasts} onDismiss={removeToast} />
    </PageLayout>
  );
}
