"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeRaw from "rehype-raw";
import rehypeKatex from "rehype-katex";
import type { DocGenerationResult as DocResult } from "@/types";
import { Button } from "@/components/ui/Button";

interface DocGenerationResultProps {
  result: DocResult;
}

const mdComponents = {
  h1: ({ children }: React.PropsWithChildren) => (
    <h1 className="text-2xl font-bold text-gray-900 mb-4 pb-2 border-b border-gray-200">
      {children}
    </h1>
  ),
  h2: ({ children }: React.PropsWithChildren) => (
    <h2 className="text-lg font-semibold text-gray-800 mt-8 mb-3">{children}</h2>
  ),
  h3: ({ children }: React.PropsWithChildren) => (
    <h3 className="text-base font-semibold text-gray-700 mt-6 mb-2">{children}</h3>
  ),
  h4: ({ children }: React.PropsWithChildren) => (
    <h4 className="text-sm font-semibold text-gray-700 mt-4 mb-1">{children}</h4>
  ),
  p: ({ children }: React.PropsWithChildren) => (
    <p className="text-sm text-gray-700 leading-relaxed mb-4">{children}</p>
  ),
  ul: ({ children }: React.PropsWithChildren) => (
    <ul className="list-disc list-outside pl-5 mb-4 space-y-1 text-sm text-gray-700">
      {children}
    </ul>
  ),
  ol: ({ children }: React.PropsWithChildren) => (
    <ol className="list-decimal list-outside pl-5 mb-4 space-y-1 text-sm text-gray-700">
      {children}
    </ol>
  ),
  li: ({ children }: React.PropsWithChildren) => (
    <li className="leading-relaxed">{children}</li>
  ),
  strong: ({ children }: React.PropsWithChildren) => (
    <strong className="font-semibold text-gray-900">{children}</strong>
  ),
  em: ({ children }: React.PropsWithChildren) => (
    <em className="italic text-gray-700">{children}</em>
  ),
  blockquote: ({ children }: React.PropsWithChildren) => (
    <blockquote className="border-l-4 border-gray-300 pl-4 py-1 my-4 text-gray-600 italic bg-gray-50 rounded-r">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="border-gray-200 my-8" />,
  table: ({ children }: React.PropsWithChildren) => (
    <div className="overflow-x-auto mb-6 rounded border border-gray-200">
      <table className="w-full text-sm border-collapse">{children}</table>
    </div>
  ),
  thead: ({ children }: React.PropsWithChildren) => (
    <thead className="bg-gray-50">{children}</thead>
  ),
  th: ({ children }: React.PropsWithChildren) => (
    <th className="border-b border-gray-200 px-4 py-2 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider whitespace-nowrap">
      {children}
    </th>
  ),
  td: ({ children }: React.PropsWithChildren) => (
    <td className="border-b border-gray-100 px-4 py-2.5 text-gray-700 align-top">
      {children}
    </td>
  ),
  tr: ({ children }: React.PropsWithChildren) => (
    <tr className="hover:bg-gray-50/60 transition-colors">{children}</tr>
  ),
  code: ({
    inline,
    children,
  }: React.PropsWithChildren<{ inline?: boolean }>) =>
    inline ? (
      <code className="bg-gray-100 text-gray-800 rounded px-1 py-0.5 text-xs font-mono">
        {children}
      </code>
    ) : (
      <code className="block bg-gray-900 text-gray-100 rounded-lg p-4 text-xs font-mono overflow-x-auto mb-4 leading-relaxed">
        {children}
      </code>
    ),
  pre: ({ children }: React.PropsWithChildren) => (
    <pre className="mb-4">{children}</pre>
  ),
};

export function DocGenerationResult({ result }: DocGenerationResultProps) {
  function handleCopy() {
    navigator.clipboard.writeText(result.content).catch(() => null);
  }

  function handleDownload() {
    const blob = new Blob([result.content], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "generated-document.md";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div>
      {/* Toolbar */}
      <div className="flex items-center justify-between mb-4">
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-mono font-medium bg-blue-50 text-blue-700 border border-blue-100">
          Generated Document
        </span>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={handleCopy}>
            Copy Markdown
          </Button>
          <Button variant="secondary" size="sm" onClick={handleDownload}>
            Download .md
          </Button>
        </div>
      </div>

      {/* Document preview */}
      <div className="bg-white border border-gray-200 rounded-lg shadow-sm overflow-hidden">
        {/* Document chrome bar */}
        <div className="bg-gray-50 border-b border-gray-200 px-8 py-3 flex items-center justify-between">
          <div className="flex gap-1.5">
            <div className="w-2.5 h-2.5 rounded-full bg-gray-300" />
            <div className="w-2.5 h-2.5 rounded-full bg-gray-300" />
            <div className="w-2.5 h-2.5 rounded-full bg-gray-300" />
          </div>
          <span className="text-xs font-mono text-gray-400">preview</span>
        </div>

        {/* Page content */}
        <div className="px-12 py-10 max-w-3xl mx-auto min-h-96">
          <ReactMarkdown
            remarkPlugins={[remarkGfm, remarkMath]}
            rehypePlugins={[rehypeRaw, rehypeKatex]}
            components={mdComponents as never}
          >
            {result.content}
          </ReactMarkdown>
        </div>
      </div>
    </div>
  );
}
