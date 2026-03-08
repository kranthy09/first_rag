"use client";

import { useRef, useState, DragEvent, ChangeEvent } from "react";
import { uploadDocument, getDocumentStatus } from "@/lib/api";
import type { Document } from "@/types";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

interface DocumentUploadCardProps {
  onUploaded: (doc: Document) => void;
  onError: (msg: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function DocumentUploadCard({ onUploaded, onError }: DocumentUploadCardProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  function pickFile(f: File) {
    setFile(f);
  }

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    if (e.target.files?.[0]) pickFile(e.target.files[0]);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files?.[0]) pickFile(e.dataTransfer.files[0]);
  }

  async function handleUpload() {
    if (!file) return;
    setUploading(true);
    try {
      const doc = await uploadDocument(file);
      onUploaded(doc);
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
      // Poll until not pending/processing
      const poll = setInterval(async () => {
        try {
          const status = await getDocumentStatus(doc.id);
          if (status !== "pending" && status !== "processing") {
            clearInterval(poll);
          }
        } catch {
          clearInterval(poll);
        }
      }, 3000);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  return (
    <Card title="Upload Document">
      <div
        onDrop={handleDrop}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onClick={() => inputRef.current?.click()}
        className={[
          "border-2 border-dashed rounded p-8 text-center cursor-pointer",
          dragOver ? "border-gray-500 bg-gray-50" : "border-gray-200 hover:border-gray-400",
        ].join(" ")}
      >
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          onChange={handleChange}
          accept=".pdf,.docx,.txt,.md,.csv,.xlsx"
        />
        {file ? (
          <div className="text-sm font-mono text-gray-700">
            <p className="font-semibold">{file.name}</p>
            <p className="text-gray-400 text-xs mt-1">{formatBytes(file.size)}</p>
          </div>
        ) : (
          <p className="text-sm font-mono text-gray-400">
            Click or drag a file here to upload
          </p>
        )}
      </div>
      <div className="mt-4 flex justify-end">
        <Button
          onClick={handleUpload}
          disabled={!file}
          loading={uploading}
        >
          Upload
        </Button>
      </div>
    </Card>
  );
}
