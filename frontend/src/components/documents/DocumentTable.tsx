"use client";

import { useState } from "react";
import { deleteDocument } from "@/lib/api";
import type { Document } from "@/types";
import { Table } from "@/components/ui/Table";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { StatusBadge } from "./StatusBadge";

interface DocumentTableProps {
  documents: Document[];
  onDeleted: (id: number) => void;
  onError: (msg: string) => void;
}

export function DocumentTable({ documents, onDeleted, onError }: DocumentTableProps) {
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    if (confirmId === null) return;
    setDeleting(true);
    try {
      await deleteDocument(confirmId);
      onDeleted(confirmId);
      setConfirmId(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeleting(false);
    }
  }

  type Row = Document & Record<string, unknown>;

  const columns = [
    { key: "name", label: "Name" },
    {
      key: "role",
      label: "Role",
      render: (row: Row) => (
        <Badge variant={row.role === "template" ? "gray" : "blue"}>
          {row.role as string}
        </Badge>
      ),
    },
    {
      key: "status",
      label: "Status",
      render: (row: Row) => <StatusBadge status={row.status as string} />,
    },
    {
      key: "mime_type",
      label: "Type",
      render: (row: Row) => (
        <span className="text-gray-400 text-xs">{row.mime_type}</span>
      ),
    },
    {
      key: "size_bytes",
      label: "Size",
      render: (row: Row) => (
        <span className="text-gray-400 text-xs">
          {(row.size_bytes / 1024).toFixed(1)} KB
        </span>
      ),
    },
    {
      key: "created_at",
      label: "Uploaded",
      render: (row: Row) => (
        <span className="text-gray-400 text-xs">
          {new Date(row.created_at as string).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: "actions",
      label: "",
      render: (row: Row) => (
        <Button
          variant="danger"
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            setConfirmId(row.id as number);
          }}
        >
          Delete
        </Button>
      ),
    },
  ];

  return (
    <>
      <Table<Row>
        columns={columns}
        rows={documents as Row[]}
      />
      <Modal
        isOpen={confirmId !== null}
        onClose={() => setConfirmId(null)}
        title="Delete Document"
      >
        <p className="text-sm font-mono text-gray-700 mb-6">
          Are you sure? This will also remove the Agentset namespace.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmId(null)}>
            Cancel
          </Button>
          <Button variant="danger" loading={deleting} onClick={handleDelete}>
            Delete
          </Button>
        </div>
      </Modal>
    </>
  );
}
