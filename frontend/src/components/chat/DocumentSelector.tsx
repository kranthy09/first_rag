"use client";

import type { Document } from "@/types";

interface DocumentSelectorProps {
  documents: Document[];
  selected: number[];
  onChange: (ids: number[]) => void;
}

export function DocumentSelector({ documents, selected, onChange }: DocumentSelectorProps) {
  const indexed = documents.filter((d) => d.status === "indexed");

  function toggle(id: number) {
    if (selected.includes(id)) {
      onChange(selected.filter((x) => x !== id));
    } else {
      onChange([...selected, id]);
    }
  }

  if (indexed.length === 0) {
    return (
      <p className="text-xs font-mono text-gray-400 py-2">
        No indexed documents available.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-1.5 max-h-48 overflow-y-auto">
      {indexed.map((doc) => (
        <label
          key={doc.id}
          className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-gray-50 cursor-pointer"
        >
          <input
            type="checkbox"
            checked={selected.includes(doc.id)}
            onChange={() => toggle(doc.id)}
            className="accent-gray-900"
          />
          <span className="text-xs font-mono text-gray-700 truncate">{doc.name}</span>
        </label>
      ))}
    </div>
  );
}
