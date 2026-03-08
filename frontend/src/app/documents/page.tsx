"use client";

import { useState } from "react";
import useSWR from "swr";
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
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  function addToast(message: string, type: "success" | "error") {
    const id = ++toastSeq;
    setToasts((t) => [...t, { id, message, type }]);
  }

  function removeToast(id: number) {
    setToasts((t) => t.filter((x) => x.id !== id));
  }

  const { data: documents = [], isLoading, mutate } = useSWR<Document[]>(
    "documents",
    listDocuments,
    {
      refreshInterval: (data) => {
        const needsPoll = data?.some(
          (d) => d.status === "pending" || d.status === "processing"
        );
        return needsPoll ? 5000 : 0;
      },
      dedupingInterval: 2000,
    }
  );

  function handleUploaded(doc: Document) {
    mutate((prev = []) => [doc, ...prev], false);
    addToast(`"${doc.name}" uploaded — indexing started`, "success");
    // revalidate after a short delay to pick up status changes
    setTimeout(() => mutate(), 2000);
  }

  function handleDeleted(id: number) {
    mutate((prev = []) => prev.filter((d) => d.id !== id), false);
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
          {isLoading ? (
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
