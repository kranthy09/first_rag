"use client";

import { useRef, useState, DragEvent, ChangeEvent } from "react";
import { checkDuplicate, uploadDocument } from "@/lib/api";
import type { Document } from "@/types";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

interface DocumentUploadCardProps {
  onUploaded: (doc: Document) => void;
  onError: (msg: string) => void;
}

type Role = "source" | "template";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function DocumentUploadCard({
  onUploaded,
  onError,
}: DocumentUploadCardProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [role, setRole] = useState<Role>("source");
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);

  async function pickFile(f: File) {
    setFile(f);
    setDuplicateWarning(null);
    try {
      const result = await checkDuplicate(f.name);
      if (result.duplicate) setDuplicateWarning(f.name);
    } catch {
      // ignore — don't block upload on check failure
    }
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
      const doc = await uploadDocument(file, role);
      onUploaded(doc);
      setFile(null);
      setDuplicateWarning(null);
      if (inputRef.current) inputRef.current.value = "";
    } catch (err) {
      onError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  return (
    <Card title="Upload Document">
      {/* Role toggle */}
      <div className="flex items-center gap-2 mb-3">
        {(["source", "template"] as const).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRole(r)}
            className={[
              "px-3 py-1 text-xs font-mono rounded border transition-colors",
              role === r
                ? "bg-gray-900 text-white border-gray-900"
                : "border-gray-300 text-gray-600 hover:border-gray-500",
            ].join(" ")}
          >
            {r === "source" ? "Source" : "Template"}
          </button>
        ))}
        <span className="text-xs font-mono text-gray-400 ml-1">
          {role === "template"
            ? "Reference / pattern document"
            : "Working document"}
        </span>
      </div>

      {/* Drop zone */}
      <div
        onDrop={handleDrop}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onClick={() => inputRef.current?.click()}
        className={[
          "border-2 border-dashed rounded p-8 text-center cursor-pointer",
          dragOver
            ? "border-gray-500 bg-gray-50"
            : "border-gray-200 hover:border-gray-400",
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

      {/* Duplicate warning */}
      {duplicateWarning && (
        <p className="mt-2 text-xs font-mono text-amber-600">
          A file named &quot;{duplicateWarning}&quot; is already uploaded. You
          can still proceed.
        </p>
      )}

      <div className="mt-4 flex justify-end">
        <Button onClick={handleUpload} disabled={!file} loading={uploading}>
          Upload
        </Button>
      </div>
    </Card>
  );
}
