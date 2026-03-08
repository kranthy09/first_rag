"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";

interface RunAnalysisModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (type: "fit_analysis" | "doc_generation") => void;
  loading: boolean;
}

const ANALYSIS_TYPES = [
  {
    type: "fit_analysis" as const,
    label: "Fit Analysis",
    description:
      "Evaluate candidates (source docs) against a job description (template doc). " +
      "Each resume gets a Fit / Unfit verdict with a score and reasoning.",
  },
  {
    type: "doc_generation" as const,
    label: "Document Generation",
    description:
      "Generate a structured document from raw source files, " +
      "following the layout and format defined by your template document.",
  },
] as const;

export function RunAnalysisModal({
  isOpen,
  onClose,
  onConfirm,
  loading,
}: RunAnalysisModalProps) {
  const [selected, setSelected] = useState<
    "fit_analysis" | "doc_generation" | null
  >(null);

  function handleConfirm() {
    if (!selected) return;
    onConfirm(selected);
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Run Analysis">
      <div className="space-y-3">
        <p className="text-xs font-mono text-gray-500 mb-4">
          Requires at least 1 indexed <strong>template</strong> document and 1
          indexed <strong>source</strong> document in this session.
        </p>

        {ANALYSIS_TYPES.map(({ type, label, description }) => (
          <button
            key={type}
            type="button"
            onClick={() => setSelected(type)}
            className={[
              "w-full text-left border rounded p-3 transition-colors",
              selected === type
                ? "border-gray-900 bg-gray-50"
                : "border-gray-200 hover:border-gray-400",
            ].join(" ")}
          >
            <p className="font-mono font-semibold text-sm text-gray-900 mb-1">
              {label}
            </p>
            <p className="text-xs font-mono text-gray-500">{description}</p>
          </button>
        ))}
      </div>

      <div className="flex justify-end gap-2 mt-5">
        <Button variant="secondary" onClick={onClose} disabled={loading}>
          Cancel
        </Button>
        <Button
          onClick={handleConfirm}
          disabled={!selected}
          loading={loading}
        >
          Run
        </Button>
      </div>
    </Modal>
  );
}
