"use client";

import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeRaw from "rehype-raw";
import rehypeKatex from "rehype-katex";
import type { Citation } from "@/types";

interface CitationListProps {
  citations: Citation[];
}

function CitationModal({
  citation,
  onClose,
}: {
  citation: Citation;
  onClose: () => void;
}) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-white border border-gray-200 rounded shadow-lg w-full max-w-2xl mx-4 flex flex-col max-h-[80vh]">
        {/* Header */}
        <div className="flex items-start justify-between px-5 py-4 border-b border-gray-100 shrink-0">
          <div>
            <div className="font-mono font-semibold text-gray-900 text-sm">
              [{citation.index}] {citation.doc_name}
            </div>
            {citation.page && (
              <div className="font-mono text-xs text-gray-400 mt-0.5">
                Page {citation.page}
              </div>
            )}
          </div>
          <button
            onClick={onClose}
            className="ml-4 shrink-0 text-gray-400 hover:text-gray-700 font-mono text-sm"
          >
            ✕
          </button>
        </div>
        {/* Full chunk text — rendered markdown, scrollable */}
        <div className="px-5 py-4 overflow-y-auto text-sm text-gray-800 leading-relaxed">
          <ReactMarkdown
            remarkPlugins={[remarkGfm, remarkMath]}
            rehypePlugins={[rehypeRaw, rehypeKatex]}
            components={{
              h1: ({ children }) => <h1 className="text-base font-semibold mt-4 mb-2">{children}</h1>,
              h2: ({ children }) => <h2 className="text-sm font-semibold mt-3 mb-1">{children}</h2>,
              h3: ({ children }) => <h3 className="text-sm font-medium mt-3 mb-1">{children}</h3>,
              p: ({ children }) => <p className="mb-3">{children}</p>,
              ul: ({ children }) => <ul className="list-disc pl-5 mb-3 space-y-1">{children}</ul>,
              ol: ({ children }) => <ol className="list-decimal pl-5 mb-3 space-y-1">{children}</ol>,
              li: ({ children }) => <li className="text-sm">{children}</li>,
              code: ({ children }) => <code className="bg-gray-100 rounded px-1 py-0.5 text-xs font-mono">{children}</code>,
              pre: ({ children }) => <pre className="bg-gray-100 rounded p-3 text-xs font-mono overflow-x-auto mb-3">{children}</pre>,
              blockquote: ({ children }) => <blockquote className="border-l-2 border-gray-300 pl-3 text-gray-600 italic mb-3">{children}</blockquote>,
              a: ({ href, children }) => <a href={href} className="text-blue-600 underline" target="_blank" rel="noreferrer">{children}</a>,
              table: ({ children }) => <table className="text-xs border-collapse w-full mb-3">{children}</table>,
              th: ({ children }) => <th className="border border-gray-200 px-2 py-1 bg-gray-50 font-semibold text-left">{children}</th>,
              td: ({ children }) => <td className="border border-gray-200 px-2 py-1">{children}</td>,
              sup: ({ children }) => <sup className="text-[10px] align-super">{children}</sup>,
              hr: () => <hr className="border-gray-200 my-3" />,
            }}
          >
            {citation.text}
          </ReactMarkdown>
        </div>
      </div>
    </div>
  );
}

export function CitationList({ citations }: CitationListProps) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Citation | null>(null);

  if (citations.length === 0) return null;

  return (
    <div className="mt-2 border-t border-gray-100 pt-2">
      <button
        onClick={() => setOpen((o) => !o)}
        className="text-xs font-mono text-gray-400 hover:text-gray-600 flex items-center gap-1"
      >
        <span>{open ? "▾" : "▸"}</span>
        <span>
          {citations.length} source{citations.length > 1 ? "s" : ""}
        </span>
      </button>

      {open && (
        <div className="mt-2 flex flex-col gap-2">
          {citations.map((c) => (
            <button
              key={c.index}
              onClick={() => setSelected(c)}
              className="text-left bg-gray-50 border border-gray-100 rounded px-3 py-2 text-xs font-mono hover:border-gray-300 hover:bg-gray-100 transition-colors"
            >
              <div className="text-gray-500 mb-1">
                [{c.index}] {c.doc_name}
                {c.page ? ` p.${c.page}` : ""}
              </div>
              <div className="text-gray-600 line-clamp-2">{c.text}</div>
              <div className="text-gray-400 mt-1 text-[10px] uppercase tracking-wide">
                Click to view full chunk
              </div>
            </button>
          ))}
        </div>
      )}

      {selected && (
        <CitationModal citation={selected} onClose={() => setSelected(null)} />
      )}
    </div>
  );
}
