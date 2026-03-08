"use client";

import type { Document } from "@/types";
import { Badge } from "@/components/ui/Badge";

interface DocumentSelectorProps {
  documents: Document[];
  selected: number[];
  onChange: (ids: number[]) => void;
}

function toggleGroup(
  ids: number[],
  selected: number[],
  onChange: (ids: number[]) => void
) {
  const allSelected = ids.every((id) => selected.includes(id));
  if (allSelected) {
    onChange(selected.filter((id) => !ids.includes(id)));
  } else {
    const added = ids.filter((id) => !selected.includes(id));
    onChange([...selected, ...added]);
  }
}

interface GroupProps {
  label: string;
  badgeVariant: "gray" | "blue";
  docs: Document[];
  selected: number[];
  onChange: (ids: number[]) => void;
}

function DocGroup({ label, badgeVariant, docs, selected, onChange }: GroupProps) {
  if (docs.length === 0) return null;
  const ids = docs.map((d) => d.id);
  const allChecked = ids.every((id) => selected.includes(id));
  const someChecked = ids.some((id) => selected.includes(id));
  const selectedCount = ids.filter((id) => selected.includes(id)).length;

  function toggle(id: number) {
    if (selected.includes(id)) {
      onChange(selected.filter((x) => x !== id));
    } else {
      onChange([...selected, id]);
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between px-2 py-1.5 bg-gray-50 rounded mb-1">
        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={allChecked}
            ref={(el) => {
              if (el) el.indeterminate = someChecked && !allChecked;
            }}
            onChange={() => toggleGroup(ids, selected, onChange)}
            className="accent-gray-900"
          />
          <Badge variant={badgeVariant}>{label}</Badge>
          <span className="text-xs font-mono text-gray-400">
            {docs.length} doc{docs.length !== 1 ? "s" : ""}
          </span>
        </div>
        {selectedCount > 0 && (
          <span className="text-xs font-mono text-gray-500">
            {selectedCount} selected
          </span>
        )}
      </div>

      <div className="flex flex-col gap-0.5 pl-3">
        {docs.map((doc) => (
          <label
            key={doc.id}
            className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-gray-50 cursor-pointer"
          >
            <input
              type="checkbox"
              checked={selected.includes(doc.id)}
              onChange={() => toggle(doc.id)}
              className="accent-gray-900 shrink-0"
            />
            <span
              className="text-xs font-mono text-gray-700 truncate"
              title={doc.name}
            >
              {doc.name}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}

export function DocumentSelector({
  documents,
  selected,
  onChange,
}: DocumentSelectorProps) {
  const indexed = documents.filter((d) => d.status === "indexed");
  const templates = indexed.filter((d) => d.role === "template");
  const sources = indexed.filter((d) => d.role === "source");

  const hasTemplate = templates.some((d) => selected.includes(d.id));
  const hasSource = sources.some((d) => selected.includes(d.id));
  const showAnalysisHint = selected.length > 0 && (!hasTemplate || !hasSource);

  if (indexed.length === 0) {
    return (
      <p className="text-xs font-mono text-gray-400 py-2">
        No indexed documents available. Upload documents and wait for indexing.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3 max-h-72 overflow-y-auto pr-1">
      <DocGroup
        label="Templates"
        badgeVariant="gray"
        docs={templates}
        selected={selected}
        onChange={onChange}
      />
      <DocGroup
        label="Sources"
        badgeVariant="blue"
        docs={sources}
        selected={selected}
        onChange={onChange}
      />

      {templates.length === 0 && (
        <p className="text-xs font-mono text-amber-600 px-1">
          No indexed templates. Upload a file with role{" "}
          <strong>Template</strong> on the Documents page.
        </p>
      )}
      {sources.length === 0 && (
        <p className="text-xs font-mono text-amber-600 px-1">
          No indexed sources. Upload a file with role{" "}
          <strong>Source</strong> on the Documents page.
        </p>
      )}

      {showAnalysisHint && (
        <p className="text-xs font-mono text-amber-600 border border-amber-200 bg-amber-50 rounded px-2 py-1.5">
          {!hasTemplate
            ? "Select at least 1 Template document to enable analysis."
            : "Select at least 1 Source document to enable analysis."}
        </p>
      )}
    </div>
  );
}
